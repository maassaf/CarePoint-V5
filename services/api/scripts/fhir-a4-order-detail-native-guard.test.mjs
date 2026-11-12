// A4 Task2 G1 TEST-ONLY DRAFT — UNEXECUTED.
// Intended location: services/api/scripts/fhir-a4-order-detail-native-guard.test.mjs.
// Run ONLY on admitted VPS, pinned Node 22.11.0 / TypeScript 5.9.3, with
// controlled dependencies. No HTTP, application boot, network, DB or secrets.
// Expected security RED on inspected unchanged source: expired provider passes
// missing-permission route gate; current provider has no governance lookup;
// SUPPORT has no order-read grant yet passes route gate. Metadata RED is
// structural only. Import/toolchain/fixture failures are TEST_BLOCKED, not RED.
// SMART matching-scope baseline failures are separate compatibility findings,
// never evidence of A4 native credential bypass.
// Read-only evidence: vps-limited /opt/dev-workspaces/CarePoint-New-v4-resume,
// 2026-11-11 17:21–17:22 UTC. Git SHA unavailable (dubious ownership; not bypassed).
// Reconciled read-only at 17:27 UTC against intended A1/A2 candidate:
// /home/mcpobserver/workspaces/CarePoint-V4-clinical-read-ci-gate-20261111
// HEAD c0cbd542882038e17be2cd075f92df1b515450a2. All hashes below match
// that candidate EXCEPT the original resume OrdersService hash; approved
// target-only OrdersService there and in isolated order-fix worktree hashes to
// 8069378e0550cb90d45b938d18c41e5c2ea6fbcbcf35ec54fc6ac75c18d40e07.
// Run with the reconciled approved canonical ACL. An ACL mismatch is a separate
// TEST_BLOCKED/regression finding, not the A4 native authorization RED.
// fhir.module.ts SHA256 805fede718167f4d65ef29406924ad1045ba311b33ea933cd346fb2c0999ee5f
// api-security.module.ts SHA256 0bb474d02f803a1a2d9938f2a03237ee569639ede784f669ffd235323fba3997
// provider-operational-credential.service.ts SHA256 25a4598284feeca6b18df1e35545d7ce8e1df6bc734f58340e0c8f5e92fd19a1
// authorization.ts SHA256 65e2590633177cc3020fd935362290a50b8033b9b162653f5f5da6553518fd39
// orders.service.ts SHA256 08654d21bfe770edabaaf4728868f58c0a9c895ef511b52ce692433765357cc4
// fhir.service.ts SHA256 f5f1c40f30fdf050a5ca72b0fa475e87eb05edf198e98433680154692e1ec7bd
// smart-token.service.ts SHA256 af7056f9b923cf74ce17c909878509502906ccb90d96a8ead5657e7600d12c7d
// No source-hash lock: future GREEN may alter source. Record execution hashes
// externally. This file does not write production source or claim HTTP parity.
// transpileModule only transpiles isolated source; it is NOT a TypeScript
// semantic typecheck, full module/linkage check, build or Nest HTTP integration.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';

assert.equal(process.versions.node, '22.11.0', 'A4/Task2/G1 requires the pinned Node 22.11.0 runtime');
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(apiRoot, '../..');
const dependencyRoot = path.resolve(process.env.CP_TEST_DEPENDENCY_ROOT || apiRoot);
const apiRequire = createRequire(path.join(dependencyRoot, 'package.json'));
const ts = apiRequire('typescript');
assert.equal(ts.version, '5.9.3', 'A4/Task2/G1 requires the pinned TypeScript 5.9.3 compiler');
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


