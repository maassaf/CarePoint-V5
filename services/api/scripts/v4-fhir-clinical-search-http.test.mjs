// G18 actual Nest FHIR clinical-document HTTP search integration.
// Production controller, global guard, clinical credential service and search
// facade. All users, documents, tokens and provider rows are synthetic, in-process.
// No database connections, no patient data, no external network, no production writes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';

assert.equal(process.versions.node, '22.11.0', 'A4/FHIR-search requires the pinned Node 22.11.0 runtime');
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(apiRoot, '../..');
const dependencyRoot = path.resolve(process.env.CP_TEST_DEPENDENCY_ROOT || apiRoot);
const apiRequire = createRequire(path.join(dependencyRoot, 'package.json'));
const ts = apiRequire('typescript');
assert.equal(ts.version, '5.9.3', 'A4/FHIR-search requires the pinned TypeScript 5.9.3 compiler');
apiRequire('reflect-metadata');
const nestCommon = apiRequire('@nestjs/common');
const { APP_GUARD, Reflector } = apiRequire('@nestjs/core');

// Read the real inherited API tsconfig, rather than inventing transpile flags.
const configPath = path.join(apiRoot, 'tsconfig.json');
const configResult = ts.readConfigFile(configPath, ts.sys.readFile);
assert.equal(configResult.error, undefined, 'API tsconfig must be readable');
const parsedConfig = ts.parseJsonConfigFileContent(configResult.config, ts.sys, apiRoot);
assert.deepEqual(parsedConfig.errors, [], 'API tsconfig must parse without diagnostics');
const compilerOptions = parsedConfig.options;
assert.equal(compilerOptions.module, ts.ModuleKind.CommonJS);
assert.equal(compilerOptions.moduleResolution, ts.ModuleResolutionKind.Node10);
assert.equal(compilerOptions.target, ts.ScriptTarget.ES2022);
assert.equal(compilerOptions.experimentalDecorators, true);
assert.equal(compilerOptions.emitDecoratorMetadata, true);

function exactExports(actual, expected, filename) {
  assert.deepEqual(Object.keys(actual).sort(), [...expected].sort(), `Unexpected runtime exports from ${filename}`);
  return actual;
}

// No recursive resolver or permissive fallback: every runtime require must be
// named and every property used on an inert collaborator must be named.
function moduleStub(specifier, provided) {
  const values = Object.freeze({ ...provided });
  return new Proxy(values, {
    get(target, key, receiver) {
      if (typeof key === 'string' && !Object.hasOwn(target, key)) {
        throw new Error(`Unexpected runtime export: ${specifier}.${key}`);
      }
      return Reflect.get(target, key, receiver);
    },
  });
}

function loadSource(relativeFile, imports, expectedExports) {
  const filename = path.join(repoRoot, relativeFile);
  const source = readFileSync(filename, 'utf8');
  const result = ts.transpileModule(source, { fileName: filename, reportDiagnostics: true, compilerOptions: { ...compilerOptions, rootDir: repoRoot } });
  const errors = (result.diagnostics || [])
    .filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
  assert.deepEqual(errors, [], `TypeScript transpilation failed: ${relativeFile}`);
  const mod = { exports: {} };
  const closedRequire = (specifier) => {
    if (!Object.hasOwn(imports, specifier)) {
      throw new Error(`Unexpected runtime import in ${relativeFile}: ${specifier}`);
    }
    return imports[specifier];
  };
  const factory = vm.runInThisContext(`(function(require, module, exports) {\n${result.outputText}\n})`, { filename });
  factory(closedRequire, mod, mod.exports);
  return exactExports(mod.exports, expectedExports, relativeFile);
}

const identity = loadSource('packages/identity/src/authorization.ts', {}, [
  'Permissions', 'roleHasPermission', 'principalHasAnyPermission', 'canActOnAccount', 'canOwnOnboarding',
]);
const validity = loadSource('services/api/src/security/provider-credential-validity.ts', {}, [
  'credentialIsCurrent', 'missingCurrentCredentialTypes', 'jsonStringArray',
]);
const identityImports = moduleStub('@carepoint/identity', {
  roleHasPermission: identity.roleHasPermission,
  principalHasAnyPermission: identity.principalHasAnyPermission,
});

