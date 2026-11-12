// CarePoint V4 A4 Task 5 — Observation G1 source-loaded BEHAVIORAL test DRAFT.
// TEST-ONLY, UNEXECUTED, no RED/GREEN/PASS status. Stage ONLY into the approved
// VPS isolated worktree under services/api/scripts/ after read-only source,
// dependency, runtime, test SHA and CPU/load admission checks. Never run locally.
// This loads actual registered ApiAccessGuard/FhirController Nest metadata,
// unchanged identity role logic, credential validity/governance and SMART token
// validation/scope logic. The authentication transport, Prisma/Redis fixtures,
// audit sink and time-bounded synthetic credentials are the controlled seams.
// G1 proves a pre-retrieval authorization decision, NOT clinical object ACL,
// controller execution, FHIR HTTP OperationOutcome or protected data disclosure.
// G2 needs a separate real Nest HTTP/canonical-service test.
//
// Read-only vps-limited snapshot (2026-11-11 ~18:25 UTC): tracked-clean
// /home/mcpobserver/workspaces/CarePoint-V4 HEAD
// c0cbd542882038e17be2cd075f92df1b515450a2. No VPS mutations.
// This baseline-digest-locked artifact is RED-only: changed production source
// requires a separately approved trusted-manifest GREEN harness, not a magic
// environment override, direct test edit to force PASS, or accepted hash drift.
// Import/fixture/runtime/digest failures are TEST_BLOCKED, not security RED.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';

assert.equal(process.versions.node, '22.11.0', 'TEST_BLOCKED: pinned Node 22.11.0 required');
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(apiRoot, '../..');
const inspected = Object.freeze({
  'services/api/src/modules/fhir/fhir.module.ts': '95a9616d1254092f57a013155b478217865a01071bf318bab89295e9b84223e8',
  'services/api/src/security/api-security.module.ts': '808988fe06dc0c692b0a974df74eb3632ce9b878d97ea414c8318d4b9ac73cf5',
  'services/api/src/security/provider-operational-credential.service.ts': '25a4598284feeca6b18df1e35545d7ce8e1df6bc734f58340e0c8f5e92fd19a1',
  'services/api/src/security/provider-credential-validity.ts': 'b32435c2fbf5a06d75544d0f38c74b41ffeed4f790fcc96487e67bb436aa42df',
  'services/api/src/security/smart-token.service.ts': 'af7056f9b923cf74ce17c909878509502906ccb90d96a8ead5657e7600d12c7d',
  'packages/identity/src/authorization.ts': '65e2590633177cc3020fd935362290a50b8033b9b162653f5f5da6553518fd39',
});
const hash = (value) => createHash('sha256').update(value).digest('hex');
function source(relative) {
  assert.ok(Object.hasOwn(inspected, relative), `TEST_BLOCKED: unreviewed source ${relative}`);
  const bytes = readFileSync(path.join(repoRoot, relative));
  assert.equal(hash(bytes), inspected[relative], `TEST_BLOCKED: baseline source digest changed: ${relative}`);
  return bytes.toString('utf8');
}
for (const relative of Object.keys(inspected)) source(relative);

const dependencyRoot = path.resolve(process.env.CP_TEST_DEPENDENCY_ROOT || apiRoot);
const apiRequire = createRequire(path.join(dependencyRoot, 'package.json'));
const ts = apiRequire('typescript');
assert.equal(ts.version, '5.9.3', 'TEST_BLOCKED: pinned TypeScript 5.9.3 required');
apiRequire('reflect-metadata');
const nest = apiRequire('@nestjs/common');
const { APP_GUARD, APP_FILTER, Reflector } = apiRequire('@nestjs/core');
const tsconfig = ts.readConfigFile(path.join(apiRoot, 'tsconfig.json'), ts.sys.readFile);
assert.equal(tsconfig.error, undefined, 'TEST_BLOCKED: API tsconfig missing');
const parsed = ts.parseJsonConfigFileContent(tsconfig.config, ts.sys, apiRoot);
assert.deepEqual(parsed.errors, [], 'TEST_BLOCKED: API tsconfig diagnostics');
const compilerOptions = parsed.options;
assert.equal(compilerOptions.module, ts.ModuleKind.CommonJS);
assert.equal(compilerOptions.moduleResolution, ts.ModuleResolutionKind.Node10);
assert.equal(compilerOptions.target, ts.ScriptTarget.ES2022);
assert.equal(compilerOptions.experimentalDecorators, true);
assert.equal(compilerOptions.emitDecoratorMetadata, true);

