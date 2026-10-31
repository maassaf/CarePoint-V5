'use strict';
const {scenarioFor}=require('./professional-acceptance-contract.cjs');
const {ownedFromCheckpoint}=require('./professional-acceptance-snapshot.cjs');
function validateRunPreflight(input={}){
 const cases=Array.isArray(input.caseIds)?input.caseIds:[];
 const errors=[];
 const passwords=input.passwords||{}, appointments=input.appointments||{};
 const hasPassword=key=>typeof passwords[key]==='string'&&passwords[key].length>0;
 const common=hasPassword('common');
 if(input.phase==='professional_acceptance_readonly'){
  const source=input.previousRun;
  const known=cases.length>0&&cases.every(id=>scenarioFor(id));
  if(!known)errors.push({code:'PROFESSIONAL_READONLY_CASE_UNSUPPORTED',
   detail:'Selecciona solo escenarios profesionales del catálogo de aceptación.'});
  if(input.prepareFixtures!==false)
   errors.push({code:'PROFESSIONAL_READONLY_WRITES_FORBIDDEN',
    detail:'Desactiva crear citas ficticias: esta fase solo consulta datos anteriores.'});
  if(Object.values(appointments).some(Boolean)||input.checkpointId)
   errors.push({code:'PROFESSIONAL_READONLY_NEW_SOURCE_FORBIDDEN',
    detail:'El ID de ejecución anterior es la única fuente. Deja vacías las citas y el expediente.'});
  if(!source||!input.previousRunId||source.id!==input.previousRunId||
     source.state!=='DONE'||!input.planDigest||source.planDigest!==input.planDigest)
   errors.push({code:'PROFESSIONAL_READONLY_SOURCE_INVALID',
    detail:'Se requiere una ejecución UAT terminada del mismo Excel e ID declarado.'});
  else for(const id of cases){
   if(!ownedFromCheckpoint(source,id)||!source.caseResults?.some(c=>c.id===id))
    errors.push({code:'PROFESSIONAL_READONLY_APPOINTMENT_NOT_OWNED',
     detail:'La ejecución anterior no certifica una cita sintética propia para '+id+'.'});
  }
  if(!common&&!hasPassword('patient'))
   errors.push({code:'PROFESSIONAL_READONLY_PATIENT_LOGIN_REQUIRED',
    detail:'Se requiere cuenta de paciente V4.'});
  if(cases.some(id=>scenarioFor(id)?.providerClass==='DOCTOR')&&!common&&!hasPassword('doctor'))
   errors.push({code:'PROFESSIONAL_READONLY_DOCTOR_LOGIN_REQUIRED',
    detail:'Se requiere cuenta de médico V4.'});
  if(cases.some(id=>scenarioFor(id)?.providerClass==='OTHER_PROVIDER')&&!common&&!hasPassword('provider'))
   errors.push({code:'PROFESSIONAL_READONLY_PROVIDER_LOGIN_REQUIRED',
    detail:'Se requiere cuenta de otro proveedor V4.'});
  return {ready:errors.length===0,errors,mode:'PROFESSIONAL_ACCEPTANCE_READ_ONLY'};
 }
 if(input.phase==='negative_visual'){
  if(cases.length!==1||cases[0]!=='MED-T03')
   errors.push({code:'NEGATIVE_VISUAL_SINGLE_CASE_REQUIRED',detail:'Selecciona solo MED-T03.'});
  if(input.prepareFixtures===true)
   errors.push({code:'NEGATIVE_VISUAL_READ_ONLY_REQUIRED',detail:'Desactiva crear citas ficticias. La revisión solo permite lecturas.'});
  if(Object.values(appointments).some(Boolean))
   errors.push({code:'NEGATIVE_VISUAL_NO_SEEDED_APPOINTMENTS',detail:'Deja todos los IDs de cita manual vacíos.'});
  if(!common&&!hasPassword('patient'))
   errors.push({code:'NEGATIVE_VISUAL_PATIENT_PASSWORD_REQUIRED',detail:'Indica contraseña ficticia de paciente o común V4.'});
  if(!input.previousRun)
   errors.push({code:'NEGATIVE_VISUAL_SOURCE_REQUIRED',detail:'Selecciona una ejecución MED-T03 con 10 PASS y solo 02 bloqueado.'});
  return {ready:errors.length===0,errors,mode:'NEGATIVE_VISUAL_READ_ONLY'};
 }
 if(input.phase==='insurance_visual'){
  if(cases.length!==1||cases[0]!=='MED-T06')
   errors.push({code:'INSURANCE_VISUAL_SINGLE_CASE_REQUIRED',detail:'Selecciona solo MED-T06.'});
  if(input.prepareFixtures!==false)
   errors.push({code:'INSURANCE_VISUAL_NO_WRITES',detail:'Desactiva permitir crear citas ficticias.'});
  if(Object.values(appointments).some(Boolean)||input.checkpointId)
   errors.push({code:'INSURANCE_VISUAL_NO_SEEDED_IDS',detail:'Deja vacíos los IDs de citas y expediente financiero.'});
  if(!input.previousRun||!input.previousRunId)
   errors.push({code:'INSURANCE_VISUAL_SOURCE_REQUIRED',detail:'Indica ejecución anterior MED-T06 con 12 PASS y 2 BLOCKED.'});
  if(!common&&!hasPassword('patient'))
   errors.push({code:'INSURANCE_VISUAL_PATIENT_PASSWORD_REQUIRED',detail:'Introduce contraseña paciente o común V4.'});
  if(!common&&!hasPassword('doctor'))
   errors.push({code:'INSURANCE_VISUAL_DOCTOR_PASSWORD_REQUIRED',detail:'Introduce contraseña médico o común V4.'});
  return {ready:errors.length===0,errors,mode:'INSURANCE_VISUAL_READ_ONLY'};
 }
 if(input.phase==='clinic_financial'){
  if(cases.length!==1||!['MED-C01','OTH-C01'].includes(cases[0]))
   errors.push({code:'CLINIC_SINGLE_CASE_REQUIRED',detail:'Selecciona solo MED-C01 o solo OTH-C01.'});
  if(input.prepareFixtures!==true)
   errors.push({code:'CLINIC_SYNTHETIC_OPT_IN_REQUIRED',
    detail:'Activa crear citas ficticias para probar reserva y pago presencial.'});
  if(Object.values(appointments).some(Boolean)||input.checkpointId||input.previousRunId)
   errors.push({code:'CLINIC_NO_REUSED_APPOINTMENTS',
    detail:'Deja en blanco los IDs de cita, checkpoint y ejecución anteriores. No se reutilizan pagos.'});
  if(!common&&!hasPassword('patient'))
   errors.push({code:'CLINIC_PATIENT_PASSWORD_REQUIRED',detail:'Credencial paciente V4 obligatoria.'});
  const actor=cases[0]==='MED-C01'?'doctor':'provider';
  if(!common&&!hasPassword(actor))
   errors.push({code:'CLINIC_PROFESSIONAL_PASSWORD_REQUIRED',
     detail:'Credencial V4 del profesional '+actor+' obligatoria.'});
  return {ready:errors.length===0,errors,mode:'CLINIC_FINANCIAL'};
 }
 if(['full_insurance_financial','full_insurance_clinical'].includes(input.phase)){
  const clinical=input.phase==='full_insurance_clinical';
  if(cases.length!==1||cases[0]!=='MED-T04')
   errors.push({code:'FULL_INSURANCE_SINGLE_CASE_REQUIRED',detail:'Selecciona solo MED-T04.'});
  if(!clinical&&input.prepareFixtures!==true)
   errors.push({code:'FULL_INSURANCE_SYNTHETIC_OPT_IN_REQUIRED',
     detail:'Activa crear citas ficticias para la Fase 11.'});
  if(Object.values(appointments).some(Boolean)||input.previousRunId)
   errors.push({code:'FULL_INSURANCE_NO_EXISTING_APPOINTMENT',
     detail:'Deja vacíos todos los IDs de citas y ejecuciones anteriores.'});
  if(!common&&!hasPassword('patient'))
   errors.push({code:'FULL_INSURANCE_PATIENT_PASSWORD_REQUIRED',detail:'Introduce contraseña de paciente V4.'});
  if(!common&&!hasPassword('doctor'))
   errors.push({code:'FULL_INSURANCE_DOCTOR_PASSWORD_REQUIRED',detail:'Introduce contraseña de médico V4.'});
  if(clinical){
   if(!common&&!hasPassword('admin'))
    errors.push({code:'FULL_INSURANCE_ADMIN_AUDIT_REQUIRED',detail:'Introduce credencial de auditoría V4.'});
   if(!input.checkpoint&&!input.checkpointError)
    errors.push({code:'FULL_INSURANCE_CHECKPOINT_REQUIRED',detail:'Se necesita expediente certificado de Fase 11.'});
   if(input.prepareFixtures!==false)
    errors.push({code:'FULL_INSURANCE_CLINICAL_NO_WRITES',
      detail:'Fase 12 reutiliza cita; desactiva crear citas ficticias.'});
   if(input.teleBasicAvailable!==true)
    errors.push({code:'FULL_INSURANCE_TELE_BASIC_REQUIRED',
      detail:'Se necesita Basic del simulador telemedicina para capturas reales.'});
  }else if(input.checkpointId)
   errors.push({code:'FULL_INSURANCE_NEW_FINANCIAL_CHECKPOINT_REQUIRED',
     detail:'No reutilizar expediente anterior en Fase 11.'});
  return {ready:errors.length===0,errors,mode:clinical?'FULL_INSURANCE_CLINICAL':'FULL_INSURANCE_FINANCIAL'};
 }
 if(input.phase==='copay_financial'||input.phase==='copay_clinical'){
  const isClinical=input.phase==='copay_clinical';
  if(cases.length!==1||cases[0]!=='MED-T05')errors.push({code:'COPAY_SINGLE_CASE_REQUIRED',detail:'Solo MED-T05.'});
  if(!isClinical&&input.prepareFixtures!==true)errors.push({code:'COPAY_SYNTHETIC_OPT_IN_REQUIRED',detail:'Activar creación ficticia.'});
  if(Object.values(appointments).some(Boolean)||input.previousRunId)errors.push({code:'COPAY_NO_EXISTING_APPOINTMENTS',detail:'Dejar IDs antiguos vacíos.'});
  if(!common&&!hasPassword('patient'))errors.push({code:'COPAY_PATIENT_PASSWORD_REQUIRED',detail:'Credencial paciente necesaria.'});
  if(!common&&!hasPassword('doctor'))errors.push({code:'COPAY_DOCTOR_PASSWORD_REQUIRED',detail:'Credencial médico necesaria.'});
  if(isClinical){
   if(!common&&!hasPassword('admin'))errors.push({code:'COPAY_ADMIN_AUDIT_CREDENTIAL_REQUIRED',detail:'Auditoría V4 requiere credencial administrador.'});
   if(!input.checkpoint&&!input.checkpointError)errors.push({code:'COPAY_CHECKPOINT_REQUIRED',detail:'Se requiere expediente financiero de MED-T05.'});
   if(input.prepareFixtures===true)errors.push({code:'COPAY_CLINICAL_NO_NEW_BOOKINGS',detail:'Desactivar permitir crear citas nuevas en fase clínica.'});
   if(input.teleBasicAvailable!==true)errors.push({code:'COPAY_TELE_SIM_AUTH_REQUIRED',detail:'Necesita acceso Basic a Telemedicine Simulator.'});
  }else if(input.checkpointId)errors.push({code:'COPAY_NO_OLD_CHECKPOINT',detail:'No rellenar expediente en fase financiera.'});
  return {ready:errors.length===0,errors,mode:isClinical?'COPAY_CLINICAL':'COPAY_FINANCIAL'};
 }
 if(input.phase==='insurance_denied'){
  if(cases.length!==1||cases[0]!=='MED-T06')
   errors.push({code:'INSURANCE_DENIED_SINGLE_CASE_REQUIRED',
    detail:'Fase 6: selecciona exclusivamente MED-T06 (seguro rechazado).'});
  if(input.prepareFixtures!==true)
   errors.push({code:'INSURANCE_SYNTHETIC_OPT_IN_REQUIRED',
    detail:'Activa crear cita FICTICIA nueva; no se realizará reserva sin autorización explícita.'});
  if(Object.values(appointments).some(Boolean)||input.checkpointId||input.previousRunId)
   errors.push({code:'INSURANCE_NO_EXISTING_APPOINTMENT',
    detail:'Deja en blanco IDs de cita, expediente y ejecución anteriores.'});
  if(!common&&!hasPassword('patient'))
   errors.push({code:'INSURANCE_PATIENT_PASSWORD_REQUIRED',detail:'Contraseña paciente V4 necesaria.'});
  if(!common&&!hasPassword('doctor'))
   errors.push({code:'INSURANCE_DOCTOR_PASSWORD_REQUIRED',detail:'Contraseña médico V4 necesaria para elegibilidad y preautorización.'});
  if(input.teleBasicAvailable!==true)
   errors.push({code:'INSURANCE_TELE_BASIC_REQUIRED',detail:'Telemedicine Simulator Basic es necesario para captura de gate.'});
  return {ready:errors.length===0,errors,mode:'INSURANCE_DENIED'};
 }
 if(input.phase==='negative'){
  if(cases.length!==1||!['MED-T02','MED-T03'].includes(cases[0]))
   errors.push({code:'NEGATIVE_SINGLE_CASE_REQUIRED',
    detail:'Selecciona exclusivamente MED-T02 o MED-T03. Una cita nueva por ejecución.'});
  if(input.prepareFixtures!==true)
   errors.push({code:'NEGATIVE_FIXTURE_OPT_IN_REQUIRED',
    detail:'Activa Permitir crear citas FICTICIAS; sin consentimiento explícito no se enviará POST /bookings.'});
  if(cases.some(id=>appointments[id]))
   errors.push({code:'NEGATIVE_NO_PREEXISTING_APPOINTMENTS',
    detail:'No rellenes ningún ID de cita. La prueba exige una nueva cita REQUESTED y evita reutilizar pagos.'});
  if(!common&&!hasPassword('patient'))
   errors.push({code:'NEGATIVE_PATIENT_PASSWORD_REQUIRED',detail:'Indica contraseña ficticia de paciente o común V4.'});
  if(!common&&!hasPassword('doctor'))
   errors.push({code:'NEGATIVE_DOCTOR_PASSWORD_REQUIRED',detail:'Indica contraseña ficticia de médico o común V4.'});
  if(input.teleBasicAvailable!==true)
   errors.push({code:'NEGATIVE_TELE_BASIC_REQUIRED',
    detail:'Se requiere acceso Basic al Telemedicine Simulator para certificar visualmente el panel sin ingreso.'});
  return {ready:errors.length===0,errors,mode:'NEGATIVE_PAYMENT'};
 }
 const mandatory=cases.includes('MED-T01');
 if(!mandatory)return {ready:true,errors:[],mode:'ISOLATED_TESTS'};
 const phase=input.phase||'full';
 if(!['full','financial','clinical','visual'].includes(phase))
  errors.push({code:'BAD_UAT_PHASE',detail:'Fase MED-T01 desconocida.'});
 if(phase!=='full'&&(cases.length!==1||cases[0]!=='MED-T01'))
  errors.push({code:'SINGLE_CASE_PHASE_REQUIRED',detail:'Las fases requieren seleccionar únicamente MED-T01.'});
 if(phase!=='clinical'&&phase!=='visual' && input.prepareFixtures!==true)
  errors.push({code:'MED_T01_SYNTHETIC_BOOKING_DISABLED',
   detail:'Para reserva/pago debes activar la creación de datos ficticios.'});
 if(!common&&!hasPassword('patient'))
  errors.push({code:'MED_T01_PATIENT_CREDENTIAL_MISSING',detail:'Falta la contraseña V4 del paciente o contraseña común.'});
 if(!common&&!hasPassword('doctor'))
  errors.push({code:'MED_T01_DOCTOR_CREDENTIAL_MISSING',detail:'Falta la contraseña V4 del médico o contraseña común.'});
 if(phase!=='financial'&&phase!=='visual'&&!common&&!hasPassword('admin'))
  errors.push({code:'MED_T01_ADMIN_AUDIT_CREDENTIAL_MISSING',detail:'Falta la contraseña de administrador V4 para comprobar el cierre en auditoría.'});
 if(appointments['MED-T01'])
  errors.push({code:'MED_T01_EXISTING_APPOINTMENT_NOT_E2E',
   detail:'Una cita introducida manualmente no acredita reserva y pago en esta certificación.'});
 if((phase==='clinical'||phase==='visual') && !input.checkpoint)
  errors.push({code:'MED_T01_FINANCIAL_CHECKPOINT_REQUIRED',
   detail:'Selecciona un expediente financiero verificado previamente, sin crear otra cita ni repetir el pago.'});
 if(phase==='visual' && !input.previousRun)
  errors.push({code:'MED_T01_PREVIOUS_CLINICAL_RUN_REQUIRED',
   detail:'Revisión visual necesita el ID de la ejecución clínica certificada para conservar los otros diez pasos.'});
 if(phase==='full' && !input.imminentSlotsReady)
  errors.push({code:'MED_T01_FULL_WINDOW_NOT_VERIFIED',
   detail:'La ejecución de una sola fase necesita franja disponible dentro de la ventana LiveKit; utiliza la fase financiera y reanuda la clínica.'});
 return {ready:errors.length===0,errors,mode:'MED_T01_'+phase.toUpperCase()};
}
module.exports={validateRunPreflight};
