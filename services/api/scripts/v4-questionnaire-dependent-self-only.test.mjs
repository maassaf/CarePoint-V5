// Interim SEC-07 safety gate: the real patient-questionnaire identity resolver
// must never silently write to SELF while a dependent context is active.
// This is synthetic source-extracted behavior; Nest/HTTP/DB/Flutter are NOT_RUN.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import test from "node:test";
const require=createRequire(import.meta.url);
const ts=require(process.env.TYPESCRIPT_PATH || "typescript");
const service=readFileSync(new URL("../src/modules/questionnaire/questionnaire.service.ts",import.meta.url),"utf8");
const module=readFileSync(new URL("../src/modules/questionnaire/questionnaire.module.ts",import.meta.url),"utf8");
const mobile=readFileSync(new URL("../../../apps/patient-mobile/lib/main.dart",import.meta.url),"utf8");
const i18n=readFileSync(new URL("../../../packages/mobile_core/lib/patient_dependents.dart",import.meta.url),"utf8");
const a=service.indexOf("  private async requirePatient(");
const b=service.indexOf("\n  private identifier(",a);
assert.ok(a>=0&&b>a,"real requirePatient method must exist");
const actual=service.slice(a,b).trim();
class ForbiddenException extends Error {}
class NotFoundException extends Error {}
function make({role="PATIENT",contextMode="SELF",contextPatient="self-A",selfPatient="self-A",contextFailure=false}={}) {
  const actions=[];
  const db={patientProfile:{findUnique:async ({where,select})=>{
    actions.push(["lookup",where.userId,select]);
    return selfPatient?{id:selfPatient}:null;
  }}};
  const contexts={current:async (principal)=>{
    actions.push(["context",principal.accountId]);
    if(contextFailure) throw new ForbiddenException("authority revoked");
    return {mode:contextMode,patientId:contextPatient};
  }};
  const audit={writeClinical:async event=>actions.push(["audit",event])};
  const src=`class Harness {
    constructor(prisma,contexts,audit){this.prisma=prisma;this.contexts=contexts;this.audit=audit;}
    ${actual}
  } exports.Harness=Harness;`;
  const compiled=ts.transpileModule(src,{reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  assert.equal((compiled.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
  const Harness=vm.runInNewContext(compiled.outputText+"\nexports.Harness",{exports:{},ForbiddenException,NotFoundException,Date,Promise});
  return {call:()=>new Harness(db,contexts,audit).requirePatient({role,accountId:"guardian-A",sessionId:"session-A"}),actions};
}
test("SELF questionnaire belongs to the same signed-in patient",async()=>{
 const f=make();assert.equal((await f.call()).id,"self-A");
 assert.deepEqual(f.actions.map(x=>x[0]),["context","lookup"]);
});
test("DEPENDENT context rejects before querying self patient or writing questionnaire",async()=>{
 const f=make({contextMode:"DEPENDENT",contextPatient:"dependent-D"});
 await assert.rejects(f.call(),ForbiddenException);
 assert.equal(f.actions.some(x=>x[0]==="lookup"),false);
 assert.ok(f.actions.some(x=>x[0]==="audit"));
 assert.ok(!JSON.stringify(f.actions).includes("dependent-D"),"audit must not reveal dependent patient identity");
});
test("context already revoked is not reset or treated as SELF",async()=>{
 const f=make({contextFailure:true});await assert.rejects(f.call(),ForbiddenException);
 assert.equal(f.actions.some(x=>x[0]==="lookup"),false);
});
test("self context patient mismatch fails closed",async()=>{
 const f=make({contextMode:"SELF",contextPatient:"other-patient"});
 await assert.rejects(f.call(),ForbiddenException);
});
test("non-patient role denied before any context or patient lookup",async()=>{
 const f=make({role:"DOCTOR"});await assert.rejects(f.call(),ForbiddenException);
 assert.equal(f.actions.length,0);
});
test("missing self profile denied",async()=>{
 const f=make({selfPatient:null});await assert.rejects(f.call(),NotFoundException);
});
test("all patient questionnaire entry paths share centralized guarded resolver",()=>{
 assert.ok((service.match(/await this\.requirePatient\(principal\)/g)||[]).length>=6);
 assert.match(module,/DependentsModule/);
 assert.match(service,/private readonly contexts: PatientContextService/);
});
test("C1 Account questionnaire entry is non-interactive in dependent context",()=>{
 const marker="key: const ValueKey('patient-profile-questionnaire-entry')";
 const start=mobile.indexOf(marker);
 assert.ok(start>0,"Account questionnaire button required");
 const snippet=mobile.slice(start,start+750);
 assert.match(snippet,/onPressed: activePatientContext\['mode'\] == 'DEPENDENT'/);
 assert.match(snippet,/\? null\s*: openRequestedQuestionnaires/);
 assert.match(snippet,/label: Text\(activePatientContext\['mode'\] == 'DEPENDENT'/);
 assert.match(snippet,/patientDependentsText\(widget\.locale, 'questionnaireSelfOnly'\)/);
});

test("Patient health shell never mounts questionnaire status card in dependent context",()=>{
 assert.match(mobile,/activePatientContext\['mode'\] == 'DEPENDENT'/);
 assert.match(mobile,/questionnaireSelfOnly/);
 assert.match(mobile,/PatientQuestionnaireStatusCard\(/);
 assert.match(mobile,/Future<void> openRequestedQuestionnaires\(\) async \{/);
});
test("interim self-only questionnaire note exists in EN ES FR AR",()=>{
 for(const lang of ["en","ar","fr","es"]) {
   const part=i18n.split("CarePointLocale."+lang+": {")[1]?.split("\n    },")[0];
   assert.ok(part && part.includes("'questionnaireSelfOnly'"),lang+" missing self-only notice");
 }
});