function closed(specifier, exports) {
  const object = Object.freeze({ ...exports });
  return new Proxy(object, { get(target, key, receiver) {
    if (typeof key === 'string' && !Object.hasOwn(target, key)) {
      throw new Error(`TEST_BLOCKED: unexpected import ${specifier}.${key}`);
    }
    return Reflect.get(target, key, receiver);
  } });
}
function inert(name) { return closed(name, {}); }
function stubClass(name) { return { [name]: class {} }[name]; }
function loadSource(relative, imports, expectedExports) {
  const filename = path.join(repoRoot, relative);
  const output = ts.transpileModule(source(relative), {
    fileName: filename, reportDiagnostics: true, compilerOptions: { ...compilerOptions, rootDir: repoRoot },
  });
  const errors = (output.diagnostics || [])
    .filter((d) => d.category === ts.DiagnosticCategory.Error)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
  assert.deepEqual(errors, [], `TEST_BLOCKED: transpilation of ${relative}`);
  const mod = { exports: {} };
  const requireAllowlisted = (specifier) => {
    assert.ok(Object.hasOwn(imports, specifier),
      `TEST_BLOCKED: unexpected runtime import ${relative}: ${specifier}`);
    return imports[specifier];
  };
  vm.runInThisContext(`(function(require, module, exports) {\n${output.outputText}\n})`,
    { filename })(requireAllowlisted, mod, mod.exports);
  assert.deepEqual(Object.keys(mod.exports).sort(), [...expectedExports].sort(),
    `TEST_BLOCKED: unexpected real exports ${relative}`);
  return mod.exports;
}

const identity = loadSource('packages/identity/src/authorization.ts', {}, [
  'Permissions', 'roleHasPermission', 'principalHasAnyPermission',
  'canActOnAccount', 'canOwnOnboarding',
]);
const validity = loadSource('services/api/src/security/provider-credential-validity.ts', {}, [
  'credentialIsCurrent', 'missingCurrentCredentialTypes', 'jsonStringArray',
]);
const RECORD = Object.freeze(['PATIENT_READ_CLINICAL_RECORD', 'CLINICAL_RECORD_READ']);
const ORDER = Object.freeze(['PATIENT_READ_CLINICAL_ORDERS', 'CLINICAL_ORDER_READ']);
const branches = Object.freeze([
  { key: 'encounter', ref: 'Encounter/E1', id: 'E1', tuple: RECORD, opposite: ORDER },
  { key: 'based-on', ref: 'ServiceRequest/O1', id: 'O1', tuple: ORDER, opposite: RECORD },
]);

// Transparent call-through observation of the REAL role evaluator. No invented
// principal.permissions field is read. Only specially labeled G1-06/07 fixture
// frames replace the evaluator's answer to model capabilities unavailable from
// actual roles; governance still consults the unchanged real roleHasPermission.
const grantFrames = new Map();
const identityImports = closed('@carepoint/identity', {
  principalHasAnyPermission: (principal, permissions) => {
    const frame = grantFrames.get(principal.sessionId);
    assert.ok(frame, 'TEST_BLOCKED: principal not registered for grant tracing');
    frame.calls.push([...permissions]);
    const realDecision = identity.principalHasAnyPermission(principal, permissions);
    if (!frame.constrained) return realDecision;
    // Test-only constrained grants: not an actual DOCTOR/OTHER_PROVIDER role.
    return permissions.some((permission) => frame.constrained.has(permission));
  },
  roleHasPermission: identity.roleHasPermission,
});
const DatabaseAuditService = stubClass('DatabaseAuditService');
const PrismaService = stubClass('PrismaService');
const PrismaModule = stubClass('PrismaModule');
const prismaImport = closed('PrismaModule', { PrismaService, PrismaModule });
const auditImport = closed('AuditService', { DatabaseAuditService });
const { ProviderOperationalCredentialService } = loadSource(
  'services/api/src/security/provider-operational-credential.service.ts', {
    '@nestjs/common': nest,
    '@carepoint/identity': identityImports,
    '../infrastructure/prisma/prisma.module': prismaImport,
    '../infrastructure/audit/audit.service': auditImport,
    './provider-credential-validity': closed('validity', {
      jsonStringArray: validity.jsonStringArray,
      missingCurrentCredentialTypes: validity.missingCurrentCredentialTypes,
    }),
  }, ['ProviderOperationalCredentialService']);
