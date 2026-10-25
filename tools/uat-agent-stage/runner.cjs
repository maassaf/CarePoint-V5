'use strict';
const {chromium}=require('playwright');
const {TokenVerifier,RoomServiceClient}=require('livekit-server-sdk');
const {runDemoMediaTest}=require('./browser-media.cjs');
const {runCarePointMedia,endCarePointMedia,verifyCarePointPanel,closeCarePointMedia}=require('./carepoint-media-e2e.cjs');
const {summarizeLoginRequest,summarizeLoginFailure}=require('./patient-login-request-contract.cjs');
const {stabilizeFlutterLogin}=require('./flutter-login-stability.cjs');
const {visualCare,visualDoctorAgenda}=require('./carepoint-visual-e2e.cjs');
const {runSyntheticBookingStep}=require('./fixtures.cjs');
const {inspectScopedProfessionalState,readonlySteps,ownedFromCheckpoint}=require('./professional-acceptance-snapshot.cjs');
const {visualNegativePanel,verifyNegativeJoin,reconcileNegative}=require('./negative-payment-e2e.cjs');
const {insuranceDeniedStep}=require('./insurance-denied-e2e.cjs');
const {copayStep}=require('./copay-stage.cjs');
const {clinicAuditStep}=require('./clinic-financial-audit.cjs');
const {reconcile:reconcileCopay}=require('./copay-final-audit.cjs');
const copayCheckpoint=require('./copay-checkpoint.cjs');
const {fullInsuranceStep}=require('./insurance-full-financial.cjs');
const {reconcile:reconcileFullInsurance}=require('./insurance-full-final-audit.cjs');
const fullInsuranceCheckpoint=require('./insurance-full-checkpoint.cjs');
const {selectUatSteps,mergeCertifiedMedT01,attachOriginalScreenshots}=require('./med-t01-phase-results.cjs');
const {mergeVisualSource,remainingVisualStepIds,copyPriorEvidence}=require('./med-t01-visual-resume.cjs');
const {mergeNegativeVisual}=require('./negative-visual-resume.cjs');
const {mergeInsuranceVisual}=require('./insurance-visual-resume.cjs');
const {checkpointFromRun,persistCheckpoint}=require('./uat-checkpoint.cjs');
const fs=require('fs'),path=require('path'),crypto=require('crypto');

const urls={patient:'https://patientv4.167.86.92.207.nip.io/',doctor:'https://doctorv4.167.86.92.207.nip.io/',provider:'https://providerv4.167.86.92.207.nip.io/',transport:'https://transportproviderv4.167.86.92.207.nip.io/',pay:'https://paymentsimulator.167.86.92.207.nip.io/',tele:'https://telemedicinesimulator.167.86.92.207.nip.io/'};
const fin=process.env.PAYMENT_SIM_URL,tele=process.env.TELEMED_SIM_URL,cp=process.env.CAREPOINT_API_URL;
const data=process.env.DATA_DIR||'/data';
function assertion(condition,msg){if(!condition)throw Error(msg)}
async function http(url,options={},allowError=false){
 const response=await fetch(url,{...options,signal:AbortSignal.timeout(14000)});
 const body=await response.text();let result={};try{result=JSON.parse(body)}catch{result={body:body.slice(0,300)}}
 if(!allowError&&!response.ok)throw Error('HTTP '+response.status+' '+(result.error||result.message||''));
 return {status:response.status,body:result,text:body};
}
function paymentHeaders(){return {'x-simulator-key':process.env.PAYMENT_SIM_KEY,'content-type':'application/json'};}
async function verifySarPaymentAdapter(runId){
 const idempotencyKey='uat-sar-'+runId.slice(0,16),reference='UAT-SAR-'+runId.slice(0,12);
 const {status,body}=await http(fin+'/v1/payment-intents',{method:'POST',headers:paymentHeaders(),body:JSON.stringify({idempotencyKey,reference,amountMinor:15500,currency:'SAR'})});
 assertion(status===200&&body?.status==='SUCCEEDED'&&body?.simulated===true,'Adaptador V4 SAR no responde correctamente');
 return {currency:'SAR',status:body.status,reference:body.reference,simulated:body.simulated};
}
async function verifySarInsuranceAdapter(runId){
 const {status,body}=await http(fin+'/v1/eligibility',{method:'POST',headers:paymentHeaders(),body:JSON.stringify({idempotencyKey:'uat-sar-ins-'+runId.slice(0,16),appointmentId:'appt-'+runId.slice(0,12),serviceId:'svc-'+runId.slice(0,12),payerCode:'UAT',externalPolicyRef:'UAT-POL-'+runId.slice(0,12),totalMinor:15500,currency:'SAR'})});
 assertion(status===200&&body?.status==='ELIGIBLE'&&body?.simulated===true,'Adaptador seguro SAR no responde correctamente');
 assertion(body.estimatedInsurerMinor+body.estimatedPatientMinor===15500,'Suma seguro/copago SAR incorrecta');
 return {currency:'SAR',status:body.status,insured:body.estimatedInsurerMinor,patient:body.estimatedPatientMinor,simulated:true};
}