const ORDER_PERMISSIONS = ['PATIENT_READ_CLINICAL_ORDERS', 'CLINICAL_ORDER_READ'];
const detailHandlers = [
  { method: 'medicationRequest', route: 'MedicationRequest/:orderId', resource: 'MedicationRequest', type: 'PRESCRIPTION' },
  { method: 'serviceRequest', route: 'ServiceRequest/:orderId', resource: 'ServiceRequest', type: 'LABORATORY' },
];
const inert = (name) => moduleStub(name, {});
const { OrdersService } = loadSource('services/api/src/modules/orders/orders.service.ts', {
  '@nestjs/common': nestCommon,
  '../../infrastructure/prisma/prisma.module': moduleStub('orders prisma', { PrismaService }),
  '../../infrastructure/audit/audit.service': moduleStub('orders audit', { DatabaseAuditService }),
  '../communications/notifications.service': moduleStub('notifications', { NotificationsService: stubClass('NotificationsService') }),
  './orders-envelope.service': moduleStub('envelope', { OrdersEnvelopeService: stubClass('OrdersEnvelopeService') }),
  './orders-attestation.service': moduleStub('attestation', { OrdersAttestationService: stubClass('OrdersAttestationService') }),
}, ['OrdersService']);
const { FhirService } = loadSource('services/api/src/modules/fhir/fhir.service.ts', {
  '@nestjs/common': nestCommon,
  '@carepoint/identity': identityImports,
  '../../infrastructure/prisma/prisma.module': moduleStub('FHIR prisma', { PrismaService }),
  '../../infrastructure/audit/audit.service': moduleStub('FHIR audit', { DatabaseAuditService }),
  '../clinical/clinical.service': moduleStub('clinical', { ClinicalService: stubClass('ClinicalService') }),
  '../orders/orders.service': moduleStub('orders', { OrdersService }),
}, ['FhirService']);
const { SmartTokenService } = loadSource('services/api/src/security/smart-token.service.ts', {
  '@nestjs/common': nestCommon,
  '@carepoint/identity': moduleStub('SMART identity', {
    tokenHash: () => { throw new Error('TEST_BLOCKED: SMART token transport is outside G1 scope'); },
  }),
  '../infrastructure/prisma/prisma.module': moduleStub('SMART prisma', { PrismaService }),
  '../infrastructure/audit/audit.service': auditImports,
  '../infrastructure/redis/redis-security.module': moduleStub('SMART redis', { RedisSecurityService: stubClass('RedisSecurityService') }),
  './smart-configuration.service': moduleStub('SMART config', { SmartConfigurationService: stubClass('SmartConfigurationService') }),
}, ['SmartTokenService']);

function fixture(role, expired = false) {
  const type = role === 'DOCTOR' ? 'medical-license' : 'professional-license';
  const principal = { accountId: 'account-' + role.toLowerCase(), role, sessionId: 'synthetic-session' };
  const providerId = 'provider-' + role.toLowerCase();
  const calls = { lookups: [], audits: [], tokens: [], nativeAttempts: [], smartTokens: [],
    governance: [], smart: [], orders: [], patients: [], relationships: [], consents: [],
    authorship: [], verified: [], decrypted: [], presentationEvents: [] };
  const provider = {
    id: providerId, class: role, status: 'ACTIVE',
    otherProviderProfile: role === 'OTHER_PROVIDER' ? {
      category: { active: true, requiredCredentialTypes: ['professional-license'], capabilities: {} },
    } : null,
    // Nonempty VERIFIED credential prevents NODE_ENV=test zero-credential bypass.
    credentials: [{ type, status: 'VERIFIED',
      validFrom: new Date('2020-01-01T00:00:00.000Z'),
      validUntil: new Date(expired ? '2021-01-01T00:00:00.000Z' : '2100-01-01T00:00:00.000Z') }],
  };
  const prisma = moduleStub('fixture prisma', {
    provider: moduleStub('provider', { findUnique: async (query) => {
      calls.lookups.push(query);
      assert.deepEqual(query, {
        where: { userId: principal.accountId },
        include: { credentials: true, otherProviderProfile: { include: { category: true } } },
      }, 'TEST_BLOCKED: governance fixture requires exact authenticated-account lookup');
      return provider;
    } }),
  });
  const audit = moduleStub('fixture audit', { write: async (event) => { calls.audits.push(event); } });
  const credentials = new ProviderOperationalCredentialService(prisma, audit);
  const realAssertAccess = credentials.assertAccess.bind(credentials);
  // Observation only: all governance decisions still come from real service.
  credentials.assertAccess = async (...args) => {
    calls.governance.push(args);
    return realAssertAccess(...args);
  };
  const auth = moduleStub('native auth transport', {
    validateAccessToken: async (token) => {
      calls.nativeAttempts.push(token); calls.tokens.push(token); return principal;
    },
  });
  const smartService = new SmartTokenService(inert('no Redis'), inert('no SMART DB'), audit, inert('no SMART config'));
  const smart = moduleStub('SMART transport adapter', {
    validateAccessToken: async (token) => {
      calls.smartTokens.push(token);
      throw new Error('Native success must not try SMART authentication');
    },
    assertFhirAccess: async (...args) => { calls.smart.push(args); return smartService.assertFhirAccess(...args); },
  });
  const guard = new ApiAccessGuard(new Reflector(), auth, audit, credentials, smart);
  return { role, type, principal, providerId, provider, calls, credentials, guard, audit, smartService };
}