const security = loadSource('services/api/src/security/api-security.module.ts', {
  '@nestjs/common': nest,
  '@nestjs/core': closed('@nestjs/core', { APP_FILTER, APP_GUARD, Reflector }),
  '@carepoint/identity': identityImports,
  '../infrastructure/audit/audit.service': auditImport,
  '../infrastructure/prisma/prisma-conflict.filter': closed('filter', {
    PrismaKnownRequestFilter: stubClass('PrismaKnownRequestFilter'),
  }),
  '../infrastructure/prisma/prisma.module': prismaImport,
  '../infrastructure/release/private-pilot-infrastructure-profile': closed('pilot', {
    isolatedSyntheticPrivatePilotActive: () => false,
  }),
  '../infrastructure/security/mfa-envelope.service': closed('mfa', {
    MfaEnvelopeService: stubClass('MfaEnvelopeService'),
  }),
  './persistent-auth.service': closed('native-auth', {
    PersistentAuthService: stubClass('PersistentAuthService'),
  }),
  './provider-operational-credential.service': closed('credentials', {
    ProviderOperationalCredentialService,
  }),
  './smart-configuration.service': closed('smart-config', {
    SmartConfigurationService: stubClass('SmartConfigurationService'),
  }),
  './smart-token.service': closed('smart-service', {
    SmartTokenService: stubClass('SmartTokenService'),
  }),
}, [
  'ApiSecurityModule', 'smartSecurityRuntimeEnabled', 'Public', 'RequirePermissions',
  'RequireSmartFhirAccess', 'RequireSmartSystemFhirOperation', 'RequireFhirObservationSearchAccess', 'CurrentPrincipal', 'CurrentSmartContext',
]);
const moduleImports = {
  '@nestjs/common': nest,
  '../../infrastructure/redis/redis-security.module': closed('redis-module', {
    DistributedRateLimitService: stubClass('DistributedRateLimitService'),
  }),
  '../../security/api-security.module': closed('security-decorators', {
    CurrentPrincipal: security.CurrentPrincipal, CurrentSmartContext: security.CurrentSmartContext,
    Public: security.Public, RequirePermissions: security.RequirePermissions,
    RequireFhirObservationSearchAccess: security.RequireFhirObservationSearchAccess,
    RequireSmartFhirAccess: security.RequireSmartFhirAccess,
    RequireSmartSystemFhirOperation: security.RequireSmartSystemFhirOperation,
  }),
  '../clinical/clinical.module': closed('clinical-module', { ClinicalModule: stubClass('ClinicalModule') }),
  '../documents/documents.module': closed('documents-module', { DocumentsModule: stubClass('DocumentsModule') }),
  '../orders/orders.module': closed('orders-module', { OrdersModule: stubClass('OrdersModule') }),
  './fhir-bulk-export-job-store.service': closed('bulk-store', {
    FhirBulkExportJobStoreService: stubClass('FhirBulkExportJobStoreService'),
  }),
  './fhir-bulk-export.service': closed('bulk', { FhirBulkExportService: stubClass('FhirBulkExportService') }),
  './fhir-bulk-export-storage.service': closed('bulk-storage', {
    FhirBulkExportStorageService: stubClass('FhirBulkExportStorageService'),
  }),
  './fhir-clinical-bulk.service': closed('clinical-bulk', {
    FhirClinicalBulkService: stubClass('FhirClinicalBulkService'),
  }),
  './fhir-documents.service': closed('fhir-docs', { FhirDocumentsService: stubClass('FhirDocumentsService') }),
  './fhir-durable-bulk-export.service': closed('durable-bulk', {
    FhirDurableBulkExportService: stubClass('FhirDurableBulkExportService'),
  }),
  './fhir-search.service': closed('fhir-search', { FhirSearchService: stubClass('FhirSearchService') }),
  './fhir-search-support.service': closed('search-support', {
    FhirSearchSupportService: stubClass('FhirSearchSupportService'),
  }),
  './fhir-smart-capability.service': closed('capabilities', {
    FhirSmartCapabilityService: stubClass('FhirSmartCapabilityService'),
  }),
  './fhir-system.service': closed('fhir-system', { FhirSystemService: stubClass('FhirSystemService') }),
  './fhir.service': closed('fhir-service', { FhirService: stubClass('FhirService') }),
};
const { FhirModule } = loadSource('services/api/src/modules/fhir/fhir.module.ts',
  moduleImports, ['FhirModule']);
const providers = Reflect.getMetadata('providers', security.ApiSecurityModule);
assert.ok(Array.isArray(providers), 'TEST_BLOCKED: ApiSecurityModule providers not registered');
const appGuards = providers.filter((p) => p?.provide === APP_GUARD);
assert.equal(appGuards.length, 1, 'TEST_BLOCKED: require one genuine APP_GUARD');
const ApiAccessGuard = appGuards[0].useClass;
assert.equal(ApiAccessGuard.name, 'ApiAccessGuard');
const controllers = Reflect.getMetadata('controllers', FhirModule);
assert.ok(Array.isArray(controllers), 'TEST_BLOCKED: FhirModule controllers not registered');
const matching = controllers.filter((c) => c.name === 'FhirController');
assert.equal(matching.length, 1, 'TEST_BLOCKED: require one registered FhirController');
const FhirController = matching[0];
assert.equal(Reflect.getMetadata('path', FhirController), 'fhir/R4');
const handler = FhirController.prototype.observations;
assert.equal(typeof handler, 'function', 'TEST_BLOCKED: registered Observation handler missing');
assert.equal(Reflect.getMetadata('path', handler), 'Observation');
assert.equal(Reflect.getMetadata('method', handler), nest.RequestMethod.GET);
assert.deepEqual(Reflect.getMetadata('carepoint:smart-fhir-access', handler),
  { resourceType: 'Observation', interaction: 's' });
assert.equal(new Reflector().getAllAndOverride('carepoint:public-route', [handler, FhirController]),
  undefined);

