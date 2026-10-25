const $=id=>document.getElementById(id);let plan=null,selected=new Set(),runId='',latest=null,timer=null;
function node(tag,value,cls){const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;return n;}
async function call(url,opts){const r=await fetch(url,{cache:'no-store',...opts});let v;try{v=await r.json()}catch{v={error:'Respuesta inválida'}}if(!r.ok)throw Error((v.preflight?.errors?.length?v.preflight.errors.map(e=>e.detail).join(' | '):v.error)||'HTTP '+r.status);return v}
const badge=s=>node('span',s,'badge '+s);
function cases(){
 if(!plan)return;const b=$('caseRows');b.replaceChildren();$('caseFilter').replaceChildren(new Option('Todos',''));
 $('planStatus').textContent='Excel cargado';$('fileMeta').textContent=plan.filename+' | '+plan.counts.cases+' casos | '+plan.counts.steps+' pasos';$('total').textContent=plan.counts.steps;$('runBtn').disabled=false;
 for(const c of plan.cases){const tr=node('tr'),td=node('td'),check=document.createElement('input');check.type='checkbox';check.checked=selected.has(c.id);check.onchange=()=>check.checked?selected.add(c.id):selected.delete(c.id);td.append(check);tr.append(td,node('td',c.id),node('td',c.scope+' / '+c.modality),node('td',c.scenario),node('td',c.priority));const s=node('td');s.append(badge(latest?.caseResults?.find(x=>x.id===c.id)?.status||'—'));tr.append(s);const box=node('td');if(['SIM-T03','SIM-T04','SIM-T05'].includes(c.id)||c.id.startsWith('MED-')||c.id.startsWith('OTH-')){const i=node('input');i.placeholder='ID cita existente (opcional)';i.title='Reutilizar cita V4 de prueba: nunca se repetirá reserva ni pago';i.dataset.appointment=c.id;box.append(i);}else box.textContent='Excel';tr.append(box);b.append(tr);$('caseFilter').append(new Option(c.id+' '+c.scenario.slice(0,22),c.id));}
}
function results(){
 if(!latest)return;const rows=latest.steps||latest.results||[],s=latest.summary||{},total=s.total||0;const pct=total?Math.floor(rows.length/total*100):0;
 $('runLabel').textContent=latest.state+' | '+(latest.phase||'diagnóstico')+' | '+latest.id+' | '+rows.length+'/'+total+(latest.checkpointId?' | EXPEDIENTE: '+latest.checkpointId:'');
 $('total').textContent=total;$('passed').textContent=s.passed||0;$('failed').textContent=s.failed||0;$('blocked').textContent=s.blocked||0;$('progressNum').textContent=pct+'%';$('progressBar').style.width=pct+'%';
 const b=$('stepRows');b.replaceChildren();const f=$('caseFilter').value,st=$('statusFilter').value;
 for(const row of rows.filter(x=>(!f||x.caseId===f)&&(!st||x.status===st))){const tr=node('tr');tr.append(node('td',row.stepId),node('td',row.action),node('td',row.expected),node('td',row.detail));const state=node('td');state.append(badge(row.status));tr.append(state);const ev=node('td');if(row.evidence){const a=node('a','Ver captura','link');a.href='/api/runs/'+latest.id+'/evidence/'+row.evidence;a.target='_blank';a.rel='noopener';ev.append(a);}else ev.textContent='—';tr.append(ev);b.append(tr);}
 if(latest.state==='DONE'){for(const [k,ext]of [['exportXlsx','xlsx'],['exportJson','json']]){$(k).href='/api/runs/'+latest.id+'/report.'+ext;$(k).classList.remove('disabled');}}
}
async function refresh(){if(!runId)return;try{latest=await call('/api/runs/'+runId);results();cases();if(latest.state!=='RUNNING'){clearInterval(timer);timer=null;$('runBtn').disabled=false;reloadRunHistory();}}catch(e){$('runLabel').textContent=e.message}}
$('uploadBtn').onclick=async()=>{const f=$('file').files[0];if(!f)return alert('Selecciona el Excel .xlsx');const data=new FormData();data.append('file',f);$('uploadBtn').disabled=true;try{plan=await call('/api/upload',{method:'POST',body:data});selected=new Set(plan.cases.filter(x=>x.id==='MED-T01').map(x=>x.id));latest=null;cases();$('casesSubtitle').textContent=plan.counts.cases+' escenarios';}catch(e){alert(e.message)}finally{$('uploadBtn').disabled=false}};
$('selectAll').onclick=()=>{if(plan){selected=new Set(plan.cases.map(x=>x.id));cases()}};
$('selectSim').onclick=()=>{if(plan){selected=new Set(plan.cases.filter(x=>x.id.startsWith('SIM-')).map(x=>x.id));cases()}};
$('allCheckbox').onchange=()=>{if(plan){selected=$('allCheckbox').checked?new Set(plan.cases.map(x=>x.id)):new Set();cases()}};
$('runBtn').onclick=async()=>{if(!plan||!selected.size)return alert('Selecciona casos');
if($('runPhase').value==='copay_refund'){
 if(selected.size!==1||!selected.has('MED-T05'))return alert('Fase 10: seleccionar solo MED-T05.');
 if($('prepareFixtures').checked)return alert('Fase 10: desactivar crear citas ficticias.');
 if($('checkpointId').value.trim()||$('previousRunId').value.trim()||
    [...document.querySelectorAll('[data-appointment]')].some(x=>x.value.trim()))
    return alert('Fase 10: deja vacíos los IDs de cita, expediente y ejecución.');
 const confirmation=$('refundConfirmation')?.value.trim();
 if(confirmation!=='CONFIRMAR REEMBOLSO FICTICIO MED-T05 46,50 SAR')
   return alert('Fase 10: escribe la frase de confirmación completa.');
 const passwords={common:$('commonPassword').value,patient:$('patientPassword').value,
  doctor:$('doctorPassword').value,admin:$('adminPassword').value};
 if(!(passwords.common||(passwords.patient&&passwords.doctor&&passwords.admin)))
  return alert('Fase 10 requiere las credenciales V4 de paciente, médico y administrador.');
 $('runBtn').disabled=true;
 try{
  const r=await call('/api/med-t05/refund',{method:'POST',
   headers:{'content-type':'application/json'},
   body:JSON.stringify({caseId:'MED-T05',phase:'copay_refund',passwords,confirmation})});
  runId=r.runId;
  latest=await call('/api/runs/'+runId);
  results();cases();location.hash='steps';
  await reloadRunHistory();await updateCopayCompensationStatus();
 }catch(e){alert(e.message)}
 finally{
  for(const key of ['commonPassword','patientPassword','doctorPassword','adminPassword'])$(key).value='';
  $('refundConfirmation').value='';$('runBtn').disabled=false;
 }
 return;
}

if($('runPhase').value==='professional_acceptance_readonly'){
 const chosen=[...selected];
 const allowed=['MED-T04','MED-C01','OTH-C01','OTH-H01','OTH-I01'];
 if(!chosen.length||chosen.some(id=>!allowed.includes(id)))
  return alert('Aceptación profesional: selecciona solo escenarios admitidos.');
 if($('prepareFixtures').checked)
  return alert('Aceptación profesional SOLO LECTURA: desactiva crear citas ficticias.');
 if(!$('previousRunId').value.trim()||$('checkpointId').value.trim()||
    [...document.querySelectorAll('[data-appointment]')].some(x=>x.value.trim()))
  return alert('Aceptación profesional: introduce únicamente el ID de la ejecución UAT original.');
 const common=$('commonPassword').value;
 if(!common&&!$('patientPassword').value)
  return alert('Aceptación profesional: requiere contraseña V4 de paciente.');
 if(!common&&chosen.some(id=>['MED-T04','MED-C01'].includes(id))&&!$('doctorPassword').value)
  return alert('Aceptación profesional: requiere contraseña V4 de médico.');
 if(!common&&chosen.some(id=>['OTH-C01','OTH-H01','OTH-I01'].includes(id))&&!$('providerPassword').value)
  return alert('Aceptación profesional: requiere contraseña V4 de otro proveedor.');
}
if($('runPhase').value==='clinic_financial'){
 const selection=[...selected];
 if(selection.length!==1||!['MED-C01','OTH-C01'].includes(selection[0]))
  return alert('Fase 13: selecciona solo MED-C01 o solo OTH-C01.');
 if(!$('prepareFixtures').checked)return alert('Fase 13: activa crear citas ficticias.');
 if($('checkpointId').value.trim()||$('previousRunId').value.trim()||
   [...document.querySelectorAll('[data-appointment]')].some(x=>x.value.trim()))
  return alert('Fase 13: deja todos los IDs antiguos vacíos; no reutilizar pagos.');
 const actor=selection[0]==='MED-C01'?'doctorPassword':'providerPassword';
 if(!$('commonPassword').value&&(!$('patientPassword').value||!$(actor).value))
  return alert('Fase 13: falta contraseña paciente o profesional ficticio V4.');
}
if(['full_insurance_financial','full_insurance_clinical'].includes($('runPhase').value)){
 const phase=$('runPhase').value;
 if(selected.size!==1||!selected.has('MED-T04'))
  return alert('MED-T04: selecciona solo este escenario.');
 if([...document.querySelectorAll('[data-appointment]')].some(x=>x.value.trim())||
    $('previousRunId').value.trim())
  return alert('MED-T04: IDs de citas existentes y ejecuciones anteriores deben estar vacíos.');
 if(phase==='full_insurance_financial'&&
    (!$('prepareFixtures').checked||$('checkpointId').value.trim()))
  return alert('Fase 11: activar citas ficticias y dejar el ID de expediente vacío.');
 if(phase==='full_insurance_clinical'&&
    ($('prepareFixtures').checked||!$('checkpointId').value.trim()))
  return alert('Fase 12: desactivar crear citas e introducir expediente nuevo de Fase 11.');
}
if(['copay_financial','copay_clinical'].includes($('runPhase').value)){
 const phase=$('runPhase').value;
 if(selected.size!==1||!selected.has('MED-T05'))return alert('MED-T05: seleccionar solo este escenario.');
 if([...document.querySelectorAll('[data-appointment]')].some(x=>x.value.trim())||$('previousRunId').value.trim())
  return alert('MED-T05: dejar los IDs de citas existentes y ejecuciones anteriores vacíos.');
 if(phase==='copay_financial'&&(!$('prepareFixtures').checked||$('checkpointId').value.trim()))
  return alert('Fase 8: activar citas ficticias y dejar expediente vacío.');
 if(phase==='copay_clinical'&&($('prepareFixtures').checked||!$('checkpointId').value.trim()))
  return alert('Fase 9: desactivar citas nuevas e introducir expediente financiero certificado.');
}
if($('runPhase').value==='insurance_visual'){
 const chosen=[...selected];
 if(chosen.length!==1||chosen[0]!=='MED-T06')return alert('Fase 7: selecciona solo MED-T06.');
 if($('prepareFixtures').checked)return alert('Fase 7: desactiva crear citas ficticias.');
 if(!$('previousRunId').value.trim())return alert('Fase 7: introduce ID de ejecución MED-T06 anterior.');
 if($('checkpointId').value.trim()||
  [...document.querySelectorAll('[data-appointment]')].some(x=>x.value.trim()))
  return alert('Fase 7: deja vacíos IDs de citas y expediente financiero.');
}
if($('runPhase').value==='insurance_denied'){
 const chosen=[...selected];
 if(chosen.length!==1||chosen[0]!=='MED-T06'){
  alert('Fase 6: selecciona SOLO MED-T06, no otros casos.');return;
 }
 if(!$('prepareFixtures').checked){
  alert('Fase 6: activa la creación de cita FICTICIA nueva.');return;
 }
 if($('checkpointId').value.trim()||$('previousRunId').value.trim()||
   [...document.querySelectorAll('[data-appointment]')].some(x=>x.value.trim())){
  alert('Fase 6: deja vacíos todos los IDs existentes.');return;
 }
}
if($('runPhase').value==='negative_visual'){
 const arr=[...selected];
 if(arr.length!==1||arr[0]!=='MED-T03'){
  alert('Fase 5: selecciona SOLO MED-T03.');return;
 }
 if($('prepareFixtures').checked){
  alert('Fase 5 es SOLO LECTURA. Desactiva permitir crear citas ficticias.');return;
 }
 if(!$('previousRunId').value.trim()){
  alert('Fase 5: introduce ID de ejecución MED-T03 con diez PASS y paso 02 bloqueado.');return;
 }
 if($('checkpointId').value.trim()||
    [...document.querySelectorAll('[data-appointment]')].some(x=>x.value.trim())){
  alert('Fase 5: expediente e IDs de citas deben estar vacíos.');return;
 }
}
if($('runPhase').value==='negative'){
 const arr=[...selected];
 if(arr.length!==1||!['MED-T02','MED-T03'].includes(arr[0])){
  alert('Fase 4: selecciona SOLO MED-T02 o SOLO MED-T03, nunca ambos simultáneamente.');return;
 }
 if(!$('prepareFixtures').checked){
  alert('Fase 4 necesita permitir crear una cita FICTICIA nueva.');return;
 }
 if($('checkpointId').value.trim()||$('previousRunId').value.trim()||
    [...document.querySelectorAll('[data-appointment]')].some(x=>x.value.trim())){
  alert('Fase 4: deja en blanco TODOS los IDs de citas, expediente y ejecución anterior.');return;
 }
}
if(!$('prepareFixtures').checked&&selected.has('MED-T01')&&$('runPhase').value==='financial'){
 alert('MED-T01 completo requiere activar «Permitir que el agente cree citas FICTICIAS». Sin esto, los pasos 04–12 no se pueden certificar y no lanzaremos otro run falsamente bloqueado.');return;
}
const passwords={common:$('commonPassword').value,patient:$('patientPassword').value,doctor:$('doctorPassword').value,admin:$('adminPassword').value,provider:$('providerPassword').value,transport:$('providerPassword').value},basics={pay:{username:document.getElementById('basicPayUser').value,password:document.getElementById('basicPayPass').value},tele:{username:document.getElementById('basicTeleUser').value,password:document.getElementById('basicTelePass').value}},appointments={};for(const inp of document.querySelectorAll('[data-appointment]'))if(inp.value.trim())appointments[inp.dataset.appointment]=inp.value.trim();$('runBtn').disabled=true;try{const res=await call('/api/run',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({caseIds:[...selected],passwords,basics,appointments,phase:$('runPhase').value,checkpointId:$('checkpointId').value.trim(),previousRunId:$('previousRunId').value.trim(),prepareFixtures:$('prepareFixtures').checked})});runId=res.runId;for(const k of ['commonPassword','patientPassword','doctorPassword','adminPassword','providerPassword','basicPayPass','basicTelePass'])$(k).value='';latest={id:runId,state:'RUNNING',phase:$('runPhase').value,steps:[],caseResults:[],summary:{total:$('runPhase').value==='professional_acceptance_readonly'?selected.size:plan.steps.filter(x=>selected.has(x.caseId)&&($('runPhase').value==='financial'?x.num<=7:$('runPhase').value==='clinical'?(x.num===2||x.num>=8):$('runPhase').value==='visual'?(x.num===2||x.num===9):$('runPhase').value==='negative'?(x.caseId==='MED-T02'||x.caseId==='MED-T03'):$('runPhase').value==='negative_visual'?(x.id==='MED-T03-02'):$('runPhase').value==='insurance_denied'?(x.caseId==='MED-T06'):$('runPhase').value==='insurance_visual'?(['MED-T06-02','MED-T06-12'].includes(x.id)):$('runPhase').value==='clinic_financial'?(['MED-C01','OTH-C01'].includes(x.caseId)&&x.num<=10):$('runPhase').value==='full_insurance_financial'?(x.caseId==='MED-T04'&&x.num<=10):$('runPhase').value==='full_insurance_clinical'?(x.caseId==='MED-T04'&&x.num>=11):$('runPhase').value==='copay_financial'?(x.caseId==='MED-T05'&&x.num<=10):$('runPhase').value==='copay_clinical'?(x.caseId==='MED-T05'&&x.num>=11):true)).length}};results();location.hash='steps';timer=setInterval(refresh,1450);await refresh();}catch(e){alert(e.message);$('runBtn').disabled=false}};
$('refresh').onclick=refresh;$('caseFilter').onchange=results;$('statusFilter').onchange=results;
(async()=>{try{const s=await call('/health');$('connection').textContent=s.status==='ok'?'Agente activo · Solo V4':'Error';const p=await call('/api/plan');if(p.counts){plan=p;selected=new Set(p.cases.filter(x=>x.id==='MED-T01').map(x=>x.id));cases()}}catch(e){$('connection').textContent=e.message}})();

