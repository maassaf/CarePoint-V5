'use strict';
const express=require('express'),multer=require('multer'),ExcelJS=require('exceljs');
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {execute}=require('./runner.cjs');
const {validateRunPreflight}=require('./uat-preflight.cjs');
const {validateVisualSource}=require('./med-t01-visual-resume.cjs');
const {validateNegativeVisualSource}=require('./negative-visual-resume.cjs');
const {validateInsuranceVisualSource}=require('./insurance-visual-resume.cjs');
const {loadCheckpoint,clinicalWindow}=require('./uat-checkpoint.cjs');
const copayCheckpoint=require('./copay-checkpoint.cjs');
const fullInsuranceCheckpoint=require('./insurance-full-checkpoint.cjs');
const {execute:executeCopayRefund,CONFIRM:COPAY_REFUND_CONFIRM}=require('./refund-phase10.cjs');
const {assessment:copayRecoveryAssessment}=require('./copay-compensation-gate.cjs');
const app=express(),data=process.env.DATA_DIR||'/data';app.disable('x-powered-by');
for(const d of ['runs','evidence'])fs.mkdirSync(path.join(data,d),{recursive:true});
const jobs=new Map();let plan=null,active=null;
try{plan=JSON.parse(fs.readFileSync(path.join(data,'plan.json'),'utf8'));}catch{}
const cell=(row,i)=>String(row.getCell(i).text||'').trim();
const out=p=>({filename:p.filename,digest:p.digest,uploadedAt:p.uploadedAt,accounts:p.accounts,cases:p.cases,steps:p.steps,counts:{cases:p.cases.length,steps:p.steps.length}});
const err=(r,m,s=400)=>r.status(s).json({error:m});
app.use((_q,r,n)=>{r.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'});n()});
app.use(express.json({limit:'100kb'}));
app.get('/health',(_q,r)=>r.json({status:'ok',service:'CarePoint-V4-UAT-agent',planLoaded:!!plan,runActive:!!active}));
app.get('/api/plan',(_q,r)=>r.json(plan?out(plan):{loaded:false}));
app.post('/api/med-t05/refund',async(q,r)=>{
 if(!plan)return err(r,'Excel de CarePoint no cargado',409);
 if(active)return err(r,'Otra ejecución UAT está activa',409);
 if(q.body?.caseId!=='MED-T05'||q.body?.phase!=='copay_refund'||q.body?.confirmation!==COPAY_REFUND_CONFIRM)
   return r.status(422).json({error:'Confirmación explícita MED-T05 y Fase 10 requerida.'});
 const passwords={};
 for(const name of ['common','patient','doctor','admin']){
  const val=q.body?.passwords?.[name];
  if(typeof val==='string'&&val.length>0&&val.length<200)passwords[name]=val;
 }
 if(!(passwords.common||(passwords.patient&&passwords.doctor&&passwords.admin)))
  return r.status(422).json({error:'Se requieren credenciales V4 para paciente, médico y administrador.'});
 const runId=crypto.randomUUID(),startedAt=new Date().toISOString();
 let proof;try{proof=await executeCopayRefund({data,plan,passwords,confirmation:q.body.confirmation})}
 catch(e){proof={status:'BLOCKED',code:'REFUND_ERROR_NO_RETRY',detail:'Error de conexión o consistencia: no repetir el pago ni la devolución. Reconciliar registros.'}}
 for(const k of Object.keys(passwords))passwords[k]=undefined;
 const step={stepId:'MED-T05-RF-01',caseId:'MED-T05',step:1,
   action:'Reembolso de copago ficticio mediante API financiera V4',
   expected:'Una devolución SUCCEEDED 4650 minor SAR, idempotencia y libro conciliado',
   status:proof.status,detail:proof.code+': '+proof.detail,evidence:null,at:new Date().toISOString()};
 const job={id:runId,phase:'copay_refund',state:'DONE',startedAt,finishedAt:new Date().toISOString(),
  results:[step],steps:[step],summary:{total:1,passed:Number(proof.status==='PASS'),
   failed:0,blocked:Number(proof.status!=='PASS')},checkpointId:null,
  refundId:proof.refundId||null,
  caseResults:[{id:'MED-T05',scenario:'Reembolso sintético controlado',status:proof.status,
   total:1,pass:Number(proof.status==='PASS'),fail:0,blocked:Number(proof.status!=='PASS')}]};
 fs.writeFileSync(path.join(data,'runs',runId+'.json'),JSON.stringify(job,null,2)+'\n',{mode:0o600,flag:'wx'});
 return r.status(200).json({runId,state:'DONE',refundStatus:proof.status,code:proof.code});
});

app.get('/api/med-t05/compensation',(_q,r)=>r.json(plan?copayRecoveryAssessment(data,plan):{ready:false,code:'COPAY_PLAN_NOT_LOADED'}));
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:6*1024*1024}});
app.post('/api/upload',upload.single('file'),async(q,r)=>{
 if(active)return err(r,'Hay una ejecución en curso',409);
 if(!q.file||!q.file.buffer.subarray(0,2).equals(Buffer.from('PK')))return err(r,'Solo archivo XLSX');
 try{
 const w=new ExcelJS.Workbook();await w.xlsx.load(q.file.buffer);
 const casesSheet=w.getWorksheet('03_Casos'),stepsSheet=w.getWorksheet('04_Pasos_E2E'),accessSheet=w.getWorksheet('01_Accesos');
 if(!casesSheet||!stepsSheet||cell(casesSheet.getRow(6),1)!=='Caso'||cell(stepsSheet.getRow(6),1)!=='ID paso')throw Error('Hojas y cabeceras CarePoint no encontradas');
 const cases=[],steps=[],accounts={patient:'pac001@carepoint.test',doctor:'dr001.CAR@carepoint.test',provider:'pr002.lab@carepoint.test',transport:'pr001.gmt@carepoint.test'};
 for(let i=7;i<=casesSheet.rowCount;i++){const row=casesSheet.getRow(i),id=cell(row,1);if(!/^[A-Z]{2,4}-[A-Z0-9]{2,6}$/.test(id))continue;cases.push({id,scope:cell(row,2),modality:cell(row,3),scenario:cell(row,4),patient:cell(row,5),professional:cell(row,6),financialCondition:cell(row,7),expectedAppointment:cell(row,8),expectedAccess:cell(row,9),priority:cell(row,10),documentedStatus:cell(row,12)});}
 const known=new Set(cases.map(x=>x.id));
 for(let i=7;i<=stepsSheet.rowCount;i++){const row=stepsSheet.getRow(i),id=cell(row,1),caseId=cell(row,2);if(!known.has(caseId)||!/^[A-Z0-9-]{6,35}$/.test(id))continue;steps.push({id,caseId,num:Number(row.getCell(3).value)||0,actor:cell(row,4),screen:cell(row,5),action:cell(row,6),input:cell(row,7),expected:cell(row,8),evidenceRequired:cell(row,9)});}
 if(!cases.length||!steps.length||cases.length>150||steps.length>1200||new Set(steps.map(x=>x.id)).size!==steps.length)throw Error('Casos/pasos inválidos o duplicados');
 if(accessSheet)for(let i=7;i<=Math.min(accessSheet.rowCount,25);i++){const row=accessSheet.getRow(i),map={'AC-01':'patient','AC-02':'doctor','AC-03':'provider','AC-04':'transport'};const field=map[cell(row,1)];if(field)accounts[field]=cell(row,5);}
 plan={filename:q.file.originalname.replace(/[^A-Za-z0-9_.-]/g,'_').slice(0,140),digest:crypto.createHash('sha256').update(q.file.buffer).digest('hex'),uploadedAt:new Date().toISOString(),accounts,cases,steps};
 fs.writeFileSync(path.join(data,'plan.json'),JSON.stringify(plan),{mode:0o600});r.json(out(plan));
 }catch(e){err(r,'Excel no válido: '+String(e.message).slice(0,250))}
});
app.post('/api/run',(q,r)=>{
 if(!plan)return err(r,'Sube primero un Excel',409);
 if(active)return err(r,'Ejecución en curso',409);
 const caseIds=Array.isArray(q.body?.caseIds)?q.body.caseIds:undefined;
 if(caseIds?.some(x=>!plan.cases.some(z=>z.id===x)))return err(r,'IDs ajenos al Excel');
 const pw={};for(const k of ['common','patient','doctor','provider','transport','admin']){const v=q.body?.passwords?.[k];if(typeof v==='string'&&v.length<200)pw[k]=v;}
 const basics={};for(const service of ['pay','tele']){const v=q.body?.basics?.[service];if(v&&typeof v.username==='string'&&typeof v.password==='string'&&v.username.length<100&&v.password.length<150)basics[service]={username:v.username,password:v.password};}
 const appointments={};for(const [k,v]of Object.entries(q.body?.appointments||{})){if(plan.cases.some(x=>x.id===k)&&/^[a-zA-Z0-9_-]{6,100}$/.test(String(v)))appointments[k]=v;}
 const phase=typeof q.body?.phase==='string'?q.body.phase:'full';
 let checkpoint=null;
 let checkpointError=null;
 let previousRun=null;
 if(phase==='copay_financial'){
  const gate=copayRecoveryAssessment(data,plan);
  if(!gate.ready)checkpointError={code:gate.code,detail:gate.detail};
 }

 if(phase==='full_insurance_clinical'){
  try{
   checkpoint=fullInsuranceCheckpoint.load(data,q.body?.checkpointId,plan);
   const window=fullInsuranceCheckpoint.windowOf(checkpoint);
   if(!window.ready)checkpointError={code:'FULL_INSURANCE_CLINICAL_WINDOW_NOT_OPEN',
     detail:'Iniciar dentro del horario '+window.opens+' a '+window.closes+' UTC. No reservar ni cobrar otra vez.'};
  }catch(e){checkpointError={code:'FULL_INSURANCE_CHECKPOINT_INVALID_OR_EXPIRED',
    detail:String(e.message).slice(0,170)};}
 }
 if(phase==='copay_clinical'){
  try{
   checkpoint=copayCheckpoint.load(data,q.body?.checkpointId,plan);
   const window=copayCheckpoint.windowOf(checkpoint);
   if(!window.ready)checkpointError={code:'COPAY_CLINICAL_WINDOW_NOT_OPEN',detail:'Iniciar entre '+window.opens+' y '+window.closes+' UTC.'};
  }catch(e){
   if(String(e.message)==='COPAY_APPOINTMENT_CLINICAL_WINDOW_EXPIRED'){
    checkpointError={code:'COPAY_APPOINTMENT_CLINICAL_WINDOW_EXPIRED',
     detail:'El expediente financiero está registrado, pero la ventana clínica de la cita terminó. No repetir el copago ni alterar fechas: esta cita ya no admite reprogramación ordinaria. Se requiere una nueva cita UAT con compensación/reconciliación financiera documentada.'};
   }else checkpointError={code:'COPAY_FINANCIAL_CHECKPOINT_INVALID',detail:String(e.message).slice(0,180)};
  }
 }
 if(phase==='professional_acceptance_readonly'){
   previousRun=getRun(q.body?.previousRunId||'');
 }
 if(phase==='insurance_visual'){
   previousRun=getRun(q.body?.previousRunId||'');
   if(!validateInsuranceVisualSource(previousRun,plan))
     checkpointError={code:'INSURANCE_VISUAL_SOURCE_INVALID',
       detail:'Se requiere el run original MED-T06 con exactamente 12 PASS, 02/12 BLOCKED y elegibilidad NOT_ELIGIBLE/DENIED.'};
 }
 if(phase==='negative_visual'){
   previousRun=getRun(q.body?.previousRunId||'');
   if(!validateNegativeVisualSource(previousRun,plan))
     checkpointError={code:'NEGATIVE_VISUAL_SOURCE_INVALID',
       detail:'Solo se acepta MED-T03 concluido con diez PASS, MED-T03-02 BLOCKED y PaymentIntent PROCESSING propio; no se repite cobro.'};
 }
 if(phase==='clinical'||phase==='visual'){
   try{
     checkpoint=loadCheckpoint(data,q.body?.checkpointId,plan,Date.now(),
       {allowExpiredForReadOnlyVisual:phase==='visual'});
     if(phase==='clinical'){
       const window=clinicalWindow(checkpoint);
       if(!window.ready)checkpointError={code:'MED_T01_CLINICAL_WINDOW_NOT_OPEN',
         detail:'La cita certificada aún no está en ventana clínica. Inicia entre '+window.allowedFrom+' y '+window.allowedTo+' (UTC).'};
     }else{
       previousRun=getRun(q.body?.previousRunId||'');
       if(!validateVisualSource(previousRun,checkpoint,getRun))
         checkpointError={code:'MED_T01_VISUAL_SOURCE_NOT_CERTIFIED',
           detail:'La revisión visual requiere una ejecución clínica completa, con diez PASS y solo los pasos 02/09 bloqueados, vinculada al mismo expediente.'};
     }
   }catch(e){checkpointError={code:'MED_T01_FINANCIAL_CHECKPOINT_INVALID',detail:String(e.message).slice(0,180)};}
 }
 const preflight=validateRunPreflight({
   caseIds:caseIds?.length?caseIds:plan.cases.map(x=>x.id),
   phase,planDigest:plan.digest,checkpoint,checkpointError,previousRun,checkpointId:q.body?.checkpointId,previousRunId:q.body?.previousRunId,imminentSlotsReady:false,
   prepareFixtures:q.body?.prepareFixtures,
   passwords:pw,appointments,
   teleBasicAvailable:Boolean((process.env.TELE_BASIC_USER&&process.env.TELE_BASIC_PASSWORD)||(basics.tele?.username&&basics.tele?.password))
 });
 if(checkpointError){preflight.errors.push(checkpointError);preflight.ready=false;}
 if(!preflight.ready)return r.status(422).json({code:'UAT_PRECONDITIONS_NOT_MET',
   error:'El agente no ha iniciado una prueba que por configuración terminaría bloqueada.',
   preflight});

 let id;const job={state:'RUNNING',prepareFixtures:q.body?.prepareFixtures===true,startedAt:new Date().toISOString(),steps:[],caseResults:[],summary:{total:0,passed:0,failed:0,blocked:0}};
 const emit=e=>{
  if(e.type==='started'){id=e.runId;job.id=id;job.summary.total=e.total;active=id;jobs.set(id,job);}
  if(e.type==='step'){job.steps.push(e.result);job.summary.passed+=Number(e.result.status==='PASS');job.summary.failed+=Number(e.result.status==='FAIL');job.summary.blocked+=Number(e.result.status==='BLOCKED');}
  if(e.type==='finished'){job.state='DONE';job.finishedAt=new Date().toISOString();job.caseResults=e.caseResults;job.summary=e.summary;job.checkpointId=e.checkpointId||null;if(Array.isArray(e.results))job.steps=e.results;active=null;}
 };
 execute(plan,{caseIds,passwords:pw,basics,appointments,phase,checkpoint,previousRun,prepareFixtures:q.body?.prepareFixtures===true},emit).catch(e=>{job.state='ERROR';job.error=String(e.message).slice(0,200);active=null;});
 r.status(202).json({runId:id,state:'RUNNING'});
});
const okay=id=>/^[0-9a-f-]{36}$/.test(id);
function getRun(id){if(!okay(id))return null;if(jobs.has(id))return jobs.get(id);try{return JSON.parse(fs.readFileSync(path.join(data,'runs',id+'.json'),'utf8'));}catch{return null}}
app.get('/api/checkpoints/:id',(q,r)=>{
 if(!plan)return err(r,'Excel no cargado',409);
 try{
  const cp=loadCheckpoint(data,q.params.id,plan,Date.now(),{allowExpiredForReadOnlyVisual:true});
  const window=clinicalWindow(cp);
  r.json({id:cp.id,sourceRunId:cp.sourceRunId,appointmentId:cp.appointmentId,
   startsAt:cp.createdAppointments['MED-T01'].startsAt,endsAt:cp.createdAppointments['MED-T01'].endsAt,
   patient:cp.actors.patient,doctor:cp.actors.doctor,clinicalWindow:window});
 }catch(e){err(r,String(e.message).slice(0,190),404);}
});
app.get('/api/runs/recent',(_q,r)=>{const ids=fs.readdirSync(path.join(data,'runs')).filter(x=>x.endsWith('.json'));const items=ids.map(x=>{const j=getRun(x.slice(0,-5));return j&&{id:j.id,startedAt:j.startedAt,summary:j.summary}}).filter(Boolean).sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt)).slice(0,20);r.json({active,items})});
app.get('/api/runs/:id',(q,r)=>{const j=getRun(q.params.id);return j?r.json(j):err(r,'Run no encontrada',404)});
app.get('/api/runs/:id/evidence/:file',(q,r)=>{const {id,file}=q.params;if(!okay(id)||!/^[A-Z0-9-]{6,40}\.png$/.test(file))return err(r,'Ruta inválida');const loc=path.join(data,'evidence',id,file);if(!fs.existsSync(loc))return err(r,'No hay captura',404);r.type('png').sendFile(loc)});
app.get('/api/runs/:id/report.json',(q,r)=>{const j=getRun(q.params.id);if(!j)return err(r,'Run no encontrada',404);r.attachment('CarePoint-V4-UAT-'+q.params.id+'.json').json(j)});
app.get('/api/runs/:id/report.xlsx',async(q,r)=>{
 const j=getRun(q.params.id);if(!j)return err(r,'Run no encontrada',404);
 const w=new ExcelJS.Workbook();w.creator='CarePoint V4 UAT Agent';
 const sh=w.addWorksheet('Resumen');for(const row of [['Run ID',q.params.id],['Fecha',j.startedAt],['Total',j.summary?.total||0],['PASS',j.summary?.passed||0],['FAIL',j.summary?.failed||0],['BLOCKED',j.summary?.blocked||0]])sh.addRow(row);
 const cs=w.addWorksheet('Casos');cs.columns=[{header:'Caso',key:'id',width:18},{header:'Escenario',key:'scenario',width:55},{header:'Estado',key:'status',width:18},{header:'PASS',key:'pass',width:11},{header:'FAIL',key:'fail',width:11},{header:'Bloqueados',key:'blocked',width:14}];
 for(const x of j.caseResults||[])cs.addRow(x);
 const ss=w.addWorksheet('Pasos');ss.columns=[{header:'Paso',key:'stepId',width:23},{header:'Caso',key:'caseId',width:16},{header:'Nº',key:'step',width:7},{header:'Acción',key:'action',width:62},{header:'Esperado',key:'expected',width:62},{header:'Estado',key:'status',width:14},{header:'Resultado observado',key:'detail',width:76},{header:'Captura',key:'evidence',width:24},{header:'Fecha',key:'at',width:25}];
 for(const x of j.steps||j.results||[])ss.addRow(x);
 for(const s of [cs,ss]){s.views=[{state:'frozen',ySplit:1}];s.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};s.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF16334B'}};s.autoFilter={from:'A1',to:s===cs?'F1':'I1'};}
 r.set('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');r.set('Content-Disposition','attachment; filename=CarePoint-V4-UAT-Resultados-'+q.params.id+'.xlsx');r.send(Buffer.from(await w.xlsx.writeBuffer()));
});
app.use((e,_q,r,_n)=>err(r,e.code==='LIMIT_FILE_SIZE'?'Excel mayor de 6 MB':'Solicitud inválida'));
app.use(express.static(path.join(__dirname,'public'),{index:'index.html',maxAge:0}));
app.listen(Number(process.env.PORT||4690),'0.0.0.0',()=>console.log('CarePoint V4 UAT Agent ready'));