// Verify the actual native decorator's metadata semantics against a separate
// synthetic probe; the REAL Observation handler and class remain untouched.
const probe = function probe() {};
security.RequirePermissions(...RECORD)({ probe }, 'probe', { value: probe });
assert.deepEqual(Reflect.getMetadata('carepoint:required-permissions', probe), [...RECORD]);
for (const role of ['DOCTOR', 'OTHER_PROVIDER', 'PATIENT']) {
  for (const branch of branches) {
    assert.equal(identity.principalHasAnyPermission({ accountId: 'role-check', role }, branch.tuple), true,
      `TEST_BLOCKED: ${role} real grants must include ${branch.key}`);
  }
}
for (const branch of branches) {
  assert.equal(identity.principalHasAnyPermission({ accountId: 'support', role: 'SUPPORT' }, branch.tuple), false,
    'TEST_BLOCKED: SUPPORT real grants must not include clinical read');
}

const { SmartTokenService } = loadSource('services/api/src/security/smart-token.service.ts', {
  '@nestjs/common': nest,
  '@carepoint/identity': closed('smart-identity', { tokenHash: hash }),
  '../infrastructure/prisma/prisma.module': prismaImport,
  '../infrastructure/audit/audit.service': auditImport,
  '../infrastructure/redis/redis-security.module': closed('smart-redis', {
    RedisSecurityService: stubClass('RedisSecurityService'),
  }),
  './smart-configuration.service': closed('smart-config', {
    SmartConfigurationService: stubClass('SmartConfigurationService'),
  }),
}, ['SmartTokenService']);

let fixtureSerial = 0;
function fixture(role, { expired = false, constrained = null, nativeError = null,
  smartScope = null, smartStored = true } = {}) {
  const sequence = ++fixtureSerial;
  const credentialType = role === 'DOCTOR' ? 'medical-license' : 'professional-license';
  const principal = Object.freeze({ accountId: `native-${role.toLowerCase()}-${sequence}`,
    role, sessionId: `native-session-${sequence}` });
  const providerId = `provider-${sequence}`;
  const calls = { native: [], smartValidate: [], scope: [], grants: [], credentials: [],
    providers: [], users: [], redis: [], audits: [] };
  const frame = { calls: calls.grants, constrained: constrained && new Set(constrained) };
  grantFrames.set(principal.sessionId, frame);
  const provider = {
    id: providerId, class: role, status: 'ACTIVE',
    otherProviderProfile: role === 'OTHER_PROVIDER'
      ? { category: { active: true, requiredCredentialTypes: ['professional-license'] } } : null,
    // Nonempty VERIFIED, sole required credential: NODE_ENV=test exemption is
    // inapplicable; expiry changes ONE controlled factor only.
    credentials: [{ type: credentialType, status: 'VERIFIED',
      validFrom: new Date('2020-01-01T00:00:00.000Z'),
      validUntil: new Date(expired ? '2021-01-01T00:00:00.000Z' : '2100-01-01T00:00:00.000Z') }],
  };
  const prisma = closed('controlled-credential-prisma', {
    provider: closed('provider-model', { findUnique: async (query) => {
      calls.providers.push(query);
      assert.deepEqual(query, { where: { userId: principal.accountId },
        include: { credentials: true, otherProviderProfile: { include: { category: true } } } },
      'TEST_BLOCKED: provider operational lookup changed');
      return provider;
    } }),
  });
  const audit = closed('controlled-audit', { write: async (event) => { calls.audits.push(event); } });
  const credentialService = new ProviderOperationalCredentialService(prisma, audit);
  const realCredentialCheck = credentialService.assertAccess.bind(credentialService);
  credentialService.assertAccess = async (...args) => {
    calls.credentials.push(args);
    return realCredentialCheck(...args);
  };
  const native = closed('controlled-native-token-transport', {
    validateAccessToken: async (token) => {
      calls.native.push(token);
      if (nativeError) throw nativeError;
      return principal;
    },
  });
  let smartContext = null;
  let smart = closed('unused-smart-transport', {
    validateAccessToken: async (token) => {
      calls.smartValidate.push(token);
      throw new Error('TEST_BLOCKED: native success must not try SMART token validation');
    },
    assertFhirAccess: async (...args) => {
      calls.scope.push(args);
      throw new Error('TEST_BLOCKED: native success must not enforce SMART scope');
    },
  });
  if (smartScope !== null) {
    const bearer = 'synthetic-token';
    const tokenId = `smart-token-${sequence}`;
    const patientId = `patient-profile-${sequence}`;
    const accountId = `smart-patient-${sequence}`;
    const smartPrincipal = Object.freeze({ accountId, role: 'PATIENT', sessionId: tokenId });
    grantFrames.set(tokenId, { calls: calls.grants, constrained: null });
    const storedToken = JSON.stringify({ tokenKind: 'patient', tokenId,
      clientId: 'synthetic-smart-client', userId: accountId, patientId,
      scopes: [smartScope], expiresAt: '2100-01-01T00:00:00.000Z' });
    const realSmart = new SmartTokenService(
      closed('controlled-redis', {
        getEphemeral: async (key) => {
          calls.redis.push(key);
          assert.equal(key, `carepoint:smart:token:${hash(bearer)}`,
            'TEST_BLOCKED: real SMART token key must match controlled bearer');
          return smartStored ? storedToken : null;
        },
        deleteEphemeral: async () => { throw new Error('TEST_BLOCKED: no token deletion expected'); },
      }),
      closed('controlled-smart-prisma', {
        user: closed('user-model', { findUnique: async (query) => {
          calls.users.push(query);
          assert.deepEqual(query, { where: { id: accountId },
            select: { id: true, role: true, status: true, patientProfile: { select: { id: true } } } },
          'TEST_BLOCKED: real SMART user/profile validation lookup changed');
          return { id: accountId, role: 'PATIENT', status: 'ACTIVE',
            patientProfile: { id: patientId } };
        } }),
      }), audit, inert('unused SMART backend-client config'));
    smart = closed('transparent-real-SMART', {
      validateAccessToken: async (token) => {
        calls.smartValidate.push(token);
        smartContext = await realSmart.validateAccessToken(token);
        assert.deepEqual(smartContext.principal, smartPrincipal);
        return smartContext;
      },
      assertFhirAccess: async (...args) => {
        calls.scope.push(args);
        return realSmart.assertFhirAccess(...args);
      },
    });
  }
  const guard = new ApiAccessGuard(new Reflector(), native, audit, credentialService, smart);
  return { role, principal, provider, providerId, credentialType, calls, guard, audit,
    credentialService, get smartContext() { return smartContext; } };
}