const stubClass = (name) => ({ [name]: class {} })[name];
const DatabaseAuditService = stubClass('DatabaseAuditService');
const PrismaService = stubClass('PrismaService');
const PrismaModule = stubClass('PrismaModule');
const prismaImports = moduleStub('../infrastructure/prisma/prisma.module', { PrismaService, PrismaModule });
const auditImports = moduleStub('../infrastructure/audit/audit.service', { DatabaseAuditService });

const { ProviderOperationalCredentialService } = loadSource(
  'services/api/src/security/provider-operational-credential.service.ts',
  {
    '@nestjs/common': nestCommon,
    '@carepoint/identity': identityImports,
    '../infrastructure/prisma/prisma.module': prismaImports,
    '../infrastructure/audit/audit.service': auditImports,
    './provider-credential-validity': moduleStub('./provider-credential-validity', {
      jsonStringArray: validity.jsonStringArray,
      missingCurrentCredentialTypes: validity.missingCurrentCredentialTypes,
    }),
  },
  ['ProviderOperationalCredentialService'],
);

const security = loadSource('services/api/src/security/api-security.module.ts', {
  '@nestjs/common': nestCommon,
  '@nestjs/core': moduleStub('@nestjs/core', { APP_GUARD, APP_FILTER: apiRequire('@nestjs/core').APP_FILTER, Reflector }),
  '@carepoint/identity': identityImports,
  '../infrastructure/audit/audit.service': auditImports,
  '../infrastructure/prisma/prisma-conflict.filter': moduleStub('../infrastructure/prisma/prisma-conflict.filter', {
    PrismaKnownRequestFilter: stubClass('PrismaKnownRequestFilter'),
  }),
  '../infrastructure/prisma/prisma.module': prismaImports,
  '../infrastructure/release/private-pilot-infrastructure-profile': moduleStub('../infrastructure/release/private-pilot-infrastructure-profile', {
    isolatedSyntheticPrivatePilotActive: () => false,
  }),
  '../infrastructure/security/mfa-envelope.service': moduleStub('../infrastructure/security/mfa-envelope.service', {
    MfaEnvelopeService: stubClass('MfaEnvelopeService'),
  }),
  './persistent-auth.service': moduleStub('./persistent-auth.service', {
    PersistentAuthService: stubClass('PersistentAuthService'),
  }),
  './provider-operational-credential.service': moduleStub('./provider-operational-credential.service', {
    ProviderOperationalCredentialService,
  }),
  './smart-configuration.service': moduleStub('./smart-configuration.service', {
    SmartConfigurationService: stubClass('SmartConfigurationService'),
  }),
  './smart-token.service': moduleStub('./smart-token.service', {
    SmartTokenService: stubClass('SmartTokenService'),
  }),
}, [
  'ApiSecurityModule', 'smartSecurityRuntimeEnabled', 'Public', 'RequirePermissions',
  'RequireSmartFhirAccess', 'RequireSmartSystemFhirOperation', 'RequireFhirObservationSearchAccess', 'CurrentPrincipal', 'CurrentSmartContext',
]);

