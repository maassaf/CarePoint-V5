'use strict';
const {chromium}=require('playwright');
const path=require('node:path');
const {safeEvidenceName}=require('./professional-acceptance-contract.cjs');
const blocked=detail=>({status:'BLOCKED',detail});
const failed=detail=>({status:'FAIL',detail});
const pass=(detail,evidence)=>({status:'PASS',detail,evidence});
const trimText=t=>String(t??'').trim();
function sourceServiceMatch({visualService,visualPrice,expectedName,priceMinor,currency}){
 if(!expectedName||!currency||!Number.isSafeInteger(priceMinor)||priceMinor<0)return false;
 const formatted=(priceMinor/100).toFixed(2)+' '+currency;
 return visualService.includes(expectedName)&&visualPrice.includes(formatted);
}
function verifiedSpecialtyNames(discoveryRow,candidate){
 if(!candidate || !discoveryRow || discoveryRow.id!==candidate.serviceId ||
    discoveryRow.name!==candidate.serviceName || discoveryRow.currency!==candidate.currency ||
    discoveryRow.provider?.class!=='DOCTOR')return [];
 const modality=(discoveryRow.modalities||[]).find(item=>
  item.modality===candidate.modality&&item.active===true&&item.priceMinor===candidate.priceMinor);
 if(!modality)return [];
 const names=new Set();
 for(const edge of discoveryRow.provider?.doctorProfile?.specialties||[]){
  const s=edge?.specialty;
  if(!s || s.active!==true)continue;
  const name=String(s.labels?.en||s.code||'').trim();
  if(name)names.add(name);
 }
 return [...names];
}
async function discoverySpecialties(candidate,{providerClass='DOCTOR'}={}){
 const cp=process.env.CAREPOINT_API_URL||'';
 if(!cp.startsWith('http://carepoint-v4-test-api-1:4200/api/v1'))
  return {error:'CarePoint V4 test API base no verificada.'};
 if(!candidate?.serviceId)return {error:'Falta serviceId para contrastar la especialidad.'};
 const uri=new URL(cp+'/services/discovery');
 uri.searchParams.set('service',candidate.serviceId);
 uri.searchParams.set('providerClass',providerClass);
 uri.searchParams.set('limit','20');
 try{
  const result=await fetch(uri,{signal:AbortSignal.timeout(12000)});
  if(!result.ok)return {error:'Discovery V4 HTTP '+result.status};
  const data=await result.json();
  const rows=Array.isArray(data.items)?data.items:[];
  const verified=rows.filter(row=>row.id===candidate.serviceId);
  if(verified.length!==1)return {error:'Servicio de consulta no encontrado inequívocamente en discovery V4.'};
  if(providerClass==='OTHER_PROVIDER'){
   const row=verified[0],category=row.provider?.otherProviderProfile?.category;
   const matching=(row.modalities||[]).some(m=>m.active===true&&m.modality===candidate.modality&&m.priceMinor===candidate.priceMinor);
   if(row.provider?.class!=='OTHER_PROVIDER'||row.provider?.status!=='ACTIVE'||row.currency!==candidate.currency||!matching||!category?.labels?.en)
    return {error:'Servicio de proveedor de laboratorio no coincide con categoría, moneda y modalidad en Discovery V4.'};
   return {names:[],category:category.labels.en};
  }
  const names=verifiedSpecialtyNames(verified[0],candidate);
  return names.length?{names}:{error:'Discovery no aporta especialidad activa o tarifa/modalidad que coincida con el catálogo del médico.'};
 }catch(e){return {error:'Consulta de especialidad V4 no disponible: '+String(e.name||'NETWORK')};}
}
function verifyProfessionalIdentity(doctorRow,patientRow,appointmentId,expectedStatus='CONFIRMED'){
 return Boolean(doctorRow&&patientRow&&doctorRow.id===appointmentId&&patientRow.id===appointmentId&&
  doctorRow.patientId===patientRow.patientId&&doctorRow.providerId===patientRow.providerId&&
  doctorRow.status===expectedStatus&&patientRow.status===expectedStatus);
}
async function capturedVisualBlock(page,ctx,step,error,prefix){
 const result=blocked(prefix+': '+trimText(error?.message||error).slice(0,250));
 if(!page)return result;
 try{
  // Screenshots must be taken while Chromium's page/context are still open.
  const name=step+'-DIAG.png';
  await page.screenshot({path:path.join(ctx.evidenceDir,name),
   animations:'disabled',timeout:8000});
  result.evidence=name;
  result.detail+='; captura diagnóstica autenticada conservada.';
 }catch(e){
  result.detail+='; captura no disponible: '+String(e.name||'UNKNOWN').slice(0,35);
 }
 return result;
}
async function firstVisible(locator,max=15){
 const count=Math.min(await locator.count(),max);
 for(let i=0;i<count;i++){
  const item=locator.nth(i);
  if(await item.isVisible().catch(()=>false))return item;
 }
 return null;
}
async function scrollCanvas(page,direction,steps=1){
 const vp=page.viewportSize();
 if(vp) await page.mouse.move(vp.width*0.72,vp.height*0.46);
 for(let i=0;i<steps;i++){
  await page.mouse.wheel(0,direction*650);
  await page.waitForTimeout(160);
 }
}
async function visitUI(page,role){
 const patient=role==='PATIENT';
 // Flutter's canvas navigation can be visible with zero accessible nodes.
 // Do not require "Open clinical workspace" in the current Doctor V4.
 const semantics=page.locator('flt-semantics-placeholder');
 if(await semantics.count()===1)
  await semantics.evaluate(el=>el.click()).catch(()=>{});
 const accessible=patient
  ?page.getByRole('textbox',{name:/^provider or service$/i})
  :page.getByRole('button',{name:/^agenda$/i});
 if(await firstVisible(accessible))return 'accessible';
 const destination=patient
  ?page.getByRole('button',{name:/^find care$/i})
  :page.getByRole('button',{name:/^agenda$/i});
 const direct=await firstVisible(destination);
 if(direct){
  try{await direct.click({timeout:4000});return 'nav-click'}catch{}
 }
 // Actual V4 source: patient has 5 bottom destinations (Find care=1),
 // doctor has 4 destinations (Agenda=0). Visual tap is a browser action.
 const viewport=page.viewportSize();
 if(!viewport||viewport.width<500||viewport.height<500)
  throw Error('NAV_BOTTOM_VIEWPORT_INVALID');
 await page.mouse.click(viewport.width*(patient?0.3:0.125),viewport.height-36);
 await page.waitForTimeout(800);
 return 'bottom-nav-visual-click';
}
function certifiedCardLabel(label,kind,id,checks){
 if(typeof label!=='string'||!['service','appointment'].includes(kind)||
   typeof id!=='string'||!/[0-9a-f]{8}-/.test(id))return false;
 const parts=label.split('|').map(p=>p.trim());
 if(parts[0]!=='CarePoint '+kind||parts[1]!==id)return false;
 return checks.every(c=>typeof c==='string'&&c.trim().length>0&&
   parts.some(p=>p.toLowerCase().includes(c.trim().toLowerCase())));
}
async function readSemanticCard(page,kind,id){
 if(!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/.test(id))throw Error('CARD_ID_INVALID');
 const locator=page.locator('flt-semantics[aria-label*="'+id+'"]');
 const count=Math.min(await locator.count(),12);
 for(let i=0;i<count;i++){
  const node=locator.nth(i);
  if(!await node.isVisible().catch(()=>false))continue;
  const label=await node.getAttribute('aria-label');
  if(label?.startsWith('CarePoint '+kind+' | '+id+' | '))return {node,label};
 }
 return null;
}
async function visualCare({ctx,candidate,loginPatientBrowser,caseId='MED-T01'}){
 if(!candidate?.serviceName||!Number.isSafeInteger(candidate.priceMinor)||!candidate.currency)
  return blocked('No hay servicio y precio coherentes previamente comprobados por API; captura no es suficiente.');
 const pw=ctx.passwords?.patient||ctx.passwords?.common;
 if(!pw||!ctx.accounts?.patient)return blocked('Hace falta contraseña de paciente V4 en el panel para acceder a Find care.');
 const isOther=caseId.startsWith('OTH-');
 const expected=await discoverySpecialties(candidate,{providerClass:isOther?'OTHER_PROVIDER':'DOCTOR'});
 if(expected.error)return blocked(expected.error);
 let authenticatedPage=null;
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:920},locale:'en-US'});
  try{
   const page=await context.newPage();
   const response=await page.goto('https://patientv4.167.86.92.207.nip.io/',{waitUntil:'domcontentloaded',timeout:18000});
   if(response?.status()!==200)return failed('Patient Web devolvió HTTP '+response?.status());
   const login=await loginPatientBrowser(page,ctx.accounts.patient,pw);
   if(!login.ok)return blocked('No se comprobó el login visual previo a Find care: '+login.detail);
   authenticatedPage=page;
   await visitUI(page,'PATIENT');
   const query=page.getByRole('textbox',{name:/^provider or service$/i});
   if(await query.count()!==1)return blocked('Find care abierto, pero no aparece un campo único Provider or service en semántica Flutter.');
   // The old runner silently continued when no filtered discovery response
   // arrived, then scrolled past unrelated, stale catalog results.
   await scrollCanvas(page,-1,12);
   await query.fill(candidate.serviceName);
   const requestMatch=r=>{
    try{
     const u=new URL(r.url());
     return u.pathname.endsWith('/services/discovery') &&
      u.searchParams.get('q')===candidate.serviceName;
    }catch{return false}
   };
   const getSearch=()=>page.waitForResponse(requestMatch,{timeout:9500}).catch(()=>null);
   let responseWait=getSearch();
   await query.press('Enter');
   let searchResponse=await responseWait;
   if(!searchResponse){
    // Flutter Web can ignore IME submit after Playwright.fill().
    const searchButtons=page.getByRole('button',{name:/^search$/i});
    const btn=await firstVisible(searchButtons);
    if(btn){
     responseWait=getSearch();
     await btn.click({timeout:5000});
     searchResponse=await responseWait;
    }
   }
   if(!searchResponse)throw Error('DISCOVERY_FILTER_NOT_APPLIED: no se recibió respuesta para q='+candidate.serviceName);
   if(!searchResponse.ok())return failed('Búsqueda Find care respondió HTTP '+searchResponse.status());
   const payload=await searchResponse.json();
   const returned=Array.isArray(payload.items)?payload.items:[];
   if(!returned.some(x=>x.id===candidate.serviceId))
    throw Error('DISCOVERY_FILTER_TARGET_ABSENT: API filtrada no devuelve el servicio certificado');
   // Only now inspect the filtered Flutter list, starting from the top.
   await scrollCanvas(page,-1,12);
   const filter=page.getByText(/^Search filters$/i).first();
   if(await filter.isVisible().catch(()=>false))await filter.click({timeout:3500}).catch(()=>{});
   let serviceCard=await readSemanticCard(page,'service',candidate.serviceId);
   for(let n=0;n<40&&!serviceCard;n++){
    await scrollCanvas(page,1);
    serviceCard=await readSemanticCard(page,'service',candidate.serviceId);
   }
   if(!serviceCard)throw Error('SERVICE_ID_NOT_EXPOSED_IN_FLUTTER_SEMANTICS: '+candidate.serviceId);
   const cost=(candidate.priceMinor/100).toFixed(2)+' '+candidate.currency;
   const modality=candidate.modality==='CLINIC'?'Clinic':
     candidate.modality==='TELEMEDICINE'?'Telemedicine':
     candidate.modality==='HOME_VISIT'?'Home visit':null;
   if(!modality)return blocked('Modalidad no certificable visualmente.');
   const fields=[candidate.serviceName,cost,modality,
     ...(isOther?[]:expected.names.map(name=>'Specialty: '+name))];
   if(!certifiedCardLabel(serviceCard.label,'service',candidate.serviceId,fields))
    return failed('Tarjeta visual del serviceId correcto tiene nombre, especialidad, modalidad o tarifa inconsistentes con V4.');
   // The exact accessibility node is rendered and visible; no unrelated
   // Cardiology service with a matching price can satisfy the certification.

   const file=safeEvidenceName(caseId,caseId+'-02');
   await page.screenshot({path:path.join(ctx.evidenceDir,file),animations:'disabled',timeout:10000});
   const verifiedType=isOther?'categoría del proveedor '+expected.category:
     'especialidad médica '+expected.names.join(', ');
   return pass('Find care verificado visualmente: servicio '+candidate.serviceName+
    ', tarifa '+cost+', modalidad '+candidate.modality+'. '+verifiedType+
    ' comprobada en Discovery. El serviceId y la tarifa coinciden con el catálogo.',file);
  }catch(e){
   return await capturedVisualBlock(authenticatedPage,ctx,caseId+'-02',e,'Find care no verificado visualmente');
  }finally{await context.close();}
 }catch(e){return blocked('Find care no verificado visualmente: '+trimText(e.message||e).slice(0,220));}
 finally{await browser.close();}
}
async function visualDoctorAgenda({ctx,doctorRow,patientRow,appointmentId,loginDoctorBrowser,caseId='MED-T01',expectedStatus='CONFIRMED'}){
 const doctorStepId=caseId+'-'+(['MED-T04','MED-T05','MED-T06'].includes(caseId)?'12':'09');
 if(!ctx.createdAppointments?.[caseId]?.createdForUAT||ctx.createdAppointments[caseId].id!==appointmentId)
  return blocked('Agenda visual solo para cita ficticia creada en este run; no inspeccionar citas de terceros.');
 if(!verifyProfessionalIdentity(doctorRow,patientRow,appointmentId,expectedStatus))
  return failed('La misma cita CONFIRMED no coincide entre agenda del médico y paciente.');
 const pw=ctx.passwords?.doctor||ctx.passwords?.common;
 if(!pw||!ctx.accounts?.doctor)return blocked('Faltan credenciales médico V4 para captura real de Doctor Web.');
 let authenticatedPage=null;
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:920},locale:'en-US'});
  try{
   const page=await context.newPage();
   const response=await page.goto('https://doctorv4.167.86.92.207.nip.io/',{waitUntil:'domcontentloaded',timeout:18000});
   if(response?.status()!==200)return failed('Doctor Web devolvió HTTP '+response?.status());
   const login=await loginDoctorBrowser(page,ctx.accounts.doctor,pw);
   if(!login.ok)return blocked('Doctor Web no autenticado visualmente: '+login.detail);
   authenticatedPage=page;
   await visitUI(page,'DOCTOR');
   // Agenda is the first doctor destination. The prior browser diagnostic
   // showed the correct tab but a far-down scroll position: reset it.
   await scrollCanvas(page,-1,18);
   const service=trimText(doctorRow.service?.name||ctx.candidates?.[caseId]?.serviceName);
   const patientName=[doctorRow.patient?.firstName,doctorRow.patient?.lastName].filter(Boolean).join(' ').trim();
   if(!service||!patientName)return blocked('API médica no devolvió datos suficientes para contrastar paciente y servicio en pantalla.');
   // Scroll real Flutter ListView while looking for the same patient. A
   // random Cardiology card is NOT sufficient to certify this appointment.
   let appointmentCard=await readSemanticCard(page,'appointment',appointmentId);
   for(let n=0;n<90&&!appointmentCard;n++){
    // Small scroll increments avoid skipping a target card in Flutter's
    // virtualized ListView (48 large-wheel steps previously overscrolled).
    const viewport=page.viewportSize();
    if(viewport)await page.mouse.move(viewport.width*0.71,viewport.height*0.49);
    await page.mouse.wheel(0,160);
    await page.waitForTimeout(150);
    appointmentCard=await readSemanticCard(page,'appointment',appointmentId);
   }
   if(!appointmentCard)throw Error('APPOINTMENT_ID_NOT_EXPOSED_IN_FLUTTER_SEMANTICS: '+appointmentId);
   if(!certifiedCardLabel(appointmentCard.label,'appointment',appointmentId,
    [patientName,service,expectedStatus]))
    return failed('La tarjeta visual del appointmentId correcto no coincide en paciente, servicio o estado.');

   const file=safeEvidenceName(caseId,doctorStepId);
   await page.screenshot({path:path.join(ctx.evidenceDir,file),animations:'disabled',timeout:10000});
   return pass('Doctor Web: sesión médica real, agenda visible y paciente, servicio y '+expectedStatus+' coinciden con la cita autenticada en las dos APIs.',file);
  }catch(e){
   return await capturedVisualBlock(authenticatedPage,ctx,doctorStepId,e,'Agenda médica no verificada visualmente');
  }finally{await context.close();}
 }catch(e){return blocked('Agenda médica no verificada visualmente: '+trimText(e.message||e).slice(0,220));}
 finally{await browser.close();}
}
module.exports={sourceServiceMatch,verifiedSpecialtyNames,discoverySpecialties,verifyProfessionalIdentity,certifiedCardLabel,readSemanticCard,visitUI,firstVisible,capturedVisualBlock,visualCare,visualDoctorAgenda};