function route(branch, { queryValue = branch.ref, rawUrl = null, extra = {},
  authorization = 'Bearer synthetic-token' } = {}) {
  const url = rawUrl || `/fhir/R4/Observation?${branch.key}=${encodeURIComponent(queryValue)}`;
  const request = { headers: { authorization }, method: 'GET', url, originalUrl: url,
    query: { [branch.key]: queryValue, ...extra } };
  const context = { getHandler: () => handler, getClass: () => FhirController,
    switchToHttp: () => ({ getRequest: () => request }) };
  return { request, context, url };
}
const is403 = (error) => error instanceof nest.ForbiddenException && error.getStatus() === 403;
const is400 = (error) => error instanceof nest.BadRequestException && error.getStatus() === 400;
const is401 = (error) => error instanceof nest.UnauthorizedException && error.getStatus() === 401;
function exactPair(f, branch, expectedCalls = 1) {
  assert.deepEqual(f.calls.grants, Array.from({ length: expectedCalls }, () => [...branch.tuple]),
    `A4 SECURITY RED: real role evaluator must receive ONLY ${branch.key}'s pair, not []/four-permission OR`);
}
function exactGovernance(f, branch, url) {
  assert.deepEqual(f.calls.credentials, [[f.principal, [...branch.tuple], url]],
    `A4 SECURITY RED: real credential governance must receive ONLY ${branch.key}'s pair`);
}
function providerLookup(f) {
  assert.deepEqual(f.calls.providers, [{ where: { userId: f.principal.accountId },
    include: { credentials: true, otherProviderProfile: { include: { category: true } } } }],
  'A4 SECURITY RED: missing real provider-governance lookup');
}
function expiryAudit(f, url) {
  assert.deepEqual(f.calls.audits, [{ actorId: f.principal.accountId,
    action: 'PROVIDER_OPERATIONAL_ACCESS_DENIED', objectType: 'PROVIDER', objectId: f.providerId,
    purpose: 'PROVIDER_GOVERNANCE', result: 'DENIED',
    metadata: { role: f.role, reason: 'REQUIRED_CREDENTIAL_NOT_CURRENT', route: url,
      missingCredentialTypes: [f.credentialType] } }]);
}
async function deny403(f, r) {
  let allowed;
  try { allowed = await f.guard.canActivate(r.context); }
  catch (error) { assert.ok(is403(error), 'A4 SECURITY RED: expected real 403, got ' + error); return; }
  assert.equal(allowed, false, 'A4 SECURITY RED: real guard admitted a forbidden principal');
}

// Prerequisites: real role semantics and real current/expired credential check
// are both positive controls, independently of missing Observation metadata.
for (const role of ['DOCTOR', 'OTHER_PROVIDER']) {
  for (const branch of branches) {
    test(`PREREQUISITE ${role}/${branch.key} direct real governance: current vs expired`, async () => {
      const current = fixture(role);
      await current.credentialService.assertAccess(current.principal, branch.tuple, '/direct');
      providerLookup(current);
      assert.deepEqual(current.calls.audits, []);
      const expired = fixture(role, { expired: true });
      await assert.rejects(expired.credentialService.assertAccess(expired.principal, branch.tuple, '/direct'), is403);
      providerLookup(expired);
      expiryAudit(expired, '/direct');
    });
  }
}

// The same two baseline-characterization scenarios must now verify the
// corrected secure outcome: expired providers are denied under exact branch
// permissions, and no SMART fallback is attempted.
for (const branch of branches) {
  test(`GREEN CHARACTERIZATION ${branch.key}: expired DOCTOR blocked by selected governance`, async () => {
    const f = fixture('DOCTOR', { expired: true });
    const r = route(branch);
    await deny403(f,r);
    exactPair(f,branch);
    exactGovernance(f,branch,r.url);
    providerLookup(f);
    expiryAudit(f,r.url);
    assert.deepEqual(f.calls.smartValidate, []);
  });
}

