import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {assertClinicalCI} from './v4-clinical-policy.mjs';
const e=process.env;const mode=process.argv[2];const output='ci-results/clinical';const cases=[];let db;
const expected={exercise:['EXACT_SHA_READY','FRESH_SYNTHETIC_FIXTURES','PATIENT_AUTH','DOCTOR_MFA','ANONYMOUS_DENIED','PATIENT_START_DENIED','OTHER_DOCTOR_DENIED','UNPAID_START_DENIED','WRITE_BEFORE_START_DENIED','ZERO_CHARGE_START','ZERO_CHARGE_IDEMPOTENT','ZERO_CHARGE_WRITE','POSTGRES_CONCURRENT_START','SINGLE_START_AUDIT','MOCK_PAYMENT_SETTLED','PAYMENT_IDEMPOTENT','PAID_START_AND_WRITE','CONCURRENT_REFUND_IDEMPOTENT','REFUND_BLOCKS_START','REFUND_BLOCKS_WRITE','REFUND_BLOCKS_FINALIZE','NO_POST_REFUND_RECORD'],recover:['RESTART_EXACT_SHA_READY','RESTART_PATIENT_AUTH','RESTART_BILLING_PERSISTED','RESTART_CLINICAL_AUDIT_PERSISTED'],restore:['RESTORE_ALL_TABLE_HASHES']};
async function check(name,fn){try{await fn();cases.push({case:name,status:'PASS'});console.log('PASS',name);}catch(err){cases.push({case:name,status:'FAIL',code:err.code||err.name});writeFileSync('/tmp/v4-clinical-failure.private.log',String(err.stack),{mode:0o600});console.error('FAIL',name,err.code||err.name);throw Error('Clinical case failed');}}
async function req(path,{method='GET',token,body}={}){const r=await fetch(e.CAREPOINT_API_URL+path,{method,redirect:'error',headers:{...(token?{authorization:'Bearer '+token}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});return{status:r.status,body:await r.json().catch(()=>({}))};}
async function health(){const r=await req('/health/ready');assert.equal(r.status,200);assert.equal(r.body.release?.sha,e.CAREPOINT_EXPECTED_SOURCE_SHA);assert.equal(r.body.dependencies?.postgres,true);assert.equal(r.body.dependencies?.redis,true);}
const password='CI-Clinical-Only#2026-Disposable';const patientEmail='clinical-ci-patient@carepoint.test';
async function patientLogin(){const r=await req('/iam/login',{method:'POST',body:{email:patientEmail,password}});assert.equal(r.status,201);assert.ok(r.body.accessToken);return r.body.accessToken;}
async function doctorLogin(email){const {totpCode}=await import('@carepoint/identity');let r=await req('/iam/login',{method:'POST',body:{email,password}});assert.equal(r.status,201);assert.equal(r.body.requiresMfa,true);assert.ok(r.body.challengeId&&!r.body.accessToken);const challengeId=r.body.challengeId;r=await req('/iam/mfa/enrollment/start',{method:'POST',body:{challengeId}});assert.equal(r.status,201);assert.match(r.body.secret||'',/^[A-Z2-7]{16,}$/);r=await req('/iam/mfa/verify',{method:'POST',body:{challengeId,code:totpCode(r.body.secret)}});assert.equal(r.status,201);assert.match(r.body.sessionId||'',/^sesmfa_/);assert.ok(r.body.accessToken);return r.body.accessToken;}
const appointmentKeys=['zero','unpaid','mock','concurrent'];
async function appointments(client=db){const rows=await client.appointment.findMany({where:{idempotencyKey:{in:appointmentKeys.map(n=>'clinical-ci-'+n)}},include:{}});assert.equal(rows.length,4);return Object.fromEntries(rows.map(x=>[x.idempotencyKey.slice('clinical-ci-'.length),x]));}
async function seed(){const {hashPassword}=await import('@carepoint/identity');assert.equal(await db.user.count({where:{email:{startsWith:'clinical-ci-'}}}),0);await db.$transaction(async tx=>{const p=await tx.user.create({data:{email:patientEmail,passwordHash:hashPassword(password),role:'PATIENT',patientProfile:{create:{firstName:'Synthetic',lastName:'ClinicalCI'}}},include:{patientProfile:true}});const clinicians=[];for(const name of ['doctor','other-doctor']){const u=await tx.user.create({data:{email:'clinical-ci-'+name+'@carepoint.test',passwordHash:hashPassword(password),role:'DOCTOR'}});const provider=await tx.provider.create({data:{userId:u.id,class:'DOCTOR',displayName:'Synthetic CI '+name,status:'ACTIVE',doctorProfile:{create:{licenseNumber:'SYN-CI-'+name,licenseIssuer:'SYNTHETIC'}},credentials:{create:{type:'medical-license',issuer:'SYNTHETIC',number:'SYN-CI-'+name,status:'VERIFIED',validFrom:new Date('2026-01-01'),validUntil:new Date('2035-01-01')}}}});clinicians.push(provider);}for(const [index,name]of appointmentKeys.entries()){const price=['unpaid','mock'].includes(name)?2500:0;const service=await tx.service.create({data:{providerId:clinicians[0].id,name:'Synthetic clinical CI '+name,currency:'USD',modalities:{create:{modality:'CLINIC',durationMinutes:30,priceMinor:price}}}});const startsAt=new Date(Date.now()+(30+index)*86400000);const a=await tx.appointment.create({data:{patientId:p.patientProfile.id,providerId:clinicians[0].id,serviceId:service.id,modality:'CLINIC',status:'CONFIRMED',startsAt,endsAt:new Date(startsAt.getTime()+1800000),idempotencyKey:'clinical-ci-'+name}});const invoice=await tx.invoice.findUnique({where:{appointmentId:a.id}});assert.equal(invoice?.totalMinor,price);assert.equal(invoice?.balanceDueMinor,price);assert.equal(invoice?.status,price?'OPEN':'PAID');}},{timeout:30000});}
async function tableSnapshot(client){const tables=await client.$queryRawUnsafe("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name");const rows=[];for(const {table_name:name}of tables){assert.match(name,/^[A-Za-z_][A-Za-z0-9_]*$/);const values=await client.$queryRawUnsafe(`SELECT row_to_json(t)::text AS row FROM "${name}" t ORDER BY row_to_json(t)::text`);rows.push({table:name,count:values.length,hash:createHash("sha256").update(values.map(x=>x.row).join("\n")).digest("hex")});}return rows;}
try{
 assertClinicalCI(e);assert.ok(['--check','--exercise','--recover','--snapshot','--restore','--summarize'].includes(mode));
 const head=spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'});assert.equal(head.stdout.trim(),e.CAREPOINT_EXPECTED_SOURCE_SHA);assert.equal(spawnSync('git',['diff','--quiet','HEAD','--','.ci','.github/workflows','services/api','packages','package-lock.json']).status,0);
 mkdirSync(output,{recursive:true,mode:0o700});
 if(mode==='--check')console.log('Clinical disposable CI guard PASS');
 else if(mode==='--summarize'){
  const all=[];for(const [stage,list]of Object.entries(expected)){const d=JSON.parse(readFileSync(output+'/'+stage+'.json','utf8'));assert.equal(d.sourceSha,e.CAREPOINT_EXPECTED_SOURCE_SHA);assert.deepEqual(d.cases.map(x=>x.case),list);all.push(...d.cases);}
  const report={sourceSha:e.CAREPOINT_EXPECTED_SOURCE_SHA,total:all.length,passed:all.filter(x=>x.status==='PASS').length,cases:all};writeFileSync(output+'/report.json',JSON.stringify(report,null,2)+'\n');console.log('CLINICAL RESULT',report.passed+'/'+report.total);assert.equal(report.passed,report.total);
 }else{
  const {PrismaClient}=await import('@prisma/client');db=new PrismaClient();
  if(mode==='--exercise'){
   await check('EXACT_SHA_READY',health);await check('FRESH_SYNTHETIC_FIXTURES',seed);
   let patient,doctor,other;await check('PATIENT_AUTH',async()=>{patient=await patientLogin();});await check('DOCTOR_MFA',async()=>{doctor=await doctorLogin('clinical-ci-doctor@carepoint.test');other=await doctorLogin('clinical-ci-other-doctor@carepoint.test');});
   const a=await appointments();const post=(id,action,token=doctor,body)=>req('/clinical/appointments/'+id+'/'+action,{method:'POST',token,body});const note={chiefComplaint:'SYNTHETIC-CLINICAL-CI-ONLY',subjective:'Nonclinical integration fixture'};
   await check('ANONYMOUS_DENIED',async()=>assert.equal((await post(a.zero.id,'start',null)).status,401));
   await check('PATIENT_START_DENIED',async()=>assert.ok([403,404].includes((await post(a.zero.id,'start',patient)).status)));
   await check('OTHER_DOCTOR_DENIED',async()=>assert.equal((await post(a.zero.id,'start',other)).status,403));
   await check('UNPAID_START_DENIED',async()=>{const r=await post(a.unpaid.id,'start');assert.equal(r.status,409);assert.match(JSON.stringify(r.body),/PATIENT_PAYMENT_PENDING/);});
   await check('WRITE_BEFORE_START_DENIED',async()=>assert.equal((await post(a.zero.id,'records',doctor,note)).status,409));
   let started;await check('ZERO_CHARGE_START',async()=>{started=await post(a.zero.id,'start');assert.equal(started.status,201);assert.equal(started.body.alreadyStarted,false);});
   await check('ZERO_CHARGE_IDEMPOTENT',async()=>{const r=await post(a.zero.id,'start');assert.equal(r.status,201);assert.equal(r.body.alreadyStarted,true);assert.equal(r.body.startedAt,started.body.startedAt);});
   await check('ZERO_CHARGE_WRITE',async()=>assert.equal((await post(a.zero.id,'records',doctor,note)).status,201));
   await check('POSTGRES_CONCURRENT_START',async()=>{const results=await Promise.all(Array.from({length:4},()=>post(a.concurrent.id,'start')));assert.ok(results.every(x=>x.status===201));assert.equal(results.filter(x=>x.body.alreadyStarted===false).length,1);assert.equal(new Set(results.map(x=>x.body.startedAt)).size,1);});
   await check('SINGLE_START_AUDIT',async()=>assert.equal(await db.auditEvent.count({where:{action:'CLINICAL_CARE_STARTED',objectId:a.concurrent.id,result:'SUCCESS'}}),1));
   const invoice=await db.invoice.findUnique({where:{appointmentId:a.mock.id}});const paymentInput={idempotencyKey:'clinical-ci-payment-0001',amountMinor:2500};let payment;
   const pay=()=>req('/billing/invoices/'+invoice.id+'/payment-intents',{method:'POST',token:patient,body:paymentInput});
   await check('MOCK_PAYMENT_SETTLED',async()=>{const r=await pay();assert.equal(r.status,201);assert.equal(r.body.status,'SUCCEEDED');assert.ok(r.body.receipt?.id);payment=r.body;});
   await check('PAYMENT_IDEMPOTENT',async()=>{const r=await pay();assert.equal(r.status,201);assert.equal(r.body.id,payment.id);assert.equal(await db.paymentIntent.count({where:{invoiceId:invoice.id}}),1);});
   await check('PAID_START_AND_WRITE',async()=>{assert.equal((await post(a.mock.id,'start')).status,201);assert.equal((await post(a.mock.id,'records',doctor,note)).status,201);});
   await check('CONCURRENT_REFUND_IDEMPOTENT',async()=>{const results=await Promise.all([1,2].map(()=>req('/provider/finance/payment-intents/'+payment.id+'/refunds',{method:'POST',token:doctor,body:{idempotencyKey:'clinical-ci-refund-0001',amountMinor:2500,reason:'Synthetic CI reversal'}})));assert.ok(results.every(x=>x.status===201&&x.body.status==='SUCCEEDED'));assert.equal(results[0].body.id,results[1].body.id);assert.equal(await db.paymentRefund.count({where:{paymentIntentId:payment.id}}),1);assert.equal((await db.invoice.findUnique({where:{id:invoice.id}})).status,'REFUNDED');});
   await check('REFUND_BLOCKS_START',async()=>assert.equal((await post(a.mock.id,'start')).status,409));
   await check('REFUND_BLOCKS_WRITE',async()=>assert.equal((await post(a.mock.id,'records',doctor,note)).status,409));
   await check('REFUND_BLOCKS_FINALIZE',async()=>assert.equal((await post(a.mock.id,'finalize')).status,409));
   await check('NO_POST_REFUND_RECORD',async()=>assert.equal(await db.clinicalRecord.count({where:{encounterRef:a.mock.id}}),1));
  }else if(mode==='--recover'){
   await check('RESTART_EXACT_SHA_READY',health);let token;await check('RESTART_PATIENT_AUTH',async()=>{token=await patientLogin();});
   await check('RESTART_BILLING_PERSISTED',async()=>{const r=await req('/billing/me',{token});assert.equal(r.status,200);const a=await appointments();assert.equal((await db.invoice.findUnique({where:{appointmentId:a.mock.id}})).status,'REFUNDED');});
   await check('RESTART_CLINICAL_AUDIT_PERSISTED',async()=>{const a=await appointments();assert.equal(await db.auditEvent.count({where:{action:'CLINICAL_CARE_STARTED',objectId:{in:Object.values(a).map(x=>x.id)},result:'SUCCESS'}}),3);assert.equal(await db.clinicalRecord.count({where:{encounterRef:{in:Object.values(a).map(x=>x.id)}}}),2);});
  }else if(mode==='--snapshot'){
   const tables=await tableSnapshot(db);assert.ok(tables.length>100);writeFileSync('/tmp/v4-clinical-db-snapshot.private',JSON.stringify(tables),{mode:0o600});console.log('Source snapshot table count',tables.length);
  }else if(mode==='--restore'){
   const url=new URL(e.DATABASE_URL);url.pathname='/carepoint_v4_clinical_ci_restore';const restored=new PrismaClient({datasources:{db:{url:url.href}}});try{await check('RESTORE_ALL_TABLE_HASHES',async()=>{const expected=JSON.parse(readFileSync('/tmp/v4-clinical-db-snapshot.private','utf8'));const actual=await tableSnapshot(restored);assert.deepEqual(actual,expected);console.log('Restored table count',actual.length);});}finally{await restored.$disconnect();}
  }
 }
}catch(err){console.error('Clinical CI gate failed',err.code||err.name);process.exitCode=1;}
finally{
 if(db)await db.$disconnect();
 const stage=mode?.slice(2);if(expected[stage]&&cases.length)writeFileSync(output+'/'+stage+'.json',JSON.stringify({sourceSha:e.CAREPOINT_EXPECTED_SOURCE_SHA,cases},null,2)+'\n',{mode:0o600});
}
