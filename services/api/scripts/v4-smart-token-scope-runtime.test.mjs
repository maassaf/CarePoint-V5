// Candidate SmartTokenService native implementation with isolated synthetic
// Redis and patient directory. Never uses network or production credentials.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createHash,randomBytes} from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
const ts=require(process.env.TYPESCRIPT_PATH || 'typescript');
const source=fileURLToPath(new URL('../src/security/smart-token.service.ts',import.meta.url));
const transpiled=ts.transpileModule(readFileSync(source,'utf8'),{fileName:source,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}});
assert.deepEqual((transpiled.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error),[]);
class HttpError extends Error{constructor(status,message){super(message);this.status=status;}getStatus(){return this.status;}}
const deps={
 '@nestjs/common':{Injectable:()=>cls=>cls,ForbiddenException:class extends HttpError{constructor(message){super(403,message)}},UnauthorizedException:class extends HttpError{constructor(message){super(401,message)} }},
 '@carepoint/identity':{tokenHash:x=>createHash('sha256').update(x).digest('hex')},
};
const mod={exports:{}};
vm.runInThisContext(`(function(require,module,exports){\n${transpiled.outputText}\n})`,{filename:source})(
 name=>{if(!Object.hasOwn(deps,name))throw Error('Unexpected SMART dependency '+name);return deps[name]},mod,mod.exports);