for (const branch of branches) {
  for (const role of ['DOCTOR', 'OTHER_PROVIDER']) {
    test(`G1-01/03 ${role} ${branch.key}: native current credential/role exact selected pair`, async () => {
      const f = fixture(role);
      const r = route(branch);
      assert.equal(await f.guard.canActivate(r.context), true);
      assert.equal(r.request.principal, f.principal);
      assert.deepEqual(f.calls.native, ['synthetic-token']);
      assert.deepEqual(f.calls.smartValidate, []);
      assert.deepEqual(f.calls.scope, []);
      exactPair(f, branch);
      exactGovernance(f, branch, r.url);
      providerLookup(f);
      assert.deepEqual(f.calls.audits, []);
    });
    test(`G1-02/03 ${role} ${branch.key}: sole VERIFIED required license expired denies`, async () => {
      const f = fixture(role, { expired: true });
      const r = route(branch);
      await deny403(f, r);
      exactPair(f, branch);
      exactGovernance(f, branch, r.url);
      providerLookup(f);
      expiryAudit(f, r.url);
      assert.deepEqual(f.calls.smartValidate, []);
    });
  }

  test(`G1-04 PATIENT ${branch.key}: native patient role, no provider lookup`, async () => {
    const f = fixture('PATIENT');
    const r = route(branch);
    assert.equal(await f.guard.canActivate(r.context), true);
    exactPair(f, branch);
    assert.deepEqual(f.calls.credentials, [[f.principal, [...branch.tuple], r.url]]);
    assert.deepEqual(f.calls.providers, []);
    assert.deepEqual(f.calls.smartValidate, []);
  });
  test(`G1-05 SUPPORT ${branch.key}: real role lacks both native grants`, async () => {
    const f = fixture('SUPPORT');
    const r = route(branch);
    await deny403(f, r);
    exactPair(f, branch);
    assert.deepEqual(f.calls.providers, []);
    assert.deepEqual(f.calls.credentials, []);
    assert.deepEqual(f.calls.audits, [{ actorId: f.principal.accountId,
      action: 'AUTHORIZATION_DENIED', objectType: 'API_ROUTE', objectId: r.url,
      result: 'DENIED', metadata: { method: 'GET', role: 'SUPPORT',
        requiredPermissions: [...branch.tuple], smartClientId: null,
        smartAuthorizationType: null } }]);
  });

  test(`G1-06 ${branch.key}: TEST-ONLY opposite-branch-only evaluator denies`, async () => {
    const f = fixture('DOCTOR', { constrained: branch.opposite });
    const r = route(branch);
    assert.equal(identity.principalHasAnyPermission(f.principal, branch.tuple), true,
      'Real DOCTOR holds both grants; this is NOT a real-role denial');
    await deny403(f, r);
    exactPair(f, branch);
    assert.deepEqual(f.calls.credentials, []);
    assert.deepEqual(f.calls.providers, []);
  });
  test(`G1-07 ${branch.key}: TEST-ONLY matching-branch-only evaluator permits`, async () => {
    const f = fixture('OTHER_PROVIDER', { constrained: branch.tuple });
    const r = route(branch);
    assert.equal(await f.guard.canActivate(r.context), true);
    exactPair(f, branch);
    exactGovernance(f, branch, r.url);
    providerLookup(f);
  });

  test(`G1-08 ${branch.key}: accepted native SUPPORT with SMART-looking fields does not fall back`, async () => {
    const f = fixture('SUPPORT');
    const r = route(branch, { extra: { scope: 'patient/Observation.s' } });
    r.request.headers['x-smart-scope'] = 'patient/Observation.s';
    await deny403(f, r);
    exactPair(f, branch);
    assert.deepEqual(f.calls.native, ['synthetic-token']);
    assert.deepEqual(f.calls.smartValidate, []);
    assert.deepEqual(f.calls.scope, []);
  });

  test(`G1-09 ${branch.key}: native 401 -> real SMART patient token and search scope allow`, async () => {
    const f = fixture('PATIENT', {
      nativeError: new nest.UnauthorizedException('Native token unrecognized'),
      smartScope: 'patient/Observation.s',
    });
    const r = route(branch);
    assert.equal(await f.guard.canActivate(r.context), true);
    assert.deepEqual(f.calls.native, ['synthetic-token']);
    assert.deepEqual(f.calls.smartValidate, ['synthetic-token']);
    assert.equal(f.calls.users.length, 1, 'Real SMART validation must bind ACTIVE PATIENT profile');
    assert.equal(f.calls.redis.length, 1);
    assert.equal(r.request.principal, f.smartContext.principal);
    assert.equal(r.request.smartContext, f.smartContext);
    assert.deepEqual(f.calls.scope, [[f.smartContext,
      { resourceType: 'Observation', interaction: 's' }, r.url]]);
    exactPair(f, branch);
    assert.deepEqual(f.calls.credentials, [[f.smartContext.principal, [...branch.tuple], r.url]]);
    assert.deepEqual(f.calls.providers, [], 'SMART PATIENT must not require provider credentials');
    assert.deepEqual(f.calls.audits, []);
    // Canonical self-ownership is G2. This G1 case proves real token/profile/scope gating only.
  });

  for (const badScope of ['patient/Encounter.s', 'patient/Observation.r']) {
    test(`G1-11 ${branch.key}: real SMART scope rejects ${badScope}`, async () => {
      const f = fixture('PATIENT', {
        nativeError: new nest.UnauthorizedException('Native token unrecognized'),
        smartScope: badScope,
      });
      const r = route(branch);
      await deny403(f, r);
      assert.equal(f.calls.users.length, 1);
      assert.deepEqual(f.calls.grants, [], 'Wrong SMART scope must deny before native role gate');
      assert.deepEqual(f.calls.credentials, []);
      assert.deepEqual(f.calls.providers, []);
      assert.deepEqual(f.calls.audits.map((a) => a.action), ['SMART_SCOPE_DENIED']);
    });
  }

  test(`G1-10 ${branch.key}: native non-401 error propagates without SMART fallback`, async () => {
    const original = new Error('Synthetic native auth backend failure');
    const f = fixture('DOCTOR', { nativeError: original, smartScope: 'patient/Observation.s' });
    const r = route(branch);
    await assert.rejects(f.guard.canActivate(r.context), (error) => error === original);
    assert.deepEqual(f.calls.smartValidate, []);
    assert.deepEqual(f.calls.scope, []);
    assert.deepEqual(f.calls.grants, []);
    assert.deepEqual(f.calls.credentials, []);
  });

  for (const authorization of [undefined, 'Bearer ', 'Basic synthetic-token']) {
    test(`G1-12 ${branch.key}: malformed/missing bearer ${String(authorization)} -> 401`, async () => {
      const f = fixture('PATIENT');
      const r = route(branch, { authorization });
      r.request.headers.authorization = authorization;
      await assert.rejects(f.guard.canActivate(r.context), is401);
      assert.deepEqual(f.calls.native, []);
      assert.deepEqual(f.calls.smartValidate, []);
      assert.deepEqual(f.calls.grants, []);
    });
  }
  test(`G1-12 ${branch.key}: neither authenticator accepts actual bearer -> 401`, async () => {
    const f = fixture('PATIENT', {
      nativeError: new nest.UnauthorizedException('Native unrecognized'),
      smartScope: 'patient/Observation.s', smartStored: false,
    });
    const r = route(branch);
    await assert.rejects(f.guard.canActivate(r.context), is401);
    assert.deepEqual(f.calls.native, ['synthetic-token']);
    assert.deepEqual(f.calls.smartValidate, ['synthetic-token']);
    assert.deepEqual(f.calls.grants, []);
  });
  test(`G1-12 ${branch.key}: missing bearer outranks malformed selector -> 401`, async () => {
    const f = fixture('DOCTOR');
    const r = route(branch, { rawUrl: '/fhir/R4/Observation?encounter=E1&based-on=O1' });
    r.request.query = { encounter: 'E1', 'based-on': 'O1' };
    r.request.headers.authorization = undefined;
    await assert.rejects(f.guard.canActivate(r.context), is401);
    assert.deepEqual(f.calls.native, []);
    assert.deepEqual(f.calls.grants, []);
    assert.deepEqual(f.calls.credentials, []);
  });
}

