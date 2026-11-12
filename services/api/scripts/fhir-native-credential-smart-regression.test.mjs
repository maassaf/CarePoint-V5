// A3/G1 RED-first FHIR native-session credential gate.
// Copy to services/api/scripts/ before running. No Nest application, DB, HTTP,
// network, patient data, or secrets are needed; only source classes are loaded.
// Expected initial RED: FHIR detail routes supply no required permissions, so
// ApiAccessGuard currently skips provider credential lookup and enforcement.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';

assert.equal(process.versions.node, '22.11.0', 'A3/G1 requires the pinned Node 22.11.0 runtime');
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(apiRoot, '../..');
const dependencyRoot = path.resolve(process.env.CP_TEST_DEPENDENCY_ROOT || apiRoot);
const apiRequire = createRequire(path.join(dependencyRoot, 'package.json'));
const ts = apiRequire('typescript');
assert.equal(ts.version, '5.9.3', 'A3/G1 requires the pinned TypeScript 5.9.3 compiler');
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

const detailHandlers = [
  { name: 'DiagnosticReport detail', method: 'diagnosticReport', route: 'DiagnosticReport/:reportId', resource: 'DiagnosticReport', id: 'report-synthetic' },
  { name: 'DocumentReference detail', method: 'documentReference', route: 'DocumentReference/:documentId', resource: 'DocumentReference', id: 'document-synthetic' },
  { name: 'ImagingStudy detail', method: 'imagingStudy', route: 'ImagingStudy/:documentId', resource: 'ImagingStudy', id: 'imaging-synthetic' },
];

function fixture(role, expired) {
  const type = role === 'DOCTOR' ? 'medical-license' : 'professional-license';
  const principal = { accountId: `account-${role.toLowerCase()}`, role, sessionId: 'synthetic-session' };
  const providerId = `provider-${role.toLowerCase()}`;
  const calls = { lookups: [], audits: [], tokens: [] };
  const provider = {
    id: providerId, class: role, status: 'ACTIVE',
    otherProviderProfile: role === 'OTHER_PROVIDER'
      ? { category: { active: true, requiredCredentialTypes: ['professional-license'] } }
      : null,
    credentials: [{ type, status: 'VERIFIED', validFrom: new Date('1990-01-01T00:00:00.000Z'),
      validUntil: new Date(expired ? '2000-01-01T00:00:00.000Z' : '2100-01-01T00:00:00.000Z') }],
  };
  const prisma = { provider: { findUnique: async (query) => { calls.lookups.push(query); return provider; } } };
  const audit = { write: async (event) => { calls.audits.push(event); } };
  const credentials = new ProviderOperationalCredentialService(prisma, audit);
  const auth = { validateAccessToken: async (token) => { calls.tokens.push(token); return principal; } };
  const guard = new ApiAccessGuard(new Reflector(), auth, audit, credentials);
  return { role, type, principal, providerId, credentials, guard, calls };
}

function checkLookup(f) {
  assert.deepEqual(f.calls.lookups, [{
    where: { userId: f.principal.accountId },
    include: { credentials: true, otherProviderProfile: { include: { category: true } } },
  }], 'Operational gate must retrieve the authenticated provider with credentials and category');
}

function checkDenial(f, route) {
  checkLookup(f);
  assert.deepEqual(f.calls.audits, [{
    actorId: f.principal.accountId,
    action: 'PROVIDER_OPERATIONAL_ACCESS_DENIED',
    objectType: 'PROVIDER',
    objectId: f.providerId,
    purpose: 'PROVIDER_GOVERNANCE',
    result: 'DENIED',
    metadata: {
      role: f.role, reason: 'REQUIRED_CREDENTIAL_NOT_CURRENT', route,
      missingCredentialTypes: [f.type],
    },
  }], 'Expired credentials must produce exactly one governance denial audit');
}

function realRouteContext(detail, f) {
  const handler = FhirController.prototype[detail.method];
  assert.equal(typeof handler, 'function', 'FHIR route must retain a concrete controller method');
  assert.equal(Reflect.getMetadata('path', handler), detail.route, 'Must use registered GET handler');
  assert.equal(Reflect.getMetadata('method', handler), nestCommon.RequestMethod.GET,
    'FHIR detail route must remain an HTTP GET handler');
  assert.deepEqual(Reflect.getMetadata('carepoint:smart-fhir-access', handler), {
    resourceType: detail.resource, interaction: 'r',
  }, 'Must retain real SMART FHIR metadata');
  assert.equal(Reflect.getMetadata('carepoint:public-route', handler), undefined);
  const route = `/fhir/R4/${detail.route.split('/')[0]}/${detail.id}`;
  const request = { headers: { authorization: 'Bearer synthetic-token' }, method: 'GET', url: route };
  const context = {
    getHandler: () => handler,
    getClass: () => FhirController,
    switchToHttp: () => ({ getRequest: () => request }),
  };
  return { context, request, route };
}

