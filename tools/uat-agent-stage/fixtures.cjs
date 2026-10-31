'use strict';
// CarePoint V4 TEST-ONLY: creation of synthetic appointments is opt-in.
// Never connects to CarePoint V3 or bypasses the CarePoint API financial gate.
const {eligibleSlots,imminentTelehealthSlots,copayClinicalReadySlots}=require('./slot-selector.cjs');
const cp=process.env.CAREPOINT_API_URL||'';
if(!cp.startsWith('http://carepoint-v4-test-api-1:4200/api/v1'))throw Error('Fixture generator only supports CarePoint V4 test.');
const flatten=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
const record=(status,detail)=>({status,detail:typeof detail==='string'?detail:JSON.stringify(detail)});
const blocked=detail=>record('BLOCKED',detail),passed=detail=>record('PASS',detail);
function getModality(c){if(c.id.startsWith('MED-T')||c.id.startsWith('OTH-T'))return'TELEMEDICINE';if(c.id.endsWith('-C01'))return'CLINIC';if(c.id.endsWith('-H01'))return'HOME_VISIT';if(c.id==='OTH-I01')return'CLINIC';return null}
function stageFromAction(step){const a=String(step.action||'').toLowerCase();if(a.includes('localizar al profesional'))return'service';if(a.includes('elegir intervalo'))return'availability';if(a.includes('enviar solicitud inicial'))return'booking';if(a.includes('localizar la nueva factura'))return'invoice';if(a.includes('generar intento por importe')||a.includes('provocar rechazo')||a.includes('provocar resultado pendiente'))return'payment';if(a.includes('actualizar estado de cita'))return'status';return null}
async function runSyntheticBookingStep({ctx,c,step,apiLogin,http}){
 const stage=stageFromAction(step);if(!stage)return null;
 if(!c.id.startsWith('MED-')&&!c.id.startsWith('OTH-'))return null;
 const preexisting=ctx.seededAppointments?.[c.id];
 if(preexisting&&stage==='booking')return blocked('CITA EXISTENTE '+preexisting+': modo revisión. No se ha repetido POST /bookings; no es posible certificar el estado inicial de una reserva anterior.');
 if(preexisting&&stage==='payment')return blocked('CITA EXISTENTE '+preexisting+': no se ha enviado otro pago para evitar duplicaciones. Se comprueban por separado factura y recibos ya registrados.');
 // Read-only catalog and availability checks run in BOTH modes. Creating a
 // booking or a payment requires an explicit, per-run opt-in.
 if(!ctx.prepareFixtures&&stage==='booking')return blocked('NO EJECUTADO: la creación de citas ficticias está desactivada. Marca «Permitir que el agente cree citas FICTICIAS» y ejecuta de nuevo MED-T01. No se ha enviado POST /bookings.');
 if(!ctx.prepareFixtures&&stage==='payment')return blocked('NO EJECUTADO: pago simulado ligado a cita desactivado porque el modo de creación de citas está apagado. No se ha enviado POST /payment-intents.');
 if(!ctx.prepareFixtures&&['invoice','status'].includes(stage)&&!ctx.appointments?.[c.id])return blocked('No hay appointmentId de este caso. El modo diagnóstico no genera citas; activa el modo de citas ficticias o facilita el ID de una cita de prueba existente.');
 const modality=getModality(c);
 if(!modality)return blocked('No hay modalidad determinista segura para el escenario '+c.id);
 if(modality==='HOME_VISIT'&&stage!=='service')return blocked('Domicilio exige dirección sintética dentro de la cobertura geográfica del servicio; solo se permite la inspección de catálogo, sin crear reserva.');
 const role=c.id.startsWith('MED-')?'doctor':'provider';
 const providerToken=await apiLogin(role,ctx);
 if(!providerToken)return blocked('Proporcionar en el panel las contraseñas V4 para '+role+'; no se puede preparar el escenario.');
 const headers={authorization:'Bearer '+providerToken,'content-type':'application/json'};
 const sv=await http(cp+'/provider/services',{headers},true);
 if(sv.status!==200)return blocked('Consulta de servicios del '+role+' no autorizada: HTTP '+sv.status);
 const services=flatten(sv.body);
 const svc=services.find(x=>x.active===true&&Array.isArray(x.modalities)&&x.modalities.some(m=>m.modality===modality&&m.active===true));
 if(!svc)return blocked('El profesional '+role+' seleccionado no publica ningún servicio activo con modalidad '+modality+'. No se sustituye por otro sin autorización.');
 const item=svc.modalities.find(m=>m.modality===modality&&m.active);
 const details={serviceId:svc.id,serviceName:svc.name,priceMinor:item.priceMinor,currency:svc.currency,modality};
 ctx.candidates??={};ctx.candidates[c.id]=details;
 if(stage==='service')return blocked('CATÁLOGO COMPROBADO por API: el proveedor '+role+' publica '+JSON.stringify(details)+'. Pendiente demostrar con captura que especialidad, precio y moneda aparecen en la pantalla de búsqueda del paciente; no afirmar PASS de UI.');
 if(stage==='availability'||stage==='booking'){
  const patientToken=await apiLogin('patient',ctx);
  if(!patientToken)return blocked('Se necesita autenticación del paciente para excluir citas solapadas antes de seleccionar un horario.');
  const patientHeaders={authorization:'Bearer '+patientToken,'content-type':'application/json'};
  const people=await http(cp+'/bookings/me',{headers:patientHeaders},true);
  if(people.status!==200)return blocked('No se ha podido comprobar la agenda del paciente (HTTP '+people.status+'); no reservar a ciegas.');
  const doctor=await http(cp+'/provider/appointments',{headers},true);
  if(doctor.status!==200)return blocked('No se ha podido comprobar la agenda del profesional (HTTP '+doctor.status+'); no reservar a ciegas.');
  const patientAppointments=flatten(people.body),professionalAppointments=flatten(doctor.body);
  const query=new URLSearchParams({serviceId:svc.id,modality});
  const fetchAvailability=async()=>{
   const response=await http(cp+'/availability?'+query.toString(),{},true);
   if(response.status!==200)return {error:'Inventario de disponibilidad HTTP '+response.status};
   const slots=flatten(response.body);
   const reserved=Object.entries(ctx.slotReservations||{}).filter(([caseId])=>caseId!==c.id).map(([,slotId])=>slotId);
   const liveScenario=c.id==='MED-T01'&&ctx.phase!=='financial';
   const valid=eligibleSlots(slots,patientAppointments,professionalAppointments,reserved,ctx.rejectedSlotIds||[],
    liveScenario?{minLeadMs:3*60000}:{});
   const copayScenario=(c.id==='MED-T05'&&ctx.phase==='copay_financial')||
       (c.id==='MED-T04'&&ctx.phase==='full_insurance_financial')||
       (['MED-C01','OTH-C01'].includes(c.id)&&ctx.phase==='clinic_financial');
   const candidates=liveScenario?imminentTelehealthSlots(valid):
     copayScenario?copayClinicalReadySlots(valid):valid;
   return {slots,candidates,liveScenario,validSlots:valid};
  };
  let {slots=[],candidates=[],error,validSlots=[]}=await fetchAvailability();
  if(error)return blocked(error);
  if(!candidates.length){
   if((c.id==='MED-T05'&&ctx.phase==='copay_financial')||
      (c.id==='MED-T04'&&ctx.phase==='full_insurance_financial')||
      (['MED-C01','OTH-C01'].includes(c.id)&&ctx.phase==='clinic_financial'))
    return blocked('No hay franjas seguras entre 90 minutos y 36 horas para este escenario. Se detiene ANTES de reservar o cobrar para preservar tiempo suficiente entre fases 8 y 9. Publica disponibilidad futura y vuelve a intentarlo.');
   if(c.id==='MED-T01'&&validSlots.length){
    const next=validSlots[0];
    return blocked('MED-T01 necesita cita inmediata para comprobar LiveKit: próxima franja segura '+next.startsAt+
     ', pero aún no está dentro de la ventana de reserva recomendada (entre 4 y 12 minutos antes del inicio). No se ha creado cita ni intentado pago. Reejecutar MED-T01 dentro de esa ventana, con contraseñas y creación ficticia activada.');
   }
   return blocked('No hay franjas compatibles: '+slots.length+' anunciadas, pero alguna coincide con citas REQUESTED/CONFIRMED del paciente o del profesional, o ha alcanzado su capacidad. No se modifica ninguna cita.');
  }
  ctx.slotReservations??={};
  const cached=ctx.slotReservations[c.id];
  if(cached){const found=candidates.find(x=>x.id===cached);if(found)candidates=[found,...candidates.filter(x=>x.id!==cached)];}
  const slot=candidates[0];
  if(stage==='availability'){
   ctx.slotReservations[c.id]=slot.id;
   return passed('Horario compatible con las agendas de paciente y profesional: slot='+slot.id+', fecha='+slot.startsAt+', fechaFin='+slot.endsAt+', capacidad='+slot.capacity+', reservados='+slot.bookedCount+'; otros horarios filtrados='+String(slots.length-candidates.length));
  }
  const attempts=[],maxAttempts=Math.min(candidates.length,8);
  for(let attempt=0;attempt<maxAttempts;attempt++){
   const candidate=candidates[attempt];
   const key='uat-agent-'+ctx.id.slice(0,8)+'-'+c.id.toLowerCase()+'-'+candidate.id.slice(0,8);
   const payload={slotId:candidate.id,idempotencyKey:key};
   const booked=await http(cp+'/bookings',{method:'POST',headers:patientHeaders,body:JSON.stringify(payload)},true);
   if(booked.status===200||booked.status===201){
    if(!booked.body?.id)return record('FAIL','Respuesta de reserva V4 sin ID en el intento '+(attempt+1));
    ctx.slotReservations[c.id]=candidate.id;
    ctx.bookingInitialStatus??={};ctx.bookingInitialStatus[c.id]=booked.body.status;
    ctx.appointments[c.id]=booked.body.id;
    ctx.createdAppointments??={};
    ctx.createdAppointments[c.id]={id:booked.body.id,serviceId:svc.id,slotId:candidate.id,modality,startsAt:candidate.startsAt,endsAt:candidate.endsAt,createdForUAT:true};
    return booked.body.status==='REQUESTED'?
     passed('Cita sintética '+booked.body.id+' creada mediante API V4 en estado REQUESTED; slot='+candidate.id+', fecha='+candidate.startsAt+', intentos='+String(attempt+1)+(attempts.length?'; descartados='+attempts.join(','):'')+'. No se ha confirmado antes de finanzas.'):
     record('FAIL','Reserva '+booked.body.id+' con estado '+String(booked.body.status)+' cuando debería iniciar REQUESTED.');
   }
   const detail=String(booked.body?.message||booked.body?.error||'');
   // Reintentar únicamente cuando la API identifica el conflicto de solapamiento,
   // nunca al recibir un 409 por otra causa o un fallo financiero/autorización.
   if(booked.status===409&&detail.includes('The selected time conflicts with another active appointment.')){
    attempts.push(candidate.id);
    ctx.rejectedSlotIds??=[];ctx.rejectedSlotIds.push(candidate.id);
    // La franja pudo cambiar mientras se realizaba la reserva. Las siguientes
    // candidatas de esta ejecución ya pasaron comprobación de ambos calendarios.
    continue;
   }
   return record('FAIL','Error al reservar en V4: HTTP '+booked.status+' '+detail+'; slot='+candidate.id+'; intento='+String(attempt+1));
  }
  return blocked('Se descartaron '+attempts.length+' franjas por conflictos detectados en V4. No existe otra opción segura entre las '+maxAttempts+' candidatas evaluadas; reintentar en otra fecha o revisar los calendarios.');
 }
 const appointmentId=ctx.appointments[c.id];
 if(!appointmentId)return blocked('La creación de cita en este escenario no se realizó; no puede continuarse con finanzas.');
 const patientToken=await apiLogin('patient',ctx);
 if(!patientToken)return blocked('Cuenta paciente V4 no autenticada.');
 const ph={authorization:'Bearer '+patientToken,'content-type':'application/json'};
 if(stage==='invoice'||stage==='payment'){
  const billing=await http(cp+'/billing/me',{headers:ph},true);
  if(billing.status!==200)return blocked('No se pudo consultar facturación paciente V4 HTTP '+billing.status);
  const invoice=flatten(billing.body?.invoices).find(x=>x.appointmentId===appointmentId);
  if(!invoice)return blocked('No se encontró factura vinculada a la cita '+appointmentId+' en billing/me; revisar trigger y límite de facturas.');
  ctx.invoices??={};ctx.invoices[c.id]=invoice.id;
  if(stage==='invoice'){
    if(invoice.balanceDueMinor<=0)return blocked('La factura ya no tiene saldo para el escenario; no crear cobro ficticio.');
    if(modality==='TELEMEDICINE'){
      const gate=await http(cp+'/telehealth/appointments/'+encodeURIComponent(appointmentId),{headers:ph},true);
      if(gate.status!==200)return blocked('Factura encontrada pero falta verificar el control pre-pago de teleconsulta, HTTP '+gate.status);
      ctx.financialBeforePayment??={};ctx.financialBeforePayment[c.id]={cleared:gate.body?.financialClearance?.cleared,canJoin:gate.body?.canJoin,reason:gate.body?.financialClearance?.reason};
      if(gate.body?.financialClearance?.cleared!==false||gate.body?.canJoin!==false)
        return record('FAIL','FALLO DEL CONTROL PRE-PAGO: cita '+appointmentId+' con saldo '+invoice.balanceDueMinor+' pero canJoin='+gate.body?.canJoin+' y cleared='+gate.body?.financialClearance?.cleared);
      return passed('Factura '+invoice.id+' pendiente '+invoice.balanceDueMinor+' '+invoice.currency+'; teleconsulta ANTES del pago denegada: cleared=false, canJoin=false, reason='+String(gate.body?.financialClearance?.reason));
    }
    return passed('Factura '+invoice.id+' vinculada a cita '+appointmentId+'; pendiente '+invoice.balanceDueMinor+' '+invoice.currency);
  }
  if(!['MED-T01','MED-T02','MED-T03','MED-C01','OTH-C01'].includes(c.id))return blocked('Autorización de seguro/copago no automatizada; no simular un pago que salte las reglas de cobertura.');
  if(invoice.balanceDueMinor<=0)return blocked('Factura sin saldo, no repetir cargo.');
  const token=c.id==='MED-T02'?'SIM_DECLINED':c.id==='MED-T03'?'SIM_PENDING':undefined;
  const expected=token==='SIM_DECLINED'?'FAILED':token==='SIM_PENDING'?'PROCESSING':'SUCCEEDED';
  const input={idempotencyKey:'uat-pay-'+ctx.id.slice(0,8)+'-'+c.id.toLowerCase(),amountMinor:invoice.balanceDueMinor,...(token?{paymentMethodToken:token}:{})};
  const intent=await http(cp+'/billing/invoices/'+invoice.id+'/payment-intents',{method:'POST',headers:ph,body:JSON.stringify(input)},true);
  if(intent.status!==200&&intent.status!==201)return record('FAIL','No se pudo crear PaymentIntent en API V4: HTTP '+intent.status+' '+String(intent.body?.message||''));
  ctx.paymentIntents??={};
  ctx.paymentIntents[c.id]={id:intent.body?.id||null,invoiceId:invoice.id,status:intent.body?.status||null,expected,amountMinor:invoice.balanceDueMinor};
  if(intent.body?.status!==expected)return record('FAIL','PaymentIntent en '+String(intent.body?.status)+' pero se esperaba '+expected);
  if(expected!=='SUCCEEDED')return passed('Intent '+intent.body.id+' '+expected+'; factura '+invoice.id+'; simulación financiera controlada sin cobro exitoso.');
  const updated=await http(cp+'/billing/me',{headers:ph},true);
  if(updated.status!==200)return blocked('El gateway aprobó pago '+intent.body.id+', pero no se pudo verificar el recibo en billing/me.');
  const latestInvoice=flatten(updated.body?.invoices).find(x=>x.id===invoice.id);
  const receipt=flatten(updated.body?.receipts).find(x=>x.paymentIntentId===intent.body.id&&x.invoiceId===invoice.id);
  if(!receipt||receipt.amountMinor!==intent.body.amountMinor||receipt.currency!==invoice.currency||!latestInvoice||Number(latestInvoice.balanceDueMinor)!==0)
   return record('FAIL','El gateway emitió SUCCEEDED, pero no está conciliado recibo por importe/moneda o saldo cero: factura='+invoice.id+', intent='+intent.body.id);
  ctx.paymentReceipts??={};ctx.paymentReceipts[c.id]={id:receipt.id,invoiceId:invoice.id,amountMinor:receipt.amountMinor,currency:receipt.currency};
  return passed('Pago SUCCEEDED '+intent.body.id+'; recibo persistido '+receipt.id+' por '+receipt.amountMinor+' '+receipt.currency+'; factura '+invoice.id+' balanceDueMinor=0.');
 }
 if(stage==='status'){
  const list=await http(cp+'/bookings/me',{headers:ph},true);
  if(list.status!==200)return blocked('No se pudo consultar estado de cita HTTP '+list.status);
  const row=flatten(list.body).find(x=>x.id===appointmentId);
  if(!row)return record('FAIL','La cita '+appointmentId+' no aparece en listado autenticado del paciente');
  const expected=['MED-T01','MED-C01','OTH-C01'].includes(c.id)?'CONFIRMED':'REQUESTED';
  if(!['MED-T01','MED-T02','MED-T03','MED-C01','OTH-C01'].includes(c.id))return blocked('La autorización de seguro/copago todavía no ha sido simulada en CarePoint.');
  if(row.status!==expected)return record('FAIL','Cita '+appointmentId+'='+row.status+' distinta de '+expected+'. Revisar confirmación financiera.');
  const initial=ctx.bookingInitialStatus?.[c.id];
  if(initial&&initial!=='REQUESTED')return record('FAIL','Estado final '+row.status+' tras finanzas, pero la reserva inició '+initial+' y NO hubo transición REQUESTED → CONFIRMED; el flujo esperado sigue incumplido.');
  if(!initial)return blocked('Cita existente '+appointmentId+' en estado '+row.status+'. Sin evidencia del estado anterior al pago no puede certificarse una transición REQUESTED → CONFIRMED.');
  if(initial==='REQUESTED'&&expected==='CONFIRMED')return passed('Transición de cita '+appointmentId+': REQUESTED → CONFIRMED validada en la misma ejecución después del pago.');
  return passed('Estado persistido '+row.status+' para la cita '+appointmentId+'; estado inicial='+String(initial||'no registrado')+'.');
 }
 return null;
}
module.exports={runSyntheticBookingStep};