// G1-13 contract: raw key occurrence count and one strict normalized selector
// must be resolved BEFORE handler retrieval. These are intended future 400
// results; current guard ignores them. Real FHIR HTTP adapter/parser semantics
// and exact OperationOutcome must be separately tested in G2. No TypeError is
// counted as a valid 400. Every invalid case has an otherwise valid principal.
const invalid = [
  { name: 'missing selector', url: '/fhir/R4/Observation', query: {} },
  { name: 'empty', url: '/fhir/R4/Observation?encounter=', query: { encounter: '' } },
  { name: 'whitespace only', url: '/fhir/R4/Observation?encounter=%20%20',
    query: { encounter: '  ' } },
  { name: 'both even empty second', url: '/fhir/R4/Observation?encounter=E1&based-on=',
    query: { encounter: 'E1', 'based-on': '' } },
  { name: 'both inverse', url: '/fhir/R4/Observation?based-on=O1&encounter=',
    query: { encounter: '', 'based-on': 'O1' } },
  { name: 'duplicate same key', url: '/fhir/R4/Observation?encounter=E1&encounter=E1',
    query: { encounter: ['E1', 'E1'] } },
  { name: 'duplicate based-on', url: '/fhir/R4/Observation?based-on=O1&based-on=O2',
    query: { 'based-on': ['O1', 'O2'] } },
  { name: 'encoded duplicate key', url: '/fhir/R4/Observation?encounter=E1&%65ncounter=E1',
    query: { encounter: ['E1', 'E1'] } },
  { name: 'array', url: '/fhir/R4/Observation?encounter=E1&encounter=E2',
    query: { encounter: ['E1', 'E2'] } },
  { name: 'object', url: '/fhir/R4/Observation?encounter[id]=E1',
    query: { encounter: { id: 'E1' } } },
  { name: 'null parsed selector', url: '/fhir/R4/Observation?encounter',
    query: { encounter: null } },
  { name: 'number parsed selector', url: '/fhir/R4/Observation?encounter=1',
    query: { encounter: 1 } },
  { name: 'boolean parsed selector', url: '/fhir/R4/Observation?encounter=true',
    query: { encounter: true } },
  { name: 'bracket alongside valid', url: '/fhir/R4/Observation?encounter=E1&encounter[]=E2',
    query: { encounter: 'E1', 'encounter[]': 'E2' } },
  { name: 'wrong reference', url: '/fhir/R4/Observation?encounter=ServiceRequest%2FE1',
    query: { encounter: 'ServiceRequest/E1' } },
  { name: 'wrong prefix case', url: '/fhir/R4/Observation?encounter=encounter%2FE1',
    query: { encounter: 'encounter/E1' } },
  { name: 'multiple slashes', url: '/fhir/R4/Observation?encounter=Encounter%2FE1%2Fextra',
    query: { encounter: 'Encounter/E1/extra' } },
  { name: 'absolute URL', url: '/fhir/R4/Observation?encounter=https%3A%2F%2Fexample.test%2FEncounter%2FE1',
    query: { encounter: 'https://example.test/Encounter/E1' } },
  { name: 'double encoded slash', url: '/fhir/R4/Observation?encounter=Encounter%252FE1',
    query: { encounter: 'Encounter%2FE1' } },
  { name: 'comma list', url: '/fhir/R4/Observation?encounter=E1%2CE2',
    query: { encounter: 'E1,E2' } },
  { name: 'overlength ID', url: '/fhir/R4/Observation?encounter=' + 'A'.repeat(65),
    query: { encounter: 'A'.repeat(65) } },
  { name: 'embedded query suffix', url: '/fhir/R4/Observation?encounter=Encounter%2FE1%3Ffoo%3D1',
    query: { encounter: 'Encounter/E1?foo=1' } },
  { name: 'empty prefixed ID', url: '/fhir/R4/Observation?based-on=ServiceRequest%2F',
    query: { 'based-on': 'ServiceRequest/' } },
];
for (const bad of invalid) {
  for (const authPath of ['native', 'smart']) {
    test(`G1-13 ${authPath}: ${bad.name} -> real 400 before retrieval`, async () => {
      const f = fixture(authPath === 'native' ? 'DOCTOR' : 'PATIENT', authPath === 'native'
        ? {} : { nativeError: new nest.UnauthorizedException('Native unrecognized'),
          smartScope: 'patient/Observation.s' });
      const r = route(branches[0], { rawUrl: bad.url });
      r.request.query = bad.query;
      await assert.rejects(f.guard.canActivate(r.context), is400,
        'A4 SECURITY RED: malformed authenticated selector must throw deliberate BadRequestException');
      assert.deepEqual(f.calls.grants, [], 'Invalid selector must deny before role evaluation');
      assert.deepEqual(f.calls.credentials, [], 'Invalid selector must deny before credential governance');
      assert.deepEqual(f.calls.providers, []);
    });
  }
}