for (const role of ['DOCTOR', 'OTHER_PROVIDER']) {
  // Control proves real credential-service behavior with a non-empty permission.
  test(`${role}: direct operational service denies expired VERIFIED credential`, async () => {
    const f = fixture(role, true);
    const route = '/fhir/R4/DiagnosticReport/report-synthetic';
    await assert.rejects(f.credentials.assertAccess(f.principal, ['CLINICAL_DOCUMENT_READ'], route),
      (error) => error?.getStatus?.() === 403);
    checkDenial(f, route);
  });

  // Independent current-credential control: this exercises the real
  // operational service without relying on any FHIR route permission decorator.
  test(`${role}: direct operational service admits current VERIFIED credential after provider lookup`, async () => {
    const f = fixture(role, false);
    const route = '/fhir/R4/DiagnosticReport/report-synthetic';
    await f.credentials.assertAccess(f.principal, ['CLINICAL_DOCUMENT_READ'], route);
    checkLookup(f);
    assert.deepEqual(f.calls.audits, [], 'Current credentials must not create governance denial audits');
  });

  for (const detail of detailHandlers) {
    test(`${role}: ${detail.name} denies expired VERIFIED credential at global guard`, async () => {
      const f = fixture(role, true);
      const { context, route } = realRouteContext(detail, f);
      await assert.rejects(f.guard.canActivate(context), (error) => error?.getStatus?.() === 403,
        'Native session must be rejected at the real global guard');
      checkDenial(f, route);
      assert.deepEqual(f.calls.tokens, ['synthetic-token']);
    });

    test(`${role}: ${detail.name} admits current VERIFIED credential after provider lookup`, async () => {
      const f = fixture(role, false);
      const { context, request } = realRouteContext(detail, f);
      assert.equal(await f.guard.canActivate(context), true);
      checkLookup(f);
      assert.deepEqual(f.calls.audits, [], 'Current credentials must not create governance denial audits');
      assert.deepEqual(request.principal, f.principal);
      assert.deepEqual(f.calls.tokens, ['synthetic-token']);
    });
  }
}
// Additional SMART regression (separate file to preserve the G1 RED/GREEN fixture hash).
for (const authType of ['patient', 'system']) {
  for (const detail of detailHandlers) {
    test(`SMART ${authType}: ${detail.name} remains under SMART scope rather than native license gate`, async () => {
      const f = fixture('DOCTOR', true);
      const principal = authType === 'patient'
        ? { accountId: 'synthetic-patient', role: 'PATIENT', sessionId: 'smart-patient' }
        : { accountId: 'synthetic-system', role: 'SUPPORT', sessionId: 'smart-system' };
      const smartContext = { principal, authorizationType: authType, clientId: 'synthetic-smart-client' };
      const scopes = [];
      const auth = { validateAccessToken: async () => { throw new nestCommon.UnauthorizedException('native token invalid'); } };
      const smart = {
        validateAccessToken: async () => smartContext,
        assertFhirAccess: async (ctx, req) => { scopes.push({ ctx, req }); },
      };
      const guard = new ApiAccessGuard(new Reflector(), auth, { write: async (event) => f.calls.audits.push(event) }, f.credentials, smart);
      const { context, request } = realRouteContext(detail, f);
      assert.equal(await guard.canActivate(context), true);
      assert.equal(request.principal, principal);
      assert.equal(request.smartContext, smartContext);
      assert.deepEqual(scopes, [{ ctx: smartContext, req: { resourceType: detail.resource, interaction: 'r' } }]);
      assert.deepEqual(f.calls.lookups, [], 'SMART tokens must not trigger native provider credential lookup');
      assert.deepEqual(f.calls.audits, []);
    });
    test(`SMART ${authType}: ${detail.name} rejects insufficient SMART scope`, async () => {
      const f = fixture('DOCTOR', false);
      const principal = authType === 'patient'
        ? { accountId: 'synthetic-patient', role: 'PATIENT', sessionId: 'smart-patient' }
        : { accountId: 'synthetic-system', role: 'SUPPORT', sessionId: 'smart-system' };
      const smartContext = { principal, authorizationType: authType, clientId: 'synthetic-smart-client' };
      const auth = { validateAccessToken: async () => { throw new nestCommon.UnauthorizedException('native token invalid'); } };
      const smart = {
        validateAccessToken: async () => smartContext,
        assertFhirAccess: async () => { throw new nestCommon.ForbiddenException('SMART scope denied'); },
      };
      const guard = new ApiAccessGuard(new Reflector(), auth, { write: async () => {} }, f.credentials, smart);
      const { context } = realRouteContext(detail, f);
      await assert.rejects(guard.canActivate(context), (error) => error?.getStatus?.() === 403);
      assert.deepEqual(f.calls.lookups, []);
    });
  }
}