const fhirImports = {
  '@nestjs/common': nestCommon,
  '../../infrastructure/redis/redis-security.module': moduleStub('../../infrastructure/redis/redis-security.module', {
    DistributedRateLimitService: stubClass('DistributedRateLimitService'),
  }),
  '../../security/api-security.module': moduleStub('../../security/api-security.module', {
    CurrentPrincipal: security.CurrentPrincipal,
    CurrentSmartContext: security.CurrentSmartContext,
    Public: security.Public,
    RequirePermissions: security.RequirePermissions,
    RequireFhirObservationSearchAccess: security.RequireFhirObservationSearchAccess,
    RequireSmartFhirAccess: security.RequireSmartFhirAccess,
    RequireSmartSystemFhirOperation: security.RequireSmartSystemFhirOperation,
  }),
  '../clinical/clinical.module': moduleStub('../clinical/clinical.module', {
    ClinicalModule: stubClass('ClinicalModule'),
  }),
  '../documents/documents.module': moduleStub('../documents/documents.module', {
    DocumentsModule: stubClass('DocumentsModule'),
  }),
  '../orders/orders.module': moduleStub('../orders/orders.module', {
    OrdersModule: stubClass('OrdersModule'),
  }),
  './fhir-bulk-export-job-store.service': moduleStub('./fhir-bulk-export-job-store.service', {
    FhirBulkExportJobStoreService: stubClass('FhirBulkExportJobStoreService'),
  }),
  './fhir-bulk-export.service': moduleStub('./fhir-bulk-export.service', {
    FhirBulkExportService: stubClass('FhirBulkExportService'),
  }),
  './fhir-bulk-export-storage.service': moduleStub('./fhir-bulk-export-storage.service', {
    FhirBulkExportStorageService: stubClass('FhirBulkExportStorageService'),
  }),
  './fhir-clinical-bulk.service': moduleStub('./fhir-clinical-bulk.service', {
    FhirClinicalBulkService: stubClass('FhirClinicalBulkService'),
  }),
  './fhir-documents.service': moduleStub('./fhir-documents.service', {
    FhirDocumentsService: stubClass('FhirDocumentsService'),
  }),
  './fhir-durable-bulk-export.service': moduleStub('./fhir-durable-bulk-export.service', {
    FhirDurableBulkExportService: stubClass('FhirDurableBulkExportService'),
  }),
  './fhir-search.service': moduleStub('./fhir-search.service', {
    FhirSearchService: stubClass('FhirSearchService'),
  }),
  './fhir-search-support.service': moduleStub('./fhir-search-support.service', {
    FhirSearchSupportService: stubClass('FhirSearchSupportService'),
  }),
  './fhir-smart-capability.service': moduleStub('./fhir-smart-capability.service', {
    FhirSmartCapabilityService: stubClass('FhirSmartCapabilityService'),
  }),
  './fhir-system.service': moduleStub('./fhir-system.service', {
    FhirSystemService: stubClass('FhirSystemService'),
  }),
  './fhir.service': moduleStub('./fhir.service', {
    FhirService: stubClass('FhirService'),
  }),
};
const { FhirModule } = loadSource('services/api/src/modules/fhir/fhir.module.ts', fhirImports, ['FhirModule']);

// Extract actual non-exported classes from real Nest module registrations.
const securityProviders = Reflect.getMetadata('providers', security.ApiSecurityModule);
assert.ok(Array.isArray(securityProviders), 'Real Nest @Module must expose providers metadata');
const guards = securityProviders
  .filter((item) => item && typeof item === 'object' && item.provide === APP_GUARD);
assert.equal(guards.length, 1, 'ApiSecurityModule must register exactly one APP_GUARD');
const ApiAccessGuard = guards[0].useClass;
assert.equal(ApiAccessGuard.name, 'ApiAccessGuard');
const registeredControllers = Reflect.getMetadata('controllers', FhirModule);
assert.ok(Array.isArray(registeredControllers), 'Real Nest @Module must expose controllers metadata');
const controllers = registeredControllers
  .filter((item) => item.name === 'FhirController');
assert.equal(controllers.length, 1, 'FhirModule must register exactly one FhirController');
const FhirController = controllers[0];
assert.equal(Reflect.getMetadata('path', FhirController), 'fhir/R4');

const {FhirSearchSupportService}=loadSource(
  'services/api/src/modules/fhir/fhir-search-support.service.ts',
  {'@nestjs/common':nestCommon},['FhirSearchSupportService']);
const {FhirDocumentsService}=loadSource(
  'services/api/src/modules/fhir/fhir-documents.service.ts',
  {
    '@nestjs/common':nestCommon,
    '../../infrastructure/audit/audit.service':moduleStub('../../infrastructure/audit/audit.service',{DatabaseAuditService}),
    '../documents/documents.service':moduleStub('../documents/documents.service',{DocumentsService:stubClass('DocumentsService')}),
    '../documents/documents-imaging-interop.service':moduleStub('../documents/documents-imaging-interop.service',{DocumentsImagingInteropService:stubClass('DocumentsImagingInteropService')}),
    './fhir-search-support.service':moduleStub('./fhir-search-support.service',{FhirSearchSupportService}),
  },['FhirDocumentsService']);