const {SmartTokenService}=mod.exports;
const future=()=>new Date(Date.now()+60*60*1000).toISOString();
const past=()=>new Date(Date.now()-60*1000).toISOString();
function fixture({status='ACTIVE',role='PATIENT',actualPatient='synthetic-patient-1',allowedScopes=['system/Observation.s'],backend=true}={}){
 const rows=new Map(),events=[];
 const redis={async getEphemeral(k){return rows.get(k)??null},async deleteEphemeral(k){rows.delete(k)},async setEphemeral(k,v){rows.set(k,v)}};
 const prisma={user:{async findUnique(){return {id:'synthetic-user-1',role,status,patientProfile:{id:actualPatient}}}}};
 const audit={async write(e){events.push(e)}};
 const config={backendClient:(id)=>backend&&id==='synthetic-backend-client'?{allowedScopes}:null};
 const service=new SmartTokenService(redis,prisma,audit,config);
 const raw=randomBytes(40).toString('base64url');
 const patient=(overrides={})=>({tokenKind:'patient',tokenId:'synthetic-smart-patient-access',clientId:'synthetic-patient-client',userId:'synthetic-user-1',patientId:'synthetic-patient-1',scopes:['patient/Observation.s'],expiresAt:future(),...overrides});
 const system=(overrides={})=>({tokenKind:'system',tokenId:'synthetic-smart-system-access',clientId:'synthetic-backend-client',scopes:['system/Observation.s'],expiresAt:future(),...overrides});
 const store=(token)=>rows.set(service.tokenKey(raw),JSON.stringify(token));
 const requireScope={resourceType:'Observation',interaction:'s'};
 return {service,rows,events,raw,patient,system,store,requireScope};
}
const status=async(promise,code)=>{await assert.rejects(promise,e=>e.getStatus?.()===code);};
test('patient SMART token hash lookup validates real application token record',async()=>{
 const f=fixture();f.store(f.patient());const v=await f.service.validateAccessToken(f.raw);
 assert.equal(v.authorizationType,'patient');assert.equal(v.principal.role,'PATIENT');assert.equal(v.patientId,'synthetic-patient-1');
 await f.service.assertFhirAccess(v,f.requireScope,null);
});
test('patient SMART scope does not authorize wrong FHIR interaction',async()=>{
 const f=fixture();f.store(f.patient({scopes:['patient/Observation.r']}));const v=await f.service.validateAccessToken(f.raw);
 await status(f.service.assertFhirAccess(v,f.requireScope,'/fhir/R4/Observation'),403);
 assert.equal(f.events.at(-1).action,'SMART_SCOPE_DENIED');
});
test('patient SMART scope does not authorize different resource',async()=>{
 const f=fixture();f.store(f.patient({scopes:['patient/Patient.rs']}));const v=await f.service.validateAccessToken(f.raw);
 await status(f.service.assertFhirAccess(v,f.requireScope,null),403);
});
test('system scope does not substitute for patient scope',async()=>{
 const f=fixture();f.store(f.patient({scopes:['system/Observation.s']}));const v=await f.service.validateAccessToken(f.raw);
 await status(f.service.assertFhirAccess(v,f.requireScope,null),403);
});
test('malformed SMART scope cannot authorize Observation',async()=>{
 const f=fixture();f.store(f.patient({scopes:['patient/Observation.s.extra']}));const v=await f.service.validateAccessToken(f.raw);
 await status(f.service.assertFhirAccess(v,f.requireScope,null),403);
});
test('expired SMART access token is removed from the ephemeral store',async()=>{
 const f=fixture();f.store(f.patient({expiresAt:past()}));await status(f.service.validateAccessToken(f.raw),401);
 assert.equal(f.rows.has(f.service.tokenKey(f.raw)),false);
});
test('SMART patient access denies non-patient user role',async()=>{
 const f=fixture({role:'DOCTOR'});f.store(f.patient());await status(f.service.validateAccessToken(f.raw),401);
 assert.equal(f.rows.has(f.service.tokenKey(f.raw)),false);
});
test('SMART patient access denies suspended native account',async()=>{
 const f=fixture({status:'SUSPENDED'});f.store(f.patient());await status(f.service.validateAccessToken(f.raw),401);
});
test('SMART patient access denies substituted patient resource',async()=>{
 const f=fixture({actualPatient:'another-patient'});f.store(f.patient());await status(f.service.validateAccessToken(f.raw),401);
});
test('missing refresh family invalidates its SMART patient access token',async()=>{
 const f=fixture();f.store(f.patient({refreshFamilyId:'missing-family'}));await status(f.service.validateAccessToken(f.raw),401);
 assert.equal(f.rows.has(f.service.tokenKey(f.raw)),false);
});
test('refresh family patient mismatch invalidates its SMART access token',async()=>{
 const f=fixture();f.store(f.patient({refreshFamilyId:'synthetic-family'}));
 f.rows.set(f.service.refreshFamilyKey('synthetic-family'),JSON.stringify({familyId:'synthetic-family',clientId:'synthetic-patient-client',userId:'synthetic-user-1',patientId:'substituted-patient',scopes:['patient/Observation.s'],createdAt:past(),expiresAt:future()}));
 await status(f.service.validateAccessToken(f.raw),401);
});
test('valid unexpired refresh family maintains patient token validity',async()=>{
 const f=fixture();f.store(f.patient({refreshFamilyId:'synthetic-family'}));
 f.rows.set(f.service.refreshFamilyKey('synthetic-family'),JSON.stringify({familyId:'synthetic-family',clientId:'synthetic-patient-client',userId:'synthetic-user-1',patientId:'synthetic-patient-1',scopes:['patient/Observation.s'],createdAt:past(),expiresAt:future()}));
 const v=await f.service.validateAccessToken(f.raw);assert.equal(v.refreshFamilyId,'synthetic-family');
});
test('authorized backend SMART system scope validates against registered client',async()=>{
 const f=fixture();f.store(f.system());const v=await f.service.validateAccessToken(f.raw);
 assert.equal(v.authorizationType,'system');assert.equal(v.principal.role,'SUPPORT');
 await f.service.assertFhirAccess(v,f.requireScope,null);
 await f.service.assertSystemFhirOperation(v,'$export',null);
});
test('backend SMART rejects unregistered client',async()=>{
 const f=fixture({backend:false});f.store(f.system());await status(f.service.validateAccessToken(f.raw),401);
});
test('backend SMART rejects granted scope outside client allowlist',async()=>{
 const f=fixture({allowedScopes:['system/Patient.rs']});f.store(f.system());await status(f.service.validateAccessToken(f.raw),401);
});
test('backend SMART must not use patient scopes',async()=>{
 const f=fixture({allowedScopes:['system/Observation.s','patient/Observation.s']});f.store(f.system({scopes:['patient/Observation.s']}));
 const v=await f.service.validateAccessToken(f.raw);await status(f.service.assertFhirAccess(v,f.requireScope,null),403);
});
test('SMART patient token cannot invoke FHIR system bulk operations',async()=>{
 const f=fixture();f.store(f.patient());const v=await f.service.validateAccessToken(f.raw);
 await status(f.service.assertSystemFhirOperation(v,'$export',null),403);
});
test('SMART patient token cannot access ordinary non-FHIR API routes',async()=>{
 const f=fixture();f.store(f.patient());const v=await f.service.validateAccessToken(f.raw);
 await status(f.service.denyNonFhirRoute(v,'/api/v1/orders'),403);
});
test('malformed SMART token JSON denies authentication',async()=>{
 const f=fixture();f.rows.set(f.service.tokenKey(f.raw),'{malformed');await status(f.service.validateAccessToken(f.raw),401);
});