async function restoreRecentRun(){try{const history=await call('/api/runs/recent');if(!runId&&history.items?.length){runId=history.items[0].id;latest=await call('/api/runs/'+runId);results();cases();}}catch(e){console.warn('History unavailable');}}
setTimeout(restoreRecentRun,600);

async function reloadRunHistory(){try{const h=await call('/api/runs/recent');const s=$('runHistory');s.replaceChildren(new Option('Seleccionar ejecución',''));for(const v of h.items||[]){s.append(new Option(new Date(v.startedAt).toLocaleString('es-ES')+' · '+v.id.slice(0,8)+' · '+v.summary.passed+' PASS',v.id));}if(runId)s.value=runId;}catch(e){console.warn('Histórico no disponible');}}
$('loadRun').onclick=async()=>{const id=$('runHistory').value;if(!id)return;runId=id;await refresh();};
setTimeout(reloadRunHistory,1000);

$('runPhase').addEventListener('change',()=>{
 if($('runPhase').value!=='copay_refund')return;
 selected=new Set(['MED-T05']);$('prepareFixtures').checked=false;
 $('checkpointId').value='';$('previousRunId').value='';
 document.querySelectorAll('[data-appointment]').forEach(x=>x.value='');
 $('modeSummary').textContent='FASE 10 · REEMBOLSO DE PRUEBA MED-T05: sin reserva, ni cargo al paciente. Una sola devolución ficticia del copago original y auditoría del resultado.';
 cases();
});
$('runPhase').addEventListener('change',()=>{
 if($('runPhase').value!=='clinic_financial')return;
 selected=new Set(['MED-C01']);$('prepareFixtures').checked=false;
 $('previousRunId').value='';$('checkpointId').value='';
 document.querySelectorAll('[data-appointment]').forEach(x=>x.value='');
 cases();
});
$('runPhase').addEventListener('change',()=>{
 const phase=$('runPhase').value;
 if(!['full_insurance_financial','full_insurance_clinical'].includes(phase))return;
 selected=new Set(['MED-T04']);$('prepareFixtures').checked=false;
 $('previousRunId').value='';
 if(phase==='full_insurance_financial')$('checkpointId').value='';
 document.querySelectorAll('[data-appointment]').forEach(x=>x.value='');
 cases();
});
$('runPhase').addEventListener('change',()=>{
 const phase=$('runPhase').value;
 if(!['copay_financial','copay_clinical'].includes(phase))return;
 selected=new Set(['MED-T05']);$('prepareFixtures').checked=false;
 $('previousRunId').value='';
 if(phase==='copay_financial')$('checkpointId').value='';
 document.querySelectorAll('[data-appointment]').forEach(x=>x.value='');cases();
});
$('runPhase').addEventListener('change',()=>{
 if($('runPhase').value!=='insurance_visual')return;
 selected=new Set(['MED-T06']);
 $('prepareFixtures').checked=false;
 $('checkpointId').value='';
 document.querySelectorAll('[data-appointment]').forEach(x=>x.value='');
 cases();
});
$('runPhase').addEventListener('change',()=>{
 if($('runPhase').value!=='insurance_denied')return;
 selected=new Set(['MED-T06']);
 $('prepareFixtures').checked=false;
 $('checkpointId').value='';$('previousRunId').value='';
 document.querySelectorAll('[data-appointment]').forEach(x=>x.value='');
 cases();
});
$('runPhase').addEventListener('change',()=>{
 if($('runPhase').value!=='negative_visual')return;
 selected=new Set(['MED-T03']);
 $('prepareFixtures').checked=false;
 $('modeSummary').textContent='MODO RECUPERACIÓN VISUAL MED-T03: una búsqueda autenticada de solo lectura. NO se crean citas ni pagos.';
 $('checkpointId').value='';
 document.querySelectorAll('[data-appointment]').forEach(x=>{x.value=''});
 cases();
});
$('prepareFixtures').addEventListener('change',()=>{$('modeSummary').textContent=$('prepareFixtures').checked?
 'MODO UAT CON DATOS FICTICIOS: se permite reservar citas de prueba y ejecutar pagos de sandbox dentro de CarePoint V4 usando las credenciales que introduzcas; no se tocará V3.':
 'MODO DIAGNÓSTICO: se permiten lecturas, pero NO se crean citas, pagos ni autorizaciones en CarePoint. MED-T01-04 quedará BLOCKED.';});


async function updateCopayCompensationStatus(){
 try{
  const result=await call('/api/med-t05/compensation');
  const dest=$('copayRecoveryStatus');if(!dest)return;
  dest.textContent=result.ready?
   'MED-T05: conciliación financiera previa verificada. Puede utilizarse Fase 8 cuando se reúna el resto de requisitos.':
   'MED-T05 BLOQUEADO PARA NUEVA FASE 8: '+result.detail;
 }catch(e){const dest=$('copayRecoveryStatus');if(dest)dest.textContent='No puede verificarse el estado financiero; no repitas el copago.';}
}
setTimeout(updateCopayCompensationStatus,1300);
$('runPhase').addEventListener('change',updateCopayCompensationStatus);