function routeContext(detail) {
  const handler = FhirController.prototype[detail.method];
  assert.equal(typeof handler, 'function', 'TEST_BLOCKED: registered concrete method missing');
  assert.equal(Reflect.getMetadata('path', handler), detail.route, 'TEST_BLOCKED: registered route changed');
  assert.equal(Reflect.getMetadata('method', handler), nestCommon.RequestMethod.GET);
  assert.deepEqual(Reflect.getMetadata('carepoint:smart-fhir-access', handler), {
    resourceType: detail.resource, interaction: 'r',
  });
  assert.equal(Reflect.getMetadata('carepoint:public-route', handler), undefined);
  const route = '/fhir/R4/' + detail.resource + '/order-synthetic';
  const request = { headers: { authorization: 'Bearer synthetic-token' }, method: 'GET', url: route };
  return { route, request, context: {
    getHandler: () => handler, getClass: () => FhirController,
    switchToHttp: () => ({ getRequest: () => request }),
  } };
}

function governanceLookup(f) {
  assert.deepEqual(f.calls.lookups, [{
    where: { userId: f.principal.accountId },
    include: { credentials: true, otherProviderProfile: { include: { category: true } } },
  }], 'Operational gate must lookup authenticated provider with credentials/category');
}
function expiredDenial(f, route) {
  governanceLookup(f);
  assert.deepEqual(f.calls.audits, [{
    actorId: f.principal.accountId, action: 'PROVIDER_OPERATIONAL_ACCESS_DENIED',
    objectType: 'PROVIDER', objectId: f.providerId, purpose: 'PROVIDER_GOVERNANCE', result: 'DENIED',
    metadata: { role: f.role, reason: 'REQUIRED_CREDENTIAL_NOT_CURRENT', route,
      missingCredentialTypes: [f.type] },
  }]);
}
const is403 = (error) => error instanceof nestCommon.ForbiddenException && error.getStatus() === 403;

async function assertGuardDenies(guard, context) {
  let decision;
  try { decision = await guard.canActivate(context); }
  catch (error) {
    assert.ok(is403(error), 'Only real ForbiddenException is a valid exception denial');
    return 'exception';
  }
  // Nest accepts false as a guard denial. Do not manually invoke a controller
  // after false or manufacture an exception. Governance lookup/audit assertions
  // independently require the proper denial cause, not merely any route denial.
  assert.equal(decision, false, 'A4 SECURITY RED: real guard admitted expired/no-permission principal');
  return 'false';
}