const principals={
  patient:{accountId:'synthetic-patient',role:'PATIENT',sessionId:'session-p'},
  doctorCurrent:{accountId:'synthetic-doctor-current',role:'DOCTOR',sessionId:'session-dc'},
  doctorExpired:{accountId:'synthetic-doctor-expired',role:'DOCTOR',sessionId:'session-de'},
  otherCurrent:{accountId:'synthetic-other-current',role:'OTHER_PROVIDER',sessionId:'session-oc'},
  otherExpired:{accountId:'synthetic-other-expired',role:'OTHER_PROVIDER',sessionId:'session-oe'},
  support:{accountId:'synthetic-support',role:'SUPPORT',sessionId:'session-s'},
};
const clinicalDate=new Date('2026-01-01T12:00:00Z');
const fakeReport={
  id:'synthetic-report',patientId:'P1',providerId:'provider-current',encounterRef:'synthetic-encounter',
  documentId:null,type:'PATHOLOGY',status:'FINAL',finalizedAt:clinicalDate,
  releasedAt:clinicalDate,createdAt:clinicalDate,accessBasis:'PATIENT_SELF',
  data:{findings:'Synthetic result'},
};
const fakeDoc={
  id:'synthetic-doc',patientId:'P1',providerId:'provider-current',encounterRef:'synthetic-encounter',
  orderId:null,kind:'LAB_REPORT',status:'AVAILABLE',storageMode:'EXTERNAL_REFERENCE',
  mediaType:'application/pdf',byteLength:110,releasedToPatient:true,
  releasedAt:clinicalDate,createdAt:clinicalDate,accessBasis:'PATIENT_SELF',
  metadata:{title:'Synthetic lab report',secret:'MUST_NOT_BE_EXPOSED'},
};
const documentCalls=[];
const auditEvents=[];
const fakeDocService={
  async patientDocuments(principal){
    documentCalls.push(['patientDocuments',principal.accountId]);
    return {patientId:'P1',accessBasis:'PATIENT_SELF',items:[fakeDoc]};
  },
  async providerPatientDocuments(principal,patientId){
    documentCalls.push(['providerPatientDocuments',principal.accountId,patientId]);
    return {patientId,accessBasis:'TREATMENT_RELATIONSHIP',items:[fakeDoc]};
  },
  async patientDiagnosticReports(principal){
    documentCalls.push(['patientDiagnosticReports',principal.accountId]);
    return {patientId:'P1',accessBasis:'PATIENT_SELF',items:[fakeReport]};
  },
  async providerPatientDiagnosticReports(principal,patientId){
    documentCalls.push(['providerPatientDiagnosticReports',principal.accountId,patientId]);
    return {patientId,accessBasis:'TREATMENT_RELATIONSHIP',items:[fakeReport]};
  },
};
const audit={
  async write(event){auditEvents.push(event)},
};
const fakePrisma={
  provider:{
    async findUnique({where}){
      const principal=Object.values(principals).find(p=>p.accountId===where.userId);
      if(!principal)throw Error('Unknown synthetic provider');
      const isOther=principal.role==='OTHER_PROVIDER';
      const expired=principal.accountId.endsWith('-expired');
      return {
        id:'provider-'+principal.accountId,
        class:principal.role,status:'ACTIVE',
        credentials:[{type:isOther?'professional-license':'medical-license',
          status:'VERIFIED',validFrom:new Date('1990-01-01T00:00:00Z'),
          validUntil:new Date(expired?'2000-01-01T00:00:00Z':'2100-01-01T00:00:00Z')}],
        otherProviderProfile:isOther?{category:{active:true,requiredCredentialTypes:['professional-license']}}:null,
      };
    },
  },
};
const nativeAuth={
  async validateAccessToken(token){
    if(!Object.hasOwn(principals,token))throw new nestCommon.UnauthorizedException('Invalid synthetic bearer');
    return principals[token];
  },
};
const providerGate=new ProviderOperationalCredentialService(fakePrisma,audit);
const guard=new ApiAccessGuard(new Reflector(),nativeAuth,audit,providerGate);
const docs=new FhirDocumentsService(fakeDocService,{},audit,new FhirSearchSupportService());
test('Actual Nest HTTP applies document search RBAC, expiry, consent handoff and FHIR error envelopes',async()=>{
  const classDeps=Reflect.getMetadata('design:paramtypes',FhirController);
  assert.equal(classDeps.length,7);
  const providers=classDeps.map(token=>({
    provide:token,useValue:token.name==='FhirDocumentsService'?docs:{},
  }));
  assert.equal(providers.filter(x=>x.provide.name==='FhirDocumentsService').length,1);
  providers.push({provide:APP_GUARD,useValue:guard});
  class G18FhirSearchModule {}
  nestCommon.Module({controllers:[FhirController],providers})(G18FhirSearchModule);
  const app=await apiRequire('@nestjs/core').NestFactory.create(G18FhirSearchModule,{logger:false});
  let count=0;
  try{
    await app.listen(0,'127.0.0.1');
    const base=await app.getUrl();
    assert.ok(base.includes('127.0.0.1'));
    const get=async (resource,token,query='patient=Patient%2FP1',expected=200)=>{
      const headers=token?{authorization:'Bearer '+token}:{};
      const response=await fetch(base+'/fhir/R4/'+resource+'?'+query,{headers});
      const payload=await response.json();
      assert.equal(response.status,expected,'Unexpected status '+response.status+' for '+resource+' '+query);
      assert.match(response.headers.get('cache-control')||'',/no-store/);
      assert.match(response.headers.get('content-type')||'',/application\/fhir\+json/);
      if(expected===200)assert.equal(payload.resourceType,'Bundle');
      else assert.equal(payload.resourceType,'OperationOutcome');
      count++;
      return payload;
    };
    let b=await get('DocumentReference','patient');
    assert.equal(b.total,1);
    assert.equal(JSON.stringify(b).includes('MUST_NOT_BE_EXPOSED'),false);
    b=await get('DiagnosticReport','patient');
    assert.equal(b.total,1);
    b=await get('DocumentReference','doctorCurrent');
    assert.equal(b.entry[0].resource.resourceType,'DocumentReference');
    b=await get('DiagnosticReport','otherCurrent');
    assert.equal(b.total,1);
    const beforeExpired=documentCalls.length;
    await get('DiagnosticReport','doctorExpired',undefined,403);
    await get('DocumentReference','otherExpired',undefined,403);
    assert.equal(documentCalls.length,beforeExpired,'Expired credential guard prevents any document query');
    await get('DiagnosticReport','support',undefined,403);
    await get('DocumentReference',null,undefined,401);
    await get('DocumentReference','patient','patient=Patient%2FP2',403);
    await get('DocumentReference','doctorCurrent','patient=Observation%2FP1',400);
    await get('DiagnosticReport','doctorCurrent','patient=Patient%2FP1%2F..%2FP2',400);
    await get('DocumentReference','doctorCurrent','patient=Patient%2Finvalid%20patient',400);
    await get('DiagnosticReport','doctorCurrent','patient=Patient%2FP1&_count=101',400);
    await get('DocumentReference','doctorCurrent','patient=Patient%2FP1&_sort=secret',400);
    b=await get('DiagnosticReport','patient','patient=Patient%2FP1&status=final');
    assert.equal(b.total,1);
    b=await get('DocumentReference','patient','patient=Patient%2FP1&_count=1');
    assert.equal(b.entry.length,1);
    assert.ok(auditEvents.some(x=>x.action==='PROVIDER_OPERATIONAL_ACCESS_DENIED'));
    assert.ok(auditEvents.some(x=>x.action==='FHIR_DOCUMENT_REFERENCE_SEARCH_DENIED'));
    assert.ok(auditEvents.some(x=>x.action==='AUTHORIZATION_DENIED'));
    console.log('G18_REAL_NEST_FHIR_DOCUMENT_SEARCH_HTTP_CHECKS_PASS',count);
  }finally{await app.close();}
});
