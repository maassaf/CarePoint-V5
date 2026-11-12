// Tests the real fail-closed clinical audit metadata sanitizer with synthetic IDs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
const require=createRequire(import.meta.url);
const ts=require(process.env.TYPESCRIPT_PATH || 'typescript');
const file=fileURLToPath(new URL('../src/infrastructure/audit/clinical-audit-metadata.ts',import.meta.url));
const c=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,reportDiagnostics:true,
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
assert.deepEqual(c.diagnostics?.filter(x=>x.category===ts.DiagnosticCategory.Error),[]);
const m={exports:{}};
vm.runInThisContext(`(function(require,module,exports){\n${c.outputText}\n})`,{filename:file})(()=>{throw Error('Unexpected import')},m,m.exports);
const sanitize=m.exports.sanitizeClinicalAuditMetadata;
const grant={orderId:'synthetic-order-1',granteeProviderId:'synthetic-provider-2',
  actions:['ENTER','VALIDATE'],expiresAt:'2026-12-01T12:00:00.000Z'};
const cases=[
  ['complete safe grant evidence',grant,grant],
  ['safe revocation target',{granteeProviderId:'synthetic-provider-2',orderId:'synthetic-order-1'},
    {granteeProviderId:'synthetic-provider-2',orderId:'synthetic-order-1'}],
  ['delegated flag and order',{delegated:true,orderId:'synthetic-order-1'},
    {delegated:true,orderId:'synthetic-order-1'}],
  ['single entry grant',{actions:['ENTER']},{actions:['ENTER']}],
  ['single validation grant',{actions:['VALIDATE']},{actions:['VALIDATE']}],
  ['duplicate actions blocked',{actions:['ENTER','ENTER']},{}],
  ['unknown action blocked',{actions:['RELEASE']},{}],
  ['oversized actions blocked',{actions:['ENTER','VALIDATE','ENTER']},{}],
  ['empty actions blocked',{actions:[]},{}],
  ['clinical note stripped',{notes:'patient test note',orderId:'synthetic-order-1'},
    {orderId:'synthetic-order-1'}],
  ['grantee free text stripped',{granteeProviderId:'Name: Patient One | secret',orderId:'synthetic-order-1'},
    {orderId:'synthetic-order-1'}],
  ['non-ISO expiry blocked',{expiresAt:'SyntheticPatientPrivateNote'},{}],
  ['unknown metadata removed',{patientName:'Synthetic Person',phone:'000000'},{}],
];
for(const [label,input,expected] of cases){
  test(label,()=>assert.deepEqual(sanitize(input),expected));
}