// Controlled persistence/crypto boundaries, but real OrdersService ACL,
// attestation-before-decrypt path, FhirService mapping and registered controller.
// This is NOT a DB/crypto integrity integration test. No methods on either real
// clinical service are replaced; no canned handler/FHIR response is supplied.
function canonicalPipeline(f, detail, { foreignPatient = false, noProviderBasis = false } = {}) {
  const patientId = foreignPatient ? 'patient-foreign' : 'patient-self';
  const envelope = { version: 1, algorithm: 'AES-256-GCM', keyId: 'fixture-key',
    wrappedKey: 'synthetic-wrap', iv: 'synthetic-iv', ciphertext: 'synthetic-ciphertext' };
  const order = {
    id: 'order-synthetic', type: detail.type, status: 'SIGNED', patientId,
    providerId: noProviderBasis ? 'provider-other' : f.providerId,
    encounterRef: 'encounter-synthetic', ...envelope, labResult: null,
    signatureKeyId: 'signature-key', signatureAlgorithm: 'fixture-signature', signature: 'signature-synthetic',
    payloadDigest: 'digest-synthetic', signedAt: new Date('2026-01-01T00:00:00.000Z'),
    cancelledAt: null, completedAt: null,
  };
  const prisma = moduleStub('canonical persistence', {
    clinicalOrder: moduleStub('clinicalOrder', {
      findUnique: async (query) => {
        f.calls.orders.push(query);
        assert.deepEqual(query, { where: { id: order.id }, include: { labResult: true } },
          'TEST_BLOCKED: order fixture requires exact target lookup');
        return order;
      },
      findFirst: async (query) => {
        f.calls.authorship.push(query);
        assert.deepEqual(query, { where: { providerId: f.providerId, patientId }, select: { id: true } });
        // Realistic alternate authored row: approved target-only detail ACL
        // must never query/accept it as access to somebody else's target.
        return noProviderBasis ? { id: 'other-authored-order-same-patient' } : null;
      },
    }),
    patientProfile: moduleStub('patientProfile', {
      findUnique: async (query) => {
        f.calls.patients.push(query);
        assert.deepEqual(query, { where: { userId: f.principal.accountId }, select: { id: true } },
          'TEST_BLOCKED: patient fixture requires authenticated-account lookup');
        return { id: 'patient-self' };
      },
    }),
    provider: moduleStub('canonical provider', {
      findUnique: async (query) => {
        f.calls.lookups.push(query);
        assert.deepEqual(query, {
          where: { userId: f.principal.accountId },
          include: { otherProviderProfile: { include: { category: true } } },
        }, 'TEST_BLOCKED: canonical provider lookup must use authenticated account');
        return f.provider;
      },
    }),
    appointment: moduleStub('appointment', {
      findFirst: async (query) => {
        f.calls.relationships.push(query);
        const range = query?.where?.startsAt;
        assert.ok(range?.gte instanceof Date && range?.lte instanceof Date);
        assert.deepEqual(query, {
          where: { providerId: f.providerId, patientId, status: { in: ['CONFIRMED', 'COMPLETED'] },
            startsAt: { gte: range.gte, lte: range.lte } }, select: { id: true },
        }, 'TEST_BLOCKED: relationship lookup must remain target-patient/provider scoped');
        assert.equal(range.lte.getTime() - range.gte.getTime(), 395 * 24 * 60 * 60 * 1000);
        return null;
      },
    }),
    consent: moduleStub('consent', {
      findFirst: async (query) => {
        f.calls.consents.push(query);
        const now = query?.where?.AND?.[1]?.OR?.[1]?.expiresAt?.gt;
        assert.ok(now instanceof Date);
        assert.deepEqual(query, {
          where: { patientId, scope: 'CLINICAL_ORDER_READ', state: 'GRANTED',
            AND: [{ OR: [{ providerId: f.providerId }, { providerId: null }] },
              { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }] },
          select: { version: true }, orderBy: { grantedAt: 'desc' },
        }, 'TEST_BLOCKED: consent fixture must remain patient/provider/scope/state scoped');
        return null;
      },
    }),
  });
  const payload = detail.type === 'PRESCRIPTION'
    ? { medication: { name: 'Synthetic medication' }, dosageInstruction: 'Synthetic test instruction' }
    : { tests: [{ display: 'Synthetic laboratory test' }] };
  const attestation = moduleStub('controlled attestation', {
    verify: async (...args) => {
      f.calls.presentationEvents.push('verify'); f.calls.verified.push(args);
      assert.deepEqual(args, [
        { type: order.type, patientId, providerId: order.providerId, encounterRef: order.encounterRef, envelope },
        { payloadDigest: order.payloadDigest, signature: order.signature, signedAt: order.signedAt,
          keyId: order.signatureKeyId, algorithm: order.signatureAlgorithm },
      ], 'TEST_BLOCKED: verify must attest the exact target/envelope');
      return true;
    },
  });
  const crypto = moduleStub('controlled envelope', {
    decrypt: async (input) => {
      f.calls.presentationEvents.push('decrypt'); f.calls.decrypted.push(input);
      assert.deepEqual(input, envelope); return payload;
    },
  });
  const orders = new OrdersService(prisma, f.audit, crypto, attestation, inert('unused notifications'));
  const fhir = new FhirService(inert('unused FHIR DB'), f.audit, inert('unused clinical'), orders);
  const controller = new FhirController(fhir, inert('unused docs'), inert('unused search'),
    inert('unused capabilities'), inert('unused system'), inert('unused bulk'), inert('unused rate limit'));
  return { order, invoke: () => controller[detail.method](f.principal, null, order.id) };
}