for (const branch of branches) {
  test(`G1-14 ${branch.key}: unrelated supported search options preserve selected pair`, async () => {
    const f = fixture('DOCTOR');
    const r = route(branch, { rawUrl: `/fhir/R4/Observation?${branch.key}=${encodeURIComponent(branch.ref)}&_count=20&_format=json`,
      extra: { _count: '20', _format: 'json' } });
    assert.equal(await f.guard.canActivate(r.context), true);
    exactPair(f, branch);
    exactGovernance(f, branch, r.url);
    providerLookup(f);
  });
  test(`G1-14 ${branch.key}: client query cannot forge trusted selection or native grants`, async () => {
    const f = fixture('DOCTOR');
    const r = route(branch, { rawUrl: `/fhir/R4/Observation?${branch.key}=${encodeURIComponent(branch.ref)}`
      + '&normalizedObservationSelector=attacker-target&nativePermissions=CLINICAL_ORDER_READ',
    extra: { normalizedObservationSelector: 'attacker-target',
      nativePermissions: 'CLINICAL_ORDER_READ' } });
    // Only request.query/URL are client-controlled, never request-local trusted
    // state fields. A strict parser may reject unknown fields with 400; if it
    // accepts them, they must not change the selected branch's permission pair.
    let verdict;
    try { verdict = await f.guard.canActivate(r.context); }
    catch (error) {
      assert.ok(is400(error), 'Client-forged selector may only be ignored or rejected as 400');
      assert.deepEqual(f.calls.providers, []);
      return;
    }
    assert.equal(verdict, true);
    exactPair(f, branch);
    exactGovernance(f, branch, r.url);
    providerLookup(f);
  });
}

// Deliberately no source or test execution, no claims of behavioral RED/GREEN.