function teleHeaders(){return {'x-simulator-key':process.env.TELEMED_SIM_KEY,'content-type':'application/json'};}
async function payment(scenario,runId,type='consultation'){
 const amount=type==='medical_transport'?'73.30':'64.30';
 const input={patientId:'uatagent',providerId:type==='medical_transport'?'transport-demo':'doctor-demo',amount,method:'card',scenario,currency:'USD',reference:'UAT-'+runId.slice(0,8)};
 const {body:r}=await http(fin+'/simulate/payment',{method:'POST',headers:{...paymentHeaders(),'idempotency-key':'run-'+runId+'-'+scenario+'-'+type},body:JSON.stringify(input)});
 assertion(r.status===scenario,'Resultado inesperado '+r.status+' vs '+scenario);
 assertion(r.simulated===true,'Respuesta no es simulación');
 return {scenario,status:r.status,reasonCode:r.reasonCode,amount:r.amount,transactionId:r.transactionId,simulated:true};
}
async function insurance(scenario,runId,type='consultation'){
 const input={patientId:'uatagent',serviceType:type,claimAmount:'100.00',currency:'USD',scenario,policyId:'TEST-POLICY'};
 const {body:r}=await http(fin+'/simulate/insurance',{method:'POST',headers:{...paymentHeaders(),'idempotency-key':'run-'+runId+'-'+scenario+'-'+type},body:JSON.stringify(input)});
 assertion(r.status===scenario,'Resultado inesperado '+r.status);
 assertion(Math.abs(r.coveredAmount+r.patientResponsibility-r.claimAmount)<0.001,'Cobertura no concilia');
 return {scenario,coveredAmount:r.coveredAmount,patientResponsibility:r.patientResponsibility,status:r.status,simulated:true};
}
async function auditExport(kind){
 const route=kind==='insurance'?'insurance':'payments';
 const a=await http(fin+'/logs/'+route,{headers:paymentHeaders()});
 assertion(a.status===200,'Log no accesible');
 const csv=await http(fin+'/export/'+route+'.csv',{headers:paymentHeaders()});
 assertion(csv.status===200&&csv.text.length>15,'CSV vacío');
 return {kind,logLength:a.text.length,csvBytes:csv.text.length};
}
async function demo(scenario,role,runId){
 const room='demo-agent-'+runId.slice(0,12);
 const q=await http(tele+'/api/demo/session',{method:'POST',headers:teleHeaders(),body:JSON.stringify({room,role,scenario})},true);
 if(['approved','insurance_approved'].includes(scenario)){
  assertion(q.status===200&&q.body.participantToken,'Token demo no emitido');
  const verify=new TokenVerifier(process.env.LIVEKIT_API_KEY,process.env.LIVEKIT_API_SECRET);
  const signed=await verify.verify(q.body.participantToken);
  assertion(signed.video?.room===room,'Token de sala incorrecta');
  return {result:'ALLOW',role,scenario,room,serverUrl:q.body.serverUrl,signed:true};
 }else{
  assertion(q.status===409&&q.body.error==='DEMO_FINANCIAL_CLEARANCE_REQUIRED','Se permitió demo sin clearance');
  return {result:'DENY',role,scenario,httpStatus:q.status};
 }
}
async function checkLiveKit(){
 const client=new RoomServiceClient(process.env.LIVEKIT_URL,process.env.LIVEKIT_API_KEY,process.env.LIVEKIT_API_SECRET);
 const rooms=await client.listRooms();
 assertion(Array.isArray(rooms),'LiveKit rooms API no funciona');
 return {connected:true,roomsFound:rooms.length};
}
function blocked(msg){return {status:'BLOCKED',detail:msg};}
function passed(detail,evidence){return {status:'PASS',detail:typeof detail==='string'?detail:JSON.stringify(detail),...(evidence?{evidence}:{})};}
const casePortal=(id)=>id.startsWith('MED-')?'patient':id.startsWith('OTH-')?'patient':id.startsWith('TR-')?'patient':id.startsWith('SIM-P')||id.startsWith('SIM-I')?'pay':'tele';
async function loginPatientBrowser(page,email,password){
 if(!email||!password)return {ok:false,detail:'No se proporcionó contraseña de la cuenta de paciente para iniciar sesión en Chromium.'};
 // The V4 Patient Portal uses Flutter Canvas, not regular HTML forms.
 // Enable the Flutter accessibility/semantics tree before attempting the login.
 await page.locator('flt-semantics-placeholder').waitFor({state:'attached',timeout:14000});
 await page.locator('flt-semantics-placeholder').evaluate(el=>el.click());
 const userField=page.locator('input[type="text"]').first();
 const passField=page.locator('input[type="password"]').first();
 await userField.waitFor({state:'attached',timeout:17000});
 await passField.waitFor({state:'attached',timeout:17000});
 const stable=await stabilizeFlutterLogin({page,userField,passField,email,password});
 if(!stable)
  return {ok:false,detail:'Los valores visibles en campos Flutter no coinciden tras intentos controlados de estabilización. Se cancela el login sin realizar POST.'};
 const signIn=page.getByRole('button',{name:/^sign in$/i});
 if(await signIn.count()!==1)return {ok:false,detail:'No se detectó un botón inequívoco Sign in en el árbol de accesibilidad de Flutter.'};
 let loginPayload=null;
 const onLoginRequest=request=>{
   if(/\/iam\/login(?:\?|$)/.test(request.url())&&request.method()==='POST')
     loginPayload=summarizeLoginRequest(request,email,password);
 };
 page.on('request',onLoginRequest);
 const response=page.waitForResponse(r=>/\/(?:iam|auth)\/login(?:\?|$)/.test(r.url())&&r.request().method()==='POST',{timeout:9000}).catch(()=>null);
 await signIn.click({timeout:8000});
 const loginResponse=await response;
 page.off('request',onLoginRequest);
 if(loginResponse&&!loginResponse.ok())return {ok:false,detail:summarizeLoginFailure(loginResponse,loginPayload)};
 try{
  await page.waitForFunction(()=>{
   const all=[...document.querySelectorAll('flt-semantics,[role]')].map(x=>(x.getAttribute('aria-label')||'')+' '+(x.textContent||'')).join(' ');
   const signIn=[...document.querySelectorAll('[role="button"]')].some(x=>x.textContent?.trim().toLowerCase()==='sign in');
   return !signIn&&/\b(?:home|find care|finance|account|dashboard|sign out|my appointments)\b/i.test(all);
  },null,{timeout:17000});
  return {ok:true,detail:'El navegador completó el formulario y mostró navegación del paciente autenticado (Flutter semántico).'};
 }catch{
  return {ok:false,detail:'Credenciales enviadas en Flutter, pero no hay evidencia inequívoca de una pantalla autenticada. No afirmar PASS.'};
 }
}
async function loginDoctorBrowser(page,email,password){
 const start=await loginPatientBrowser(page,email,password);
 if(start.ok)return start;
 // Some doctor builds show Agenda rather than Home after a successful login.
 if(start.detail?.includes('no hay evidencia inequívoca')){
  const authenticated=await page.getByText(/^Agenda$/i).first().isVisible().catch(()=>false);
  if(authenticated)return {ok:true,detail:'Doctor Web autenticado con navegación Agenda visible.'};
 }
 return start;
}
async function browserScreenshot(ctx,kind,stepId){
 const address=urls[kind],basic=(kind==='pay'||kind==='tele')?
   (process.env[kind==='pay'?'PAY_BASIC_USER':'TELE_BASIC_USER']&&process.env[kind==='pay'?'PAY_BASIC_PASSWORD':'TELE_BASIC_PASSWORD']?
    {username:process.env[kind==='pay'?'PAY_BASIC_USER':'TELE_BASIC_USER'],password:process.env[kind==='pay'?'PAY_BASIC_PASSWORD':'TELE_BASIC_PASSWORD']}:
    ctx.basics?.[kind]):undefined;
 if((kind==='pay'||kind==='tele')&&(!basic?.username||!basic?.password))return blocked('La captura del simulador requiere el usuario y contraseña Basic; puede introducirlos en el panel al ejecutar.');
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const bc=await browser.newContext({viewport:{width:1366,height:850},...(basic?.username&&basic?.password?{httpCredentials:basic}:{})});
  const page=await bc.newPage();
  const response=await page.goto(address,{waitUntil:'domcontentloaded',timeout:16000});
  await page.waitForTimeout(900);
  const status=response?.status()||0,title=await page.title();
  assertion(status===200,'Portal HTTP '+status);
  let authResult=null;
  if(kind==='patient'&&ctx.accounts?.patient){
   const pw=ctx.passwords?.patient||ctx.passwords?.common||'';
   try{authResult=await loginPatientBrowser(page,ctx.accounts.patient,pw);}
   catch(e){authResult={ok:false,detail:'No se completó login visual Flutter: '+String(e.message||e).slice(0,190)};}
  }
  const filename=stepId+'.png';
  await page.screenshot({path:path.join(ctx.evidenceDir,filename),fullPage:false,animations:'disabled',timeout:10000});
  await bc.close();
  return authResult
   ?{status:authResult.ok?'PASS':'BLOCKED',detail:authResult.detail+' Pantalla y captura HTTP '+status+'.',evidence:filename}
   :passed('Portal abierto en Chromium real. HTTP '+status+'. Título: '+title+'. Nota: no equivale a login autenticado.',filename);
 }finally{await browser.close();}
}
async function apiLogin(role,ctx){
 if(ctx.sessions[role])return ctx.sessions[role];
 const email=ctx.accounts[role]||(role==='admin'?'admin@carepoint.test':undefined);
 const password=ctx.passwords[role]||ctx.passwords.common||'';
 if(!email||!password)return null;
 const r=await http(cp+'/iam/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password})},true);
 if(r.status!==200&&r.status!==201)throw Error('Login CarePoint HTTP '+r.status+'; revisar cuenta y clave');
 const token=r.body.accessToken||r.body.tokens?.accessToken||r.body.access?.token;
 if(!token)return null;
 ctx.sessions[role]=token;
 return token;
}
async function readCarePoint(pathname,token){
 return http(cp+pathname,{headers:{authorization:'Bearer '+token,'content-type':'application/json'}},true);
}
async function visitCarePoint(ctx,caseItem,step,first){
 const id=caseItem.id,act=String(step.action||'').toLowerCase();
 const role=id.startsWith('TR-')?'transport':id.startsWith('OTH-')?'provider':id.startsWith('MED-')?'doctor':'patient';
 if(first){
  // A visible screenshot verifies the portal loads, but not account authentication.
  const kind=casePortal(id);
  try{
   const shot=await browserScreenshot(ctx,kind,step.id);
   const patientToken=await apiLogin('patient',ctx);
   if(!patientToken)return {...shot,status:'BLOCKED',detail:'Portal visible; login paciente y E2E no ejecutados: proporcionar contraseña en la pantalla del agente.',evidence:shot.evidence};
   const mine=await readCarePoint('/bookings/me',patientToken);
   if(mine.status!==200)return {status:'FAIL',detail:'Login válido, pero /bookings/me respondió HTTP '+mine.status,evidence:shot.evidence};
   const providerToken=await apiLogin(role,ctx);
   if(shot.status==='PASS')return {...shot,detail:'Inicio de sesión visual autenticado verificado en navegador Flutter; API paciente y consulta de agenda HTTP 200. Captura real de paciente.'};
   return {...shot,status:'BLOCKED',detail:'API paciente autenticada y agenda HTTP 200'+(providerToken?'; profesional autenticado por API.':'.')+' Sin embargo, falta login visual del paciente. '+shot.detail};
  }catch(e){return {status:'FAIL',detail:'Prueba de login/portal: '+e.message};}
 }
 if(act.includes('autenticar')||act.includes('iniciar sesión')||act.includes('entrar con')){
  const wanted=act.includes('paciente')?'patient':role;
  const t=await apiLogin(wanted,ctx);
  if(!t)return blocked('No se ha proporcionado credencial válida de '+wanted+' o MFA pendiente.');
  if(!act.includes('cita')&&!act.includes('agenda')&&!String(step.expected||'').toLowerCase().includes('cita'))
     return passed('Autenticación CarePoint API válida para '+wanted+' (token no guardado en evidencias).');
  const assigned=ctx.appointments[id];
  if(!assigned)return blocked('Inicio de sesión '+wanted+' verificado por API, pero no hay ID de cita para localizarla o comprobar su estado.');
  const isProfessional=wanted==='doctor'||wanted==='provider';
  const url=isProfessional?'/provider/appointments':'/bookings/me';
  const qr=await readCarePoint(url,t);
  if(qr.status!==200)return blocked('Sesión correcta, pero la agenda '+wanted+' respondió HTTP '+qr.status+'; no se confirmó la cita.');
  const rows=Array.isArray(qr.body)?qr.body:Array.isArray(qr.body?.items)?qr.body.items:[];
  const actual=rows.find(x=>x.id===assigned);
  if(!actual)return blocked('Autenticación correcta, pero la cita '+assigned+' no se encontró en agenda '+wanted+' para este escenario.');
  if(isProfessional){
   const patientToken=await apiLogin('patient',ctx);
   if(!patientToken)return blocked('La cita está en la agenda profesional, pero falta sesión paciente para comparar titularidad.');
   const patientList=await readCarePoint('/bookings/me',patientToken);
   if(patientList.status!==200)return blocked('Cita localizada en agenda médica; no se pudo consultar agenda paciente, HTTP '+patientList.status);
   const patientRow=(Array.isArray(patientList.body)?patientList.body:patientList.body?.items||[]).find(x=>x.id===assigned);
   if(!patientRow)return blocked('Cita de agenda médica ausente de agenda paciente: '+assigned);
   if(actual.patientId!==patientRow.patientId||actual.providerId!==patientRow.providerId)return {status:'FAIL',detail:'Identidad paciente/profesional discordante entre agendas para '+assigned};
   if(id==='MED-T01'&&wanted==='doctor')
     return visualDoctorAgenda({ctx,doctorRow:actual,patientRow,appointmentId:assigned,loginDoctorBrowser});
   return blocked('VALIDACIÓN PARCIAL: cita '+assigned+' aparece en las dos agendas por API, con mismo paciente y médico, estado '+actual.status+'. Falta demostrar apertura de la agenda en Doctor Web con navegador autenticado.');
  }
  return blocked('Cita localizada por API, pero falta confirmación visual de la agenda del actor.');
 }
 if((act.includes('localizar')||act.includes('consultar')||act.includes('revisar'))&&(act.includes('cita')||act.includes('agenda'))){
  const t=await apiLogin('patient',ctx);
  if(!t)return blocked('Se requiere cuenta paciente V4 para consultar citas.');
  const q=await readCarePoint('/bookings/me',t);
  if(q.status!==200)return {status:'FAIL',detail:'Citas: HTTP '+q.status};
  const rows=Array.isArray(q.body)?q.body:Array.isArray(q.body?.items)?q.body.items:[];
  const target=ctx.appointments[id];
  if(!target)return blocked('API de citas HTTP 200 ('+rows.length+' filas), pero falta appointmentId real del escenario; no se ha localizado la cita exigida.');
  const matched=rows.find(x=>x.id===target);
  return matched?blocked('Cita '+target+' localizada, pero todavía falta comprobar condiciones de la prestación, finanzas y correspondencia con el proveedor.')
    :blocked('La cita '+target+' no aparece en las '+rows.length+' entradas de la agenda paciente.');
 }
 if(act.includes('token')||act.includes('unirse')||act.includes('canjoin')||act.includes('estado / canjoin')){
  const t=await apiLogin('patient',ctx);
  const appointmentId=ctx.appointments[id];
  if(!t||!appointmentId)return blocked('Hace falta login paciente y appointmentId real asociado al caso.');
  const q=await readCarePoint('/telehealth/appointments/'+encodeURIComponent(appointmentId),t);
  if(q.status!==200)return {status:'FAIL',detail:'Telehealth status HTTP '+q.status};
  const stat=q.body;
  const tNow=Date.now(),start=Date.parse(stat.joinOpensAt),end=Date.parse(stat.joinClosesAt);
  if(!Number.isFinite(start)||!Number.isFinite(end)||typeof stat.canJoin!=='boolean'||typeof stat.financialClearance?.cleared!=='boolean')
   return {status:'FAIL',detail:'Respuesta telehealth incompleta: faltan datos financieros, canJoin o ventana de acceso para cita '+appointmentId};
  const inside=tNow>=start&&tNow<=end;
  const consent=stat.consentGranted===true,ready=stat.participantReady===true;
  const ended=stat.status==='ENDED'||stat.status==='CANCELLED';
  const expectedCanJoin=stat.financialClearance.cleared&&inside&&consent&&ready&&!ended;
  if(expectedCanJoin!==stat.canJoin)
   return {status:'FAIL',detail:'INCOHERENCIA de gating: API devuelve canJoin='+stat.canJoin+', calculado='+expectedCanJoin+' (finanzas='+stat.financialClearance.cleared+', ventana='+inside+', consentimiento='+consent+', preparación='+ready+', sesiónCerrada='+ended+').'};
  if(!inside)return blocked('GATE FINANCIERO COMPROBADO: cleared='+stat.financialClearance.cleared+', canJoin='+stat.canJoin+' por estar fuera de la ventana ['+stat.joinOpensAt+', '+stat.joinClosesAt+']. Es el resultado correcto de backend; falta abrir el panel de teleconsulta en Flutter para PASS de interfaz.');
  return blocked('GATE BACKEND COHERENTE: cleared='+stat.financialClearance.cleared+', canJoin='+stat.canJoin+', consent='+consent+', ready='+ready+'. Falta contrastar con el panel visual de consulta y medios WebRTC en CarePoint.');
 }
 if(act.includes('reconciliar')){
  const aid=ctx.appointments[id];
  if(!aid)return blocked('No se puede reconciliar: no existe cita de este escenario; se requiere activar creación ficticia o aportar appointmentId.');
  const t=await apiLogin('patient',ctx);
  if(!t)return blocked('No se puede reconciliar sin paciente autenticado.');
  const [a,b]=await Promise.all([readCarePoint('/bookings/me',t),readCarePoint('/billing/me',t)]);
  if(a.status!==200||b.status!==200)return blocked('Conciliación incompleta: agenda HTTP '+a.status+', facturación HTTP '+b.status);
  const apt=(Array.isArray(a.body)?a.body:a.body?.items||[]).find(x=>x.id===aid);
  const invoice=(b.body?.invoices||[]).find(x=>x.appointmentId===aid);
  if(!apt||!invoice)return blocked('Falta cita o factura vinculada en la API del paciente: '+aid);
  const intents=(b.body?.paymentIntents||[]).filter(x=>x.invoiceId===invoice.id);
  const receipts=(b.body?.receipts||[]).filter(x=>x.invoiceId===invoice.id);
  if(apt.status==='CONFIRMED'&&Number(invoice.balanceDueMinor)>0&&!receipts.length)return {status:'FAIL',detail:'Cita CONFIRMED sin evidencia de saldo liquidado: '+aid+', factura '+invoice.id};
  if(id==='MED-T01'){
    const proof=ctx.carepointMediaProof?.[id];
    if(!proof?.auditVerified||!proof.ended)return blocked('Conciliación financiera localizada, pero faltan auditoría de cierre y evidencia real de WebRTC; cita='+aid);
    const session=await readCarePoint('/telehealth/appointments/'+encodeURIComponent(aid),t);
    if(session.status!==200||session.body?.status!=='ENDED'||session.body?.canJoin!==false||session.body?.id!==proof.sessionId)
      return {status:'FAIL',detail:'Consulta cerrada incongruente en conciliación final para cita ficticia '+aid};
    const expectedReceipt=ctx.paymentReceipts?.[id];
    if(!expectedReceipt || !receipts.some(r=>r.id===expectedReceipt.id&&r.invoiceId===invoice.id&&r.currency===invoice.currency) ||
       Number(invoice.balanceDueMinor)!==0||apt.status!=='CONFIRMED')
      return {status:'FAIL',detail:'Inconsistencia financiera en conciliación final de '+aid+'; comprobar estado, factura y recibo'};
    return passed('Conciliación completa: cita '+aid+' CONFIRMED con transición inicial REQUESTED, factura '+invoice.id+' saldada, recibo verificado, teleconsulta ENDED y auditoría independiente '+proof.auditEventId+'.');
  }
  return blocked('RECONCILIACIÓN PARCIAL por API: cita='+aid+', estado='+apt.status+', factura='+invoice.id+', saldo='+invoice.balanceDueMinor+', intentos='+intents.length+', recibos='+receipts.length+'. Falta correlación con logs y sesión finalizada.');
 }
 if(act.includes('conceder consentimiento'))return id==='MED-T01' ? runCarePointMedia({ctx,caseId:id,apiLogin,http,cp}) : blocked('No se ha implementado aún el ensayo audiovisual real de este escenario.');
 if(act.includes('finalizar consulta'))return id==='MED-T01' ? endCarePointMedia({ctx,caseId:id,apiLogin,http,cp}) : blocked('No hay prueba de sesión iniciada en CarePoint para este escenario.');
 return blocked('Acción del Excel no tiene aún un ejecutor reproducible seguro. Requiere fixture/cita concreta, permisos o validación de interfaz.');
}
async function runStep(ctx,c,step){
 const n=Number(step.num||0),id=c.id,act=String(step.action||'').toLowerCase();
 if(ctx.phase==='professional_acceptance_readonly'){
  const scoped=ownedFromCheckpoint(ctx.acceptanceSource,id);
  if(!scoped)return blocked('READ_ONLY_PHASE_REQUIRES_OWNED_PRIOR_UAT_RUN');
  return inspectScopedProfessionalState({caseId:id,appointmentId:scoped.appointmentId,
   ownership:scoped.ownership,cp,apiLogin,http,ctx});
 }
 if(ctx.phase==='clinic_financial'&&['MED-C01','OTH-C01'].includes(id)&&n>=8)
  return clinicAuditStep({ctx,cid:id,num:n,apiLogin,http,cp});
 if(ctx.phase==='full_insurance_financial'&&id==='MED-T04'&&n>=6&&n<=10)
  return fullInsuranceStep({ctx,num:n,apiLogin,http,cp});
 if(ctx.phase==='full_insurance_clinical'&&id==='MED-T04'){
  if(n===11)return verifyCarePointPanel({ctx,caseId:id,apiLogin,http,cp});
  if(n===12){
   const aid=ctx.appointments[id],patient=await apiLogin('patient',ctx),
     doctor=await apiLogin('doctor',ctx);
   if(!aid||!patient||!doctor)return blocked('Cita MED-T04 o sesiones de ambos actores ausentes.');
   const [pr,dr]=await Promise.all([
     readCarePoint('/bookings/me',patient),readCarePoint('/provider/appointments',doctor)]);
   if(pr.status!==200||dr.status!==200)return blocked('No se consultaron ambas agendas MED-T04.');
   const rows=x=>Array.isArray(x)?x:x?.items||[];
   const patientRow=rows(pr.body).find(x=>x.id===aid),doctorRow=rows(dr.body).find(x=>x.id===aid);
   if(!patientRow||!doctorRow)return {status:'FAIL',detail:'Cita de seguro total no aparece en las dos agendas.'};
   return visualDoctorAgenda({ctx,doctorRow,patientRow,appointmentId:aid,
     loginDoctorBrowser,caseId:id,expectedStatus:'CONFIRMED'});
  }
  if(n===13)return runCarePointMedia({ctx,caseId:id,apiLogin,http,cp});
  if(n===14)return endCarePointMedia({ctx,caseId:id,apiLogin,http,cp});
  if(n===15)return reconcileFullInsurance({ctx,apiLogin,http,cp});
  return blocked('Paso clínico MED-T04 inesperado.');
 }
 if(ctx.phase==='copay_financial'&&id==='MED-T05'&&n>=6&&n<=10)
  return copayStep({ctx,num:n,apiLogin,http,cp});
 if(ctx.phase==='copay_clinical'&&id==='MED-T05'){
  if(n===11)return verifyCarePointPanel({ctx,caseId:id,apiLogin,http,cp});
  if(n===12){
   const aid=ctx.appointments[id],p=await apiLogin('patient',ctx),d=await apiLogin('doctor',ctx);
   if(!aid||!p||!d)return blocked('Falta cita y ambas cuentas en UAT.');
   const [pr,dr]=await Promise.all([readCarePoint('/bookings/me',p),readCarePoint('/provider/appointments',d)]);
   if(pr.status!==200||dr.status!==200)return blocked('No se pudieron consultar ambas agendas.');
   const rows=x=>Array.isArray(x)?x:x?.items||[];
   const patientRow=rows(pr.body).find(x=>x.id===aid),doctorRow=rows(dr.body).find(x=>x.id===aid);
   if(!patientRow||!doctorRow)return {status:'FAIL',detail:'Cita MED-T05 ausente de agenda.'};
   return visualDoctorAgenda({ctx,doctorRow,patientRow,appointmentId:aid,loginDoctorBrowser,caseId:id,expectedStatus:'CONFIRMED'});
  }
  if(n===13)return runCarePointMedia({ctx,caseId:id,apiLogin,http,cp});
  if(n===14)return endCarePointMedia({ctx,caseId:id,apiLogin,http,cp});
  if(n===15)return reconcileCopay({ctx,apiLogin,http,cp});
  return blocked('MED-T05 clínico paso inesperado.');
 }
 if(ctx.phase==='insurance_visual'&&id==='MED-T06'&&n===2)
  return visualCare({ctx,candidate:ctx.candidates?.[id],loginPatientBrowser,caseId:id});
 if(ctx.phase==='insurance_visual'&&id==='MED-T06'&&n===12){
  const aid=ctx.appointments[id],patient=await apiLogin('patient',ctx),doctor=await apiLogin('doctor',ctx);
  if(!aid||!patient||!doctor||ctx.insuranceProof?.[id]?.authorizationStatus!=='DENIED')
   return blocked('No hay cita UAT y póliza denegada original autenticadas; no se verifica ninguna cita ajena.');
  const [pr,dr]=await Promise.all([readCarePoint('/bookings/me',patient),readCarePoint('/provider/appointments',doctor)]);
  if(pr.status!==200||dr.status!==200)
   return blocked('Las dos agendas autenticadas no están accesibles en V4.');
  const rows=x=>Array.isArray(x)?x:x?.items||[];
  const patientRow=rows(pr.body).find(x=>x.id===aid),doctorRow=rows(dr.body).find(x=>x.id===aid);
  if(!patientRow||!doctorRow)return {status:'FAIL',detail:'La cita original no aparece en ambas agendas.'};
  return visualDoctorAgenda({ctx,doctorRow,patientRow,appointmentId:aid,loginDoctorBrowser,caseId:id,expectedStatus:'REQUESTED'});
 }
 if(ctx.phase==='negative_visual'&&id==='MED-T03'&&n===2){
  return visualCare({ctx,candidate:ctx.candidates?.[id],loginPatientBrowser,caseId:id});
 }
 if(ctx.phase==='insurance_denied'&&id==='MED-T06'&&n>=6)
  return insuranceDeniedStep({ctx,num:n,apiLogin,http,cp,visualDoctorAgenda,loginDoctorBrowser});
 if(ctx.phase==='negative' && ['MED-T02','MED-T03'].includes(id)){
  if(n===8)return visualNegativePanel({ctx,cid:id,apiLogin,http,cp});
  if(n===9){
   const aid=ctx.appointments[id];
   const patient=await apiLogin('patient',ctx),doctor=await apiLogin('doctor',ctx);
   if(!aid||!patient||!doctor)return blocked('Para localizar la cita en Doctor Web se requieren ambas sesiones y appointmentId propio.');
   const [pr,dr]=await Promise.all([readCarePoint('/bookings/me',patient),readCarePoint('/provider/appointments',doctor)]);
   if(pr.status!==200||dr.status!==200)return blocked('No se verificó la cita en ambas agendas por API antes de buscarla visualmente.');
   const patientRow=(Array.isArray(pr.body)?pr.body:pr.body?.items||[]).find(x=>x.id===aid);
   const doctorRow=(Array.isArray(dr.body)?dr.body:dr.body?.items||[]).find(x=>x.id===aid);
   if(!patientRow||!doctorRow)return {status:'FAIL',detail:'Cita generada ausente en alguna de las agendas autenticadas.'};
   return visualDoctorAgenda({ctx,doctorRow,patientRow,appointmentId:aid,loginDoctorBrowser,caseId:id,expectedStatus:'REQUESTED'});
  }
  if(n===10)return verifyNegativeJoin({ctx,cid:id,apiLogin,http,cp});
  if(n===11)return reconcileNegative({ctx,cid:id,apiLogin,http,cp});
 }
 const bookingResult=await runSyntheticBookingStep({ctx,c,step,apiLogin,http});
 if(bookingResult&&n===2&&bookingResult.status==='BLOCKED'&&ctx.candidates?.[id]&&
     (['OTH-H01','OTH-I01'].includes(id)||id==='MED-T01'||ctx.phase==='clinic_financial'&&['MED-C01','OTH-C01'].includes(id)||ctx.phase==='full_insurance_financial'&&id==='MED-T04'||ctx.phase==='copay_financial'&&id==='MED-T05'||ctx.phase==='negative'&&['MED-T02','MED-T03'].includes(id)||ctx.phase==='insurance_denied'&&id==='MED-T06')){
  return visualCare({ctx,candidate:ctx.candidates[id],loginPatientBrowser,caseId:id});
 }
 if(bookingResult)return bookingResult;
 if(id==='MED-T01'&&n===8)return verifyCarePointPanel({ctx,caseId:id,apiLogin,http,cp});
 if(id==='SIM-P01'||id==='SIM-P02'){
  if(n===1)return browserScreenshot(ctx,'pay',step.id);
  if(n===2){const q=await http(fin+'/logs/payments',{headers:paymentHeaders()});return passed('Clave API aceptada: HTTP '+q.status);}
  if(act.includes('simular')){
   let scenario=id==='SIM-P01'?'approved':n===3?'declined':'pending';
   const probe=await payment(scenario,ctx.id);if(id==='SIM-P01')return passed({sandbox:probe,carepointSarAdapter:await verifySarPaymentAdapter(ctx.id)});return passed(probe);
  }
  if(act.includes('consultar'))return passed(await auditExport('payments'));
  if(act.includes('exportar'))return passed(await auditExport('payments'));
  return blocked('El último paso solicita revisión humana de evidencia y de vinculación contable.');
 }
 if(id==='SIM-I01'){
  if(n===1)return browserScreenshot(ctx,'pay',step.id);
  if(n===2){const q=await http(fin+'/logs/insurance',{headers:paymentHeaders()});return passed('API de seguros autenticada: '+q.status);}
  if(act.includes('simular')){const sandbox=await insurance(n===3?'approved':n===4?'partial':'rejected',ctx.id);return n===3?passed({sandbox,carepointSarInsuranceAdapter:await verifySarInsuranceAdapter(ctx.id)}):passed(sandbox);}
  if(act.includes('consultar')||act.includes('exportar'))return passed(await auditExport('insurance'));
  return blocked('Correlación con CarePoint y evidencia final requieren validación del escenario.');
 }
 if(id==='SIM-T01'||id==='SIM-T02'){
  if(n===1){
   const shot=await browserScreenshot(ctx,'tele',step.id);
   if(shot.status!=='PASS')return shot;
   const q=await http(tele+'/api/diagnostics');assertion(q.body.livekit?.reachable&&q.body.carepoint?.reachable,'LiveKit o CarePoint no accesible');
   return {...shot,detail:'Pantalla real; LiveKit y API CarePoint responden.'};
  }
  if(n===2){await checkLiveKit();return passed(await demo('approved','PATIENT',ctx.id));}
  if(n===3)return passed(await demo(id==='SIM-T02'?'pending':'approved','PATIENT',ctx.id));
  if(id==='SIM-T02'&&n===4)return passed(await demo('declined','PATIENT',ctx.id));
  if(id==='SIM-T01'&&n===4)return passed(await demo('approved','DOCTOR',ctx.id));
  if(id==='SIM-T01'&&n===5){
    const basic=process.env.TELE_BASIC_USER&&process.env.TELE_BASIC_PASSWORD?
       {username:process.env.TELE_BASIC_USER,password:process.env.TELE_BASIC_PASSWORD}:ctx.basics?.tele;
    if(!basic?.username||!basic?.password)return blocked('La prueba audiovisual necesita usuario y contraseña Basic del simulador (campos del panel).');
    const proof=await runDemoMediaTest({basic,apiKey:process.env.TELEMED_SIM_KEY,evidenceDir:ctx.evidenceDir,runId:ctx.id});
    ctx.mediaProof=proof;
    return passed(proof.details,proof.initial);
  }
  if(id==='SIM-T01'&&n===6){
    return ctx.mediaProof?passed('Desconexión y reconexión WebRTC de ambos participantes verificadas.',ctx.mediaProof.reconnected):blocked('No se realizó o no pasó el ensayo WebRTC del paso anterior.');
  }

  if(id==='SIM-T02'&&n===5){const r=await http(tele+'/api/audit',{headers:teleHeaders()});return passed('Auditoría HTTP '+r.status+'; eventos: '+r.body.count);}
  if(id==='SIM-T01'&&n===7){const r=await http(tele+'/api/audit',{headers:teleHeaders()});return passed('Auditoría verificable: '+r.body.count+' eventos');}
  return blocked('Audio/vídeo bidireccional y reconexión requieren navegador WebRTC con dispositivos simulados; tokens válidos por sí solos NO son prueba de medios.');
 }
 if(id==='SIM-T03'||id==='SIM-T04'||id==='SIM-T05'){
  if(n===1){const t=await apiLogin('patient',ctx);return t?passed('Paciente autenticado en backend CarePoint'):blocked('Se necesita contraseña V4 de paciente.');}
  if(n===2){const t=await apiLogin('patient',ctx);return t?passed('Token V4 obtenido, no persistido.'):blocked('Falta autenticación V4.');}
  if(n>=3){const t=await apiLogin('patient',ctx),appointmentId=ctx.appointments[id];if(!t||!appointmentId)return blocked('No hay cuenta autenticada o appointmentId para este caso.');const r=await readCarePoint('/telehealth/appointments/'+encodeURIComponent(appointmentId),t);
   if(r.status!==200)return {status:'FAIL',detail:'Estado de cita HTTP '+r.status};
   if(n===3)return blocked('Estado de cita recuperado HTTP 200. Requiere validación contra expectativa exacta del escenario; canJoin='+String(r.body.canJoin)+'.');
   if(id==='SIM-T03'&&r.body.financialClearance?.cleared===false&&r.body.canJoin===false)return passed('El backend bloquea acceso por autorización financiera no válida.');
   return blocked('No es seguro deducir éxito de autorización/hardware/otro actor solo con esta respuesta.');}
 }
 if(id.startsWith('TR-')){
  if(n===1)return visitCarePoint(ctx,c,step,true);
  if(act.includes('simulador')||act.includes('escenario financiero'))return passed(await payment(id==='TR-P02'?'declined':'approved',ctx.id,'medical_transport'));
  if(act.includes('seguro'))return passed(await insurance('partial',ctx.id,'medical_transport'));
  if(act.includes('asignar')||act.includes('aceptar')||act.includes('actualizar solicitud'))return blocked('Flujo de transporte no demuestra una autorización financiera vinculante. No automatizar asignación sin ese control.');
  return visitCarePoint(ctx,c,step,false);
 }
 return visitCarePoint(ctx,c,step,n===1);
}
async function execute(plan,options,emit){
 const id=crypto.randomUUID(),startedAt=new Date().toISOString();
 const dir=path.join(data,'evidence',id);fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const selected=new Set(Array.isArray(options.caseIds)&&options.caseIds.length?options.caseIds:plan.cases.map(x=>x.id));
 const cases=plan.cases.filter(x=>selected.has(x.id));
 const phase=options.phase||'full',checkpoint=options.checkpoint;
 if(phase==='clinic_financial'&&(cases.length!==1||!['MED-C01','OTH-C01'].includes(cases[0]?.id)))
  throw Error('CLINIC_FINANCIAL_SINGLE_CASE_ONLY');
 if(['full_insurance_financial','full_insurance_clinical'].includes(phase)&&(cases.length!==1||cases[0]?.id!=='MED-T04'))throw Error('FULL_INSURANCE_SINGLE_CASE_ONLY');
 if(['copay_financial','copay_clinical'].includes(phase)&&(cases.length!==1||cases[0]?.id!=='MED-T05'))throw Error('COPAY_SINGLE_CASE_ONLY');
 if(phase==='insurance_denied'&&(cases.length!==1||cases[0]?.id!=='MED-T06'))
  throw Error('INSURANCE_DENIED_REQUIRES_MED_T06_ONLY');
 if(phase==='negative'&&(cases.length!==1||!['MED-T02','MED-T03'].includes(cases[0]?.id)))
  throw Error('NEGATIVE_PHASE_REQUIRES_EXACT_CASE');
 if(phase==='professional_acceptance_readonly'&&
    (!cases.length||cases.some(c=>!readonlySteps([c]).length)||!options.previousRun?.id))
  throw Error('PROFESSIONAL_ACCEPTANCE_READONLY_REQUIRES_OWNED_SOURCE');
 const steps=phase==='professional_acceptance_readonly'?readonlySteps(cases):
  phase==='clinic_financial'?plan.steps.filter(x=>selected.has(x.caseId)&&x.num<=10):
  phase==='full_insurance_financial'?plan.steps.filter(x=>selected.has(x.caseId)&&x.num<=10):
  phase==='full_insurance_clinical'?plan.steps.filter(x=>selected.has(x.caseId)&&x.num>=11):
  phase==='copay_financial'?plan.steps.filter(x=>selected.has(x.caseId)&&x.num<=10):
   phase==='copay_clinical'?plan.steps.filter(x=>selected.has(x.caseId)&&x.num>=11):
   phase==='insurance_visual'?
   plan.steps.filter(x=>selected.has(x.caseId)&&['MED-T06-02','MED-T06-12'].includes(x.id)):
   phase==='negative_visual'?
   plan.steps.filter(x=>x.id==='MED-T03-02'&&selected.has(x.caseId)):
   phase==='visual'?
   plan.steps.filter(x=>selected.has(x.caseId)&&remainingVisualStepIds(options.previousRun).includes(x.id)):
   selectUatSteps(plan,selected,phase);
 const source=(['clinical','visual','copay_clinical','full_insurance_clinical'].includes(phase))?checkpoint:['negative_visual','insurance_visual','professional_acceptance_readonly'].includes(phase)?options.previousRun:null;
 const ctx={id,startedAt,planDigest:plan.digest,phase,evidenceDir:dir,
   accounts:{admin:'admin@carepoint.test',...plan.accounts},passwords:options.passwords||{},basics:options.basics||{},
   appointments:phase==='professional_acceptance_readonly'?{...source.appointments}:
    ['negative_visual','insurance_visual'].includes(phase)?{...source.appointments}:phase==='full_insurance_clinical'?{'MED-T04':source.appointmentId}:phase==='copay_clinical'?{'MED-T05':source.appointmentId}:source?{'MED-T01':source.appointmentId}:(options.appointments||{}),
   seededAppointments:{...(options.appointments||{})},
   prepareFixtures:['clinical','copay_clinical','full_insurance_clinical'].includes(phase)?true:options.prepareFixtures===true,
   createdAppointments:source?.createdAppointments,
   acceptanceSource:phase==='professional_acceptance_readonly'?source:undefined,
   candidates:source?.candidates,slotReservations:source?.slotReservations,
   bookingInitialStatus:['negative_visual','insurance_visual'].includes(phase)?{...source.bookingInitialStatus}:phase==='full_insurance_clinical'?{'MED-T04':source.bookingInitialStatus}:phase==='copay_clinical'?{'MED-T05':source.bookingInitialStatus}:source?{'MED-T01':source.bookingInitialStatus}:undefined,
   insuranceProof:source?.insuranceProof,copayProof:source?.copayProof,fullInsuranceProof:source?.fullInsuranceProof,
   paymentReceipts:source?.paymentReceipts,paymentIntents:['negative_visual','insurance_visual','copay_clinical','full_insurance_clinical'].includes(phase)?source.paymentIntents:undefined,invoices:source?.invoices,
   financialBeforePayment:source?.financialBeforePayment,
   checkpointId:['negative_visual','insurance_visual'].includes(phase)?null:source?.id||null,sourceRunId:['negative_visual','insurance_visual'].includes(phase)?source.id:source?.sourceRunId||null,
   sessions:{},cases,steps,results:[],state:'RUNNING'};
 const t0=Date.now();
 emit({type:'started',runId:id,total:steps.length,cases:cases.length});
 for(const c of cases){
  for(const s of steps.filter(x=>x.caseId===c.id)){
   let result;
   try{result=await runStep(ctx,c,s)}catch(e){result={status:'FAIL',detail:'Error verificable: '+String(e.message||e).slice(0,360)}}
   const row={stepId:s.id,caseId:c.id,step:s.num,action:s.action,expected:s.expected,status:result.status,detail:result.detail||'',evidence:result.evidence||null,at:new Date().toISOString(),durationMs:Date.now()-t0};
   ctx.results.push(row);emit({type:'step',runId:id,result:row,done:ctx.results.length,total:steps.length});
  }
 }
 if(phase==='full_insurance_financial'){
  const checkpoint=fullInsuranceCheckpoint.create(ctx);
  if(checkpoint)ctx.checkpointId=fullInsuranceCheckpoint.persist(data,checkpoint);
 }
 if(phase==='full_insurance_clinical'){
  ctx.results=fullInsuranceCheckpoint.merge(source,ctx.results);
  for(const row of ctx.results){
   if(row.step>10||!row.evidence)continue;
   if(!/^MED-T04-(?:01|02)\.png$/.test(row.evidence))
    throw Error('FULL_INSURANCE_ORIGINAL_SCREENSHOT_INVALID');
   fs.copyFileSync(path.join(data,'evidence',source.sourceRunId,row.evidence),
     path.join(dir,row.evidence),fs.constants.COPYFILE_EXCL);
  }
 }
 if(phase==='copay_financial'){
  const checkpoint=copayCheckpoint.create(ctx);
  if(checkpoint)ctx.checkpointId=copayCheckpoint.persist(data,checkpoint);
 }
 if(phase==='copay_clinical'){
  ctx.results=copayCheckpoint.merge(source,ctx.results);
  for(const row of ctx.results){
   if(row.step>10||!row.evidence)continue;
   if(!/^MED-T05-(?:01|02)\.png$/.test(row.evidence))throw Error('COPAY_INVALID_ORIGINAL_SCREENSHOT');
   fs.copyFileSync(path.join(data,'evidence',source.sourceRunId,row.evidence),
    path.join(dir,row.evidence),fs.constants.COPYFILE_EXCL);
  }
 }
 if(phase==='insurance_visual'){
  const justVisual=ctx.results;
  ctx.results=mergeInsuranceVisual(data,source,justVisual,dir);
 }
 if(phase==='negative_visual'){
  const justVisual=ctx.results;
  ctx.results=mergeNegativeVisual(data,source,justVisual,dir);
 }
 if(phase==='financial'){
  const evidence=checkpointFromRun(ctx);
  if(evidence){ctx.checkpointId=persistCheckpoint(data,evidence);}
 }
 if(phase==='clinical'&&source){
   ctx.results=mergeCertifiedMedT01(source,ctx.results);
   attachOriginalScreenshots(data,source,dir,ctx.results);
 }
 if(phase==='visual'&&source&&options.previousRun){
   const latestVisual=ctx.results;
   ctx.results=mergeVisualSource(options.previousRun,latestVisual);
   copyPriorEvidence(data,options.previousRun.id,ctx.results,latestVisual,dir);
   ctx.sourceRunId=options.previousRun.id;
 }
 const caseResults=cases.map(c=>{const s=ctx.results.filter(r=>r.caseId===c.id);const count=key=>s.filter(r=>r.status===key).length;
  return {id:c.id,scenario:c.scenario,scope:c.scope,total:s.length,pass:count('PASS'),fail:count('FAIL'),blocked:count('BLOCKED'),status:count('FAIL')?'FAIL':count('BLOCKED')?(count('PASS')?'PARTIAL':'BLOCKED'):'PASS'};
 });
 ctx.state='DONE';ctx.finishedAt=new Date().toISOString();ctx.caseResults=caseResults;ctx.summary={total:ctx.results.length,passed:ctx.results.filter(x=>x.status==='PASS').length,failed:ctx.results.filter(x=>x.status==='FAIL').length,blocked:ctx.results.filter(x=>x.status==='BLOCKED').length};
 for(const id of Object.keys(ctx.carepointMediaHandles||{}))await closeCarePointMedia(ctx,id);
 ctx.carepointMediaHandles=undefined;
 ctx.sessions={};ctx.passwords={};ctx.basics={};ctx.acceptanceSource=undefined;
 fs.writeFileSync(path.join(data,'runs',id+'.json'),JSON.stringify({...ctx,evidenceDir:undefined},null,2),{mode:0o600});
 emit({type:'finished',runId:id,summary:ctx.summary,caseResults,checkpointId:ctx.checkpointId,results:ctx.results});
 return {id,startedAt,finishedAt:ctx.finishedAt,summary:ctx.summary,caseResults,checkpointId:ctx.checkpointId,sourceRunId:ctx.sourceRunId,results:ctx.results};
}
module.exports={execute};