for (const role of ['DOCTOR', 'OTHER_PROVIDER']) {
  test('BASELINE ' + role + ': actual role has order-read permission; direct expired governance denies', async () => {
    const f = fixture(role, true);
    assert.equal(identity.principalHasAnyPermission(f.principal, ORDER_PERMISSIONS), true);
    await assert.rejects(f.credentials.assertAccess(f.principal, ORDER_PERMISSIONS, '/direct-order'), is403);
    expiredDenial(f, '/direct-order');
  });
  test('BASELINE ' + role + ': direct current governance permits after exact lookup', async () => {
    const f = fixture(role);
    await f.credentials.assertAccess(f.principal, ORDER_PERMISSIONS, '/direct-order');
    governanceLookup(f);
    assert.deepEqual(f.calls.audits, []);
  });
}

// Independent approved target-author fixture baselines execute before A4 guard
// tests. Expired credentials intentionally do not affect canonical OrdersService;
// this proves the fixture can present the target absent the operational gate,
// without claiming that a route should authorize the expired native principal.
for (const detail of detailHandlers) {
  for (const role of ['DOCTOR', 'OTHER_PROVIDER']) {
    for (const expired of [false, true]) {
      test('FIXTURE BASELINE ' + role + ' ' + detail.resource + ': canonical target author presents with ' +
        (expired ? 'expired' : 'current') + ' credential independently of global guard', async () => {
        const f = fixture(role, expired);
        const pipeline = canonicalPipeline(f, detail);
        const resource = await pipeline.invoke();
        assert.equal(resource.resourceType, detail.resource);
        assert.equal(resource.id, pipeline.order.id);
        assert.equal(resource.subject.reference, 'Patient/patient-self');
        assert.deepEqual(f.calls.presentationEvents, ['verify', 'decrypt']);
        assert.deepEqual(f.calls.authorship, [], 'Direct target author requires no broad authored-row query');
        assert.equal(f.calls.audits.length, 2);
        assert.deepEqual(f.calls.audits[0], {
          actorId: f.principal.accountId, action: 'CLINICAL_ORDER_READ', objectType: 'CLINICAL_ORDER',
          objectId: pipeline.order.id, purpose: 'TREATMENT', result: 'SUCCESS', metadata: { basis: 'OWN_AUTHORSHIP' },
        });
        assert.equal(f.calls.audits[1].action, detail.type === 'PRESCRIPTION'
          ? 'FHIR_MEDICATION_REQUEST_READ' : 'FHIR_SERVICE_REQUEST_READ');
        assert.deepEqual(f.calls.tokens, []);
        assert.deepEqual(f.calls.governance, [], 'Independent canonical baseline must not call global guard');
      });
    }
  }
}

