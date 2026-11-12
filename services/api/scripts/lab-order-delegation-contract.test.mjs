// RED-first order-scoped lab delegation contract (synthetic source assertions).
// This checks the public feature surface; separate G2 proves live authorization.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import path from 'node:path';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
const ts=require(process.env.TYPESCRIPT_PATH || 'typescript');
const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../');
const source=readFileSync(path.join(repoRoot,'services/api/src/modules/orders/orders.service.ts'),'utf8');
const compiled=ts.transpileModule(source,{fileName:'orders.service.ts',reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true,emitDecoratorMetadata:false}});
assert.deepEqual(compiled.diagnostics?.filter(x=>x.category===ts.DiagnosticCategory.Error),[]);
const m={exports:{}};
const forbidden=class extends Error {};
const common={Injectable:()=>x=>x,BadRequestException:forbidden,ConflictException:forbidden,ForbiddenException:forbidden,NotFoundException:forbidden};
vm.runInThisContext(`(function(require,module,exports){\n${compiled.outputText}\n})`)((name)=>{
  if(name==='@nestjs/common')return common;
  throw Error('Unexpected runtime module '+name);
},m,m.exports);
const {OrdersService}=m.exports;
for(const method of ['grantLabDelegation','revokeLabDelegation','listLabDelegations']){
  test(`Lab delegation service publishes ${method}`,()=>{
    assert.equal(typeof OrdersService.prototype[method],'function',`${method} is required for secure delegated workflow`);
  });
}
const schema=readFileSync(path.join(repoRoot,'services/api/prisma/orders.prisma'),'utf8');
test('Prisma model has explicit order-scoped grantee and per-action grants',()=>{
  assert.match(schema,/model ClinicalOrderLabDelegation\s*\{/);
  assert.match(schema,/granteeProviderId\s+String/);
  assert.match(schema,/allowEntry\s+Boolean/);
  assert.match(schema,/allowValidation\s+Boolean/);
  assert.match(schema, /@@unique\(\[orderId, granteeProviderId\]\)/);
});
test('Prisma model records expiry and revocation',()=>{
  assert.match(schema,/model ClinicalOrderLabDelegation[\s\S]*?expiresAt\s+DateTime/);
  assert.match(schema,/model ClinicalOrderLabDelegation[\s\S]*?revokedAt\s+DateTime\?/);
});
const routes=readFileSync(path.join(repoRoot,'services/api/src/modules/orders/orders.module.ts'),'utf8');
test('Lab delegation grant/revoke/list routes are permission-gated',()=>{
  assert.match(routes, /@RequirePermissions\("CLINICAL_ORDER_WRITE"\)\s*@Post\(":orderId\/lab-delegations"\)/);
  assert.match(routes, /@RequirePermissions\("CLINICAL_ORDER_WRITE"\)\s*@Post\(":orderId\/lab-delegations\/:providerId\/revoke"\)/);
  assert.match(routes, /@RequirePermissions\("CLINICAL_ORDER_READ"\)\s*@Get\(":orderId\/lab-delegations"\)/);
});