for (const detail of detailHandlers) {
  test('METADATA ' + detail.resource + ': actual registered route has exact native order alternatives', () => {
    const { context } = routeContext(detail);
    const actual = new Reflector().getAllAndOverride('carepoint:required-permissions', [
      context.getHandler(), context.getClass(),
    ]);
    assert.deepEqual(actual, ORDER_PERMISSIONS, 'Structural RED is not alone behavioral security RED');
  });
  for (const role of ['DOCTOR', 'OTHER_PROVIDER']) {
    test('A4 RED ' + role + ' ' + detail.resource + ': expired guard denies with real operational lookup/audit', async () => {
      const f = fixture(role, true);
      const r = routeContext(detail);
      // No metadata assertion before this: unchanged guard behavior itself must fail.
      // Guard-only: never manually dispatch after false and never fabricate an
      // HTTP response. Independent baselines above establish canonical fixture
      // validity; this case proves gate bypass only, not HTTP data disclosure.
      await assertGuardDenies(f.guard, r.context);
      expiredDenial(f, r.route);
      assert.deepEqual(f.calls.governance, [[f.principal, ORDER_PERMISSIONS, r.route]]);
      assert.deepEqual(f.calls.orders, [], 'Guard-only case never dispatches retrieval');
      assert.deepEqual(f.calls.decrypted, []);
      assert.deepEqual(f.calls.tokens, ['synthetic-token']);
      assert.deepEqual(f.calls.nativeAttempts, ['synthetic-token']);
      assert.deepEqual(f.calls.smartTokens, []);
    });
    test('A4 CONTROL ' + role + ' ' + detail.resource + ': current license invokes governance, then real canonical read', async () => {
      const f = fixture(role);
      const r = routeContext(detail);
      const pipeline = canonicalPipeline(f, detail);
      assert.equal(await f.guard.canActivate(r.context), true);
      const guardLookups = [...f.calls.lookups];
      assert.equal(r.request.principal, f.principal);
      assert.deepEqual(f.calls.smart, [], 'Native auth success must not invoke SMART scope gate');
      assert.deepEqual(f.calls.nativeAttempts, ['synthetic-token']);
      assert.deepEqual(f.calls.smartTokens, []);
      const resource = await pipeline.invoke();
      assert.equal(resource.resourceType, detail.resource);
      assert.equal(resource.id, pipeline.order.id);
      assert.equal(resource.subject.reference, 'Patient/patient-self');
      assert.equal(f.calls.decrypted.length, 1);
      assert.equal(f.calls.verified.length, 1);
      assert.deepEqual(f.calls.presentationEvents, ['verify', 'decrypt']);
      assert.equal(f.calls.audits.some((a) => a.result === 'DENIED'), false);
      // Governance assertion after real presentation cannot suppress canonical
      // fixture validation. Keep the pre-presentation lookup snapshot separate
      // from the canonical service's own provider lookup.
      assert.deepEqual(guardLookups, [{
        where: { userId: f.principal.accountId },
        include: { credentials: true, otherProviderProfile: { include: { category: true } } },
      }], 'A4 RED: current provider guard must execute governance before presentation');
      assert.deepEqual(f.calls.governance, [[f.principal, ORDER_PERMISSIONS, r.route]]);
    });
    test('ACL BASELINE ' + role + ' ' + detail.resource + ': no treatment, consent or authorship denies before decrypt', async () => {
      const f = fixture(role);
      const pipeline = canonicalPipeline(f, detail, { noProviderBasis: true });
      // Canonical ACL checked independently so missing A4 metadata cannot hide it.
      await assert.rejects(pipeline.invoke(), is403,
        'ACL regression/TEST_BLOCKED: reconcile approved target-only ACL; not A4 native gate RED');
      assert.equal(f.calls.relationships.length, 1);
      assert.equal(f.calls.consents.length, 1);
      assert.deepEqual(f.calls.authorship, [], 'Approved detail ACL must not query another authored order');
      assert.deepEqual(f.calls.decrypted, []);
      assert.deepEqual(f.calls.verified, []);
      assert.deepEqual(f.calls.presentationEvents, []);
      assert.deepEqual(f.calls.audits, [{
        actorId: f.principal.accountId, action: 'CLINICAL_ORDER_READ_DENIED',
        objectType: 'CLINICAL_ORDER', objectId: 'order-synthetic', purpose: 'TREATMENT', result: 'DENIED',
      }]);
    });
  }
  test('A4 RED SUPPORT ' + detail.resource + ': no native order permission denies at route gate', async () => {
    // Both provider roles have CLINICAL_ORDER_READ in real role grants, so inventing
    // a provider permissions=[] property would NOT remove a grant. SUPPORT is the
    // real no-native-permission control; role authorization is not mocked.
    const f = fixture('SUPPORT');
    const r = routeContext(detail);
    assert.equal(identity.principalHasAnyPermission(f.principal, ORDER_PERMISSIONS), false);
    await assertGuardDenies(f.guard, r.context);
    assert.deepEqual(f.calls.lookups, []);
    assert.deepEqual(f.calls.governance, []);
    assert.deepEqual(f.calls.audits, [{
      actorId: f.principal.accountId, action: 'AUTHORIZATION_DENIED', objectType: 'API_ROUTE',
      objectId: r.route, result: 'DENIED',
      metadata: { method: 'GET', role: 'SUPPORT', requiredPermissions: ORDER_PERMISSIONS,
        smartClientId: null, smartAuthorizationType: null },
    }]);
  });
  test('ACL CONTROL PATIENT ' + detail.resource + ': own order through real guard/controller/services', async () => {
    const f = fixture('PATIENT');
    const r = routeContext(detail);
    const pipeline = canonicalPipeline(f, detail);
    assert.equal(await f.guard.canActivate(r.context), true);
    const resource = await pipeline.invoke();
    assert.equal(resource.resourceType, detail.resource);
    assert.equal(resource.id, 'order-synthetic');
    assert.equal(resource.subject.reference, 'Patient/patient-self');
    assert.deepEqual(f.calls.lookups, [], 'Patient remains exempt from provider governance');
    assert.equal(f.calls.decrypted.length, 1);
    assert.deepEqual(f.calls.presentationEvents, ['verify', 'decrypt']);
    assert.ok(f.calls.audits.some((a) => a.action === 'CLINICAL_ORDER_READ' && a.metadata.basis === 'PATIENT_SELF'));
  });
  test('ACL BASELINE PATIENT ' + detail.resource + ': foreign order denied before presentation/decryption', async () => {
    const f = fixture('PATIENT');
    const r = routeContext(detail);
    const pipeline = canonicalPipeline(f, detail, { foreignPatient: true });
    assert.equal(await f.guard.canActivate(r.context), true);
    await assert.rejects(pipeline.invoke(), is403);
    assert.deepEqual(f.calls.decrypted, []);
    assert.deepEqual(f.calls.verified, []);
    assert.deepEqual(f.calls.presentationEvents, []);
    assert.equal(f.calls.audits.length, 1);
    assert.equal(f.calls.audits[0].action, 'CLINICAL_ORDER_READ_DENIED');
  });
  for (const allowed of [true, false]) {
    test('SMART SCOPE BASELINE ' + detail.resource + ': ' + (allowed ? 'matching' : 'wrong-resource') + ' scope through fallback and real scope service', async () => {
      const f = fixture('PATIENT');
      const r = routeContext(detail);
      const smartContext = { principal: f.principal, authorizationType: 'patient',
        tokenId: 'smart-token-synthetic', clientId: 'smart-client-synthetic', patientId: 'patient-self',
        scopes: ['patient/' + (allowed ? detail.resource : 'Encounter') + '.r'],
        expiresAt: '2100-01-01T00:00:00.000Z' };
      const native = moduleStub('rejecting native transport', {
        validateAccessToken: async (token) => {
          f.calls.nativeAttempts.push(token);
          throw new nestCommon.UnauthorizedException('Synthetic SMART bearer');
        },
      });
      const smart = moduleStub('SMART synthetic token transport with real scope authorization', {
        validateAccessToken: async (token) => {
          f.calls.smartTokens.push(token); f.calls.tokens.push(token); return smartContext;
        },
        assertFhirAccess: async (...args) => { f.calls.smart.push(args); return f.smartService.assertFhirAccess(...args); },
      });
      const guard = new ApiAccessGuard(new Reflector(), native, f.audit, f.credentials, smart);
      if (allowed) {
        // A failure here is pre-existing SMART compatibility/fixture trouble,
        // NOT the A4 native-gate RED. Actual source scope regex needs verification.
        assert.equal(await guard.canActivate(r.context), true);
        assert.equal(r.request.smartContext, smartContext);
        assert.equal(r.request.principal, smartContext.principal);
        assert.deepEqual(f.calls.audits, []);
      } else {
        await assert.rejects(guard.canActivate(r.context), is403);
        assert.deepEqual(f.calls.audits, [{
          actorId: f.principal.accountId, action: 'SMART_SCOPE_DENIED', objectType: 'FHIR_ROUTE',
          objectId: r.route, purpose: 'PATIENT_ACCESS', result: 'DENIED',
          metadata: { authorizationType: 'patient', clientId: smartContext.clientId,
            patientId: 'patient-self', resourceType: detail.resource, interaction: 'r',
            scopes: smartContext.scopes, refreshFamilyId: null },
        }]);
        assert.deepEqual(f.calls.governance, [], 'Wrong scope fails before native/credential gate');
        assert.deepEqual(f.calls.orders, []);
        assert.deepEqual(f.calls.presentationEvents, []);
      }
      assert.deepEqual(f.calls.smart, [[smartContext, { resourceType: detail.resource, interaction: 'r' }, r.route]]);
      assert.deepEqual(f.calls.tokens, ['synthetic-token']);
      assert.deepEqual(f.calls.nativeAttempts, ['synthetic-token']);
      assert.deepEqual(f.calls.smartTokens, ['synthetic-token']);
      assert.deepEqual(f.calls.lookups, []);
    });
  }
}
// 36 runnable scenarios total. Not HTTP G2, real token validation, real crypto,
// DB integration, consent races, wrong-order-type or full SMART system policy.
// Those remain separate gates; no production readiness/RED/GREEN is claimed.
