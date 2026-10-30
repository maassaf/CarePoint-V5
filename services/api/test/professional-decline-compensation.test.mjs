import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const ts = require('typescript');
const originalLoad = Module._load;
const originalTs = require.extensions['.ts'];

const paths = {
  compensation: fileURLToPath(new URL('../src/modules/billing/professional-decline-compensation.service.ts', import.meta.url)),
  insurance: fileURLToPath(new URL('../src/modules/billing/insurance-gateway.service.ts', import.meta.url)),
};

require.extensions['.ts'] = (module, filename) => {
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), { fileName: filename, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    experimentalDecorators: true, emitDecoratorMetadata: true,
  } });
  module._compile(compiled.outputText, filename);
};
Module._load = function(request, parent, isMain) {
  if (parent?.filename === paths.compensation && request.includes('infrastructure/prisma')) return { PrismaService: class PrismaService {} };
  if (parent?.filename === paths.compensation && request === './payment-gateway.service') return { PaymentGatewayService: class PaymentGatewayService {} };
  if (parent?.filename === paths.compensation && request === './insurance-gateway.service') return { InsuranceGatewayService: class InsuranceGatewayService {} };
  if (parent?.filename === paths.compensation && request === './billing.service') return { BillingService: class BillingService {} };
  if (parent?.filename === paths.insurance && request.includes('infrastructure/secrets')) return { ExternalSecretResolverService: class ExternalSecretResolverService {} };
  if (parent?.filename === paths.insurance && request.includes('infrastructure/http')) return {
    discardProviderResponseBody: async () => {},
    readBoundedProviderJsonObject: async () => ({}),
    financialGatewayTimeoutMs: () => 1000,
    validatedFinancialGatewayBaseUrl: () => 'https://example.test/',
  };
  return originalLoad.apply(this, arguments);
};

test.after(() => { Module._load = originalLoad; require.extensions['.ts'] = originalTs; });

function fixture({ amounts = [15500], insurer = [], paid = true } = {}) {
  const event = { id: 'decision-1', appointmentId: 'appointment-1', providerId: 'provider-1', decision: 'DECLINED' };
  const invoice = { id: 'invoice-1', appointmentId: 'appointment-1', providerId: 'provider-1', currency: 'SAR', amountPaidMinor: paid ? amounts.reduce((a, b) => a + b, 0) : 0, amountRefundedMinor: 0, status: 'PAID' };
  const intents = amounts.map((amountMinor, n) => ({ id: `card-${n}`, invoiceId: invoice.id, status: 'SUCCEEDED', gatewayIntentRef: `mock_pi_${n}`, gateway: 'MOCK_PSP', amountMinor, currency: 'SAR', providerId: 'provider-1' }));
  const authorizations = insurer.map((amountMinor, n) => ({ id: `auth-${n}`, appointmentId: event.appointmentId, providerId: 'provider-1', gatewayReference: `mock_pa_${n}`, gateway: 'MOCK_INSURANCE', status: 'APPROVED', approvedAmountMinor: amountMinor, currency: 'SAR' }));
  const jobs = [
    ...(paid ? intents.map(intent => ({ id: `job-${intent.id}`, sourceKind: 'CARD_PAYMENT', sourceRef: intent.id, amountMinor: intent.amountMinor, currency: 'SAR' })) : []),
    ...authorizations.map(auth => ({ id: `job-${auth.id}`, sourceKind: 'INSURANCE_AUTHORIZATION', sourceRef: auth.id, amountMinor: auth.approvedAmountMinor, currency: 'SAR' })),
  ].map(job => ({ ...job, decisionEventId: event.id, decisionEvent: event, status: 'PENDING', attemptCount: 0 }));
  const state = { event, invoice, intents, authorizations, jobs, refunds: [], ledger: [], gatewayRefunds: [], gatewayReleases: [] };
  const prisma = {
    appointmentProfessionalDecisionEvent: { findUnique: async ({ where }) => where.id === event.id ? event : null },
    professionalDeclineCompensationJob: {
      findUnique: async ({ where }) => state.jobs.find(x => x.id === where.id) ?? null,
      findMany: async ({ where }) => state.jobs.filter(x => x.decisionEventId === where.decisionEventId),
      updateMany: async ({ where, data }) => {
        const job = state.jobs.find(x => x.id === where.id && x.status === where.status
          && (where.attemptCount === undefined || x.attemptCount === where.attemptCount));
        if (!job) return { count: 0 };
        const beforeAttemptCount = job.attemptCount;
        Object.assign(job, data);
        if (data.attemptCount?.increment) job.attemptCount = beforeAttemptCount + data.attemptCount.increment;
        return { count: 1 };
      },
      update: async ({ where, data }) => Object.assign(state.jobs.find(x => x.id === where.id), data),
    },
    paymentIntent: { findUnique: async ({ where }) => state.intents.find(x => x.id === where.id) ?? null },
    priorAuthorization: {
      findUnique: async ({ where }) => state.authorizations.find(x => x.id === where.id) ?? null,
      updateMany: async ({ where, data }) => {
        const row = state.authorizations.find(x => x.id === where.id && x.status === where.status);
        if (!row) return { count: 0 }; Object.assign(row, data); return { count: 1 };
      },
    },
    invoice: { findUnique: async ({ where }) => (where.id === invoice.id || where.appointmentId === invoice.appointmentId ? invoice : null) },
    paymentRefund: {
      findUnique: async ({ where }) => state.refunds.find(x => x.idempotencyKey === where.idempotencyKey || x.id === where.id) ?? null,
      findMany: async ({ where }) => state.refunds.filter(x => x.paymentIntentId === where.paymentIntentId && x.status === where.status),
      create: async ({ data }) => {
        const row = { id: `refund-${state.refunds.length + 1}`, ...data };
        state.refunds.push(row); return row;
      },
      update: async ({ where, data }) => Object.assign(state.refunds.find(x => x.id === where.id), data),
      findUniqueOrThrow: async ({ where }) => {
        const refund = state.refunds.find(x => x.id === where.id);
        if (!refund) throw new Error('Refund not found');
        return refund;
      },
      updateMany: async ({ where, data }) => {
        const refund = state.refunds.find(x => x.id === where.id && x.status === where.status);
        if (!refund) return { count: 0 };
        Object.assign(refund, data);
        return { count: 1 };
      },
      aggregate: async ({ where }) => ({
        _sum: { amountMinor: state.refunds
          .filter(x => x.paymentIntentId === where.paymentIntentId && where.status.in.includes(x.status))
          .reduce((total, x) => total + x.amountMinor, 0) },
      }),
    },
    providerLedgerEntry: { findFirst: async ({ where }) => state.ledger.find(x => x.refundId === where.refundId && x.type === where.type) ?? null },
    $queryRaw: async () => [{ id: intents[0]?.id }],
    $transaction: async (fn) => fn(prisma),
  };
  const payments = { name: () => 'MOCK_PSP', refund: async input => {
    state.gatewayRefunds.push(input);
    return { gateway: 'MOCK_PSP', reference: `mock_rf_${input.idempotencyKey}`, status: 'SUCCEEDED' };
  } };
  const insurance = { name: () => 'MOCK_INSURANCE', releasePriorAuthorization: async input => {
    state.gatewayReleases.push(input);
    return { gateway: 'MOCK_INSURANCE', reference: `mock_pa_cancel_${input.idempotencyKey}`, status: 'CANCELLED' };
  } };
  const billing = { settleSuccessfulRefund: async (id, externalRef) => {
    const refund = state.refunds.find(x => x.id === id);
    if (refund.status !== 'SUCCEEDED') {
      refund.status = 'SUCCEEDED'; refund.gatewayRefundRef = externalRef;
      state.invoice.amountRefundedMinor += refund.amountMinor;
      state.ledger.push({ refundId: refund.id, type: 'REFUND', providerId: 'provider-1', invoiceId: invoice.id, amountMinor: -refund.amountMinor, currency: refund.currency, reference: externalRef });
    }
    return refund;
  } };
  return { state, prisma, payments, insurance, billing };
}

function service(f) {
  const { ProfessionalDeclineCompensationService } = require(paths.compensation);
  return new ProfessionalDeclineCompensationService(f.prisma, f.payments, f.insurance, f.billing);
}

test('card payment 15500 is refunded through PSP once and reconciled into the existing ledger', async () => {
  const f = fixture(); const svc = service(f); const jobId = f.state.jobs[0].id;
  assert.equal((await svc.compensateDecline(jobId)).status, 'SUCCEEDED');
  assert.equal(f.state.invoice.amountRefundedMinor, 15500);
  assert.deepEqual(f.state.ledger.map(x => x.amountMinor), [-15500]);
  assert.equal((await svc.compensateDecline(jobId)).status, 'SUCCEEDED');
  assert.equal(f.state.gatewayRefunds.length, 1, 'replay must never issue a second gateway request');
  assert.equal(f.state.refunds.length, 1);
  assert.equal((await svc.compensationSummary('decision-1')).status, 'SUCCEEDED');
});

test('a different pending manual refund reserves full capacity before decline compensation', async () => {
  const f = fixture();
  f.state.refunds.push({
    id: 'operator-refund', paymentIntentId: f.state.intents[0].id,
    invoiceId: f.state.invoice.id, providerId: 'provider-1',
    amountMinor: 15500, currency: 'SAR', status: 'PENDING',
    idempotencyKey: 'operator-independent-key',
  });
  const result = await service(f).compensateDecline(f.state.jobs[0].id);
  assert.equal(result.status, 'FAILED');
  assert.equal(f.state.gatewayRefunds.length, 0, 'pending reservation must block another PSP call');
  assert.equal(f.state.refunds.length, 1);
});

test('refund that settles between the first read and reservation is reconciled without a second PSP call', async () => {
  const f = fixture(); const svc = service(f);
  assert.equal((await svc.compensateDecline(f.state.jobs[0].id)).status, 'SUCCEEDED');
  f.state.jobs[0].status = 'PENDING';
  const findUnique = f.prisma.paymentRefund.findUnique;
  let firstRead = true;
  f.prisma.paymentRefund.findUnique = async (query) => {
    const recorded = await findUnique(query);
    if (firstRead) {
      firstRead = false;
      return { ...recorded, status: 'PENDING', gatewayRefundRef: null };
    }
    return recorded;
  };
  assert.equal((await svc.compensateDecline(f.state.jobs[0].id)).status, 'SUCCEEDED');
  assert.equal(f.state.gatewayRefunds.length, 1, 'late settlement must not call PSP twice');
});

test('a settled refund without external PSP reference cannot trigger another PSP operation', async () => {
  const f = fixture(); const svc = service(f);
  assert.equal((await svc.compensateDecline(f.state.jobs[0].id)).status, 'SUCCEEDED');
  const refund = f.state.refunds[0];
  refund.gatewayRefundRef = null;
  f.state.jobs[0].status = 'PENDING';
  assert.equal((await svc.compensateDecline(f.state.jobs[0].id)).status, 'FAILED');
  assert.equal(f.state.gatewayRefunds.length, 1, 'must fail closed on corrupt settlement');
});

test('100% insurance 15500 reverses the insurer authorization without any patient payment intent', async () => {
  const f = fixture({ amounts: [], insurer: [15500], paid: false }); const svc = service(f);
  assert.equal((await svc.compensateDecline(f.state.jobs[0].id)).status, 'SUCCEEDED');
  assert.equal(f.state.authorizations[0].status, 'CANCELLED');
  assert.equal(f.state.gatewayReleases.length, 1);
  assert.equal(f.state.intents.length, 0);
  assert.equal(f.state.refunds.length, 0);
});

test('insurer cancellation without a gateway reference cannot be acknowledged as settled', async () => {
  const f = fixture({ amounts: [], insurer: [15500], paid: false });
  f.insurance.releasePriorAuthorization = async input => {
    f.state.gatewayReleases.push(input);
    return { gateway: 'MOCK_INSURANCE', status: 'CANCELLED' };
  };
  assert.equal((await service(f).compensateDecline(f.state.jobs[0].id)).status, 'FAILED');
  assert.equal(f.state.jobs[0].status, 'FAILED');
  assert.equal(f.state.authorizations[0].status, 'APPROVED');
});

test('11900 insurance plus 5100 copay has independent legs and PARTIAL state until both settle', async () => {
  const f = fixture({ amounts: [5100], insurer: [11900] }); const svc = service(f);
  const [card, insurance] = f.state.jobs;
  assert.equal((await svc.compensateDecline(insurance.id)).status, 'SUCCEEDED');
  assert.equal((await svc.compensationSummary('decision-1')).status, 'PARTIAL');
  assert.equal((await svc.compensateDecline(card.id)).status, 'SUCCEEDED');
  assert.equal((await svc.compensationSummary('decision-1')).status, 'SUCCEEDED');
  assert.equal(f.state.invoice.amountRefundedMinor, 5100);
  assert.deepEqual(f.state.ledger.map(x => x.amountMinor), [-5100]);
  assert.deepEqual(f.state.gatewayRefunds.map(x => x.amountMinor), [5100]);
  assert.deepEqual(f.state.gatewayReleases.map(x => x.amountMinor), [11900]);
});

test('unpaid and zero-charge decisions require no gateway operation', async () => {
  const f = fixture({ amounts: [], insurer: [], paid: false }); const svc = service(f);
  assert.equal((await svc.compensationSummary('decision-1')).status, 'SUCCEEDED');
  assert.deepEqual([f.state.gatewayRefunds.length, f.state.gatewayReleases.length, f.state.refunds.length], [0, 0, 0]);
});

test('unknown decision cannot be presented as financially compensated just because it has no jobs', async () => {
  const f = fixture({ amounts: [], insurer: [], paid: false });
  await assert.rejects(service(f).compensationSummary('missing-decision'), /not found/i);
});

test('stale successful refund without a matching ledger entry must fail reconciliation', async () => {
  const f = fixture(); const svc = service(f);
  await svc.compensateDecline(f.state.jobs[0].id);
  f.state.jobs[0].status = 'PENDING';
  const recorded = f.state.refunds[0];
  f.state.ledger = f.state.ledger.filter(x => x.refundId !== recorded.id);
  assert.equal((await svc.compensateDecline(f.state.jobs[0].id)).status, 'FAILED');
  assert.equal(f.state.gatewayRefunds.length, 1, 'must not call PSP before reconciling local settlement');
});

test('crash after durable refund but before job acknowledgement replays from reconciled ledger', async () => {
  const f = fixture(); const svc = service(f);
  await svc.compensateDecline(f.state.jobs[0].id);
  f.state.jobs[0].status = 'PENDING';
  assert.equal((await svc.compensateDecline(f.state.jobs[0].id)).status, 'SUCCEEDED');
  assert.equal(f.state.gatewayRefunds.length, 1, 'no duplicate PSP request after confirmed ledger settlement');
  assert.equal(f.state.ledger.length, 1, 'no duplicate accounting entry');
});

test('external call runs under a finite durable lease', async () => {
  const f = fixture(); const svc = service(f);
  let observedLease;
  f.payments.refund = async () => {
    observedLease = f.state.jobs[0].leaseUntil;
    return { gateway: 'MOCK_PSP', reference: 'mock_rf_lease', status: 'SUCCEEDED' };
  };
  await svc.compensateDecline(f.state.jobs[0].id);
  assert.ok(observedLease instanceof Date && observedLease > new Date(),
    'a crashed PROCESSING task needs a lease expiry for recovery');
});

test('stale attempt cannot acknowledge financial success after a new worker claimed the job', async () => {
  const f = fixture(); const svc = service(f);
  f.payments.refund = async () => {
    // Simulate lease expiration and a newer worker claiming the same row.
    f.state.jobs[0].attemptCount = 2;
    return { gateway: 'MOCK_PSP', reference: 'mock_rf_late', status: 'SUCCEEDED' };
  };
  const result = await svc.compensateDecline(f.state.jobs[0].id);
  assert.notEqual(result.status, 'SUCCEEDED');
  assert.equal(f.state.jobs[0].status, 'PROCESSING');
});

test('missing payment gateway reference is a recorded failure, never a synthetic refund', async () => {
  const f = fixture(); f.state.intents[0].gatewayIntentRef = null; const svc = service(f);
  assert.equal((await svc.compensateDecline(f.state.jobs[0].id)).status, 'FAILED');
  assert.equal(f.state.refunds.length, 0);
  assert.equal(f.state.gatewayRefunds.length, 0);
});

test('pending payment gateway answer cannot mark a refund or compensation successful', async () => {
  const f = fixture(); f.payments.refund = async () => ({ gateway: 'MOCK_PSP', reference: 'pending-ref', status: 'PENDING' });
  const svc = service(f);
  assert.equal((await svc.compensateDecline(f.state.jobs[0].id)).status, 'PENDING');
  assert.equal(f.state.refunds[0].status, 'PENDING');
  assert.equal(f.state.invoice.amountRefundedMinor, 0);
});

test('never send a captured charge to a different payment gateway', async () => {
  const f = fixture(); f.state.intents[0].gateway = 'EXTERNAL_PSP';
  const svc = service(f);
  assert.equal((await svc.compensateDecline(f.state.jobs[0].id)).status, 'FAILED');
  assert.equal(f.state.gatewayRefunds.length, 0);
  assert.equal(f.state.refunds.length, 0);
});

test('never send an external insurer authorization to the mock release adapter', async () => {
  const f = fixture({ amounts: [], insurer: [15500], paid: false });
  f.state.authorizations[0].gateway = 'EXTERNAL_INSURANCE';
  const svc = service(f);
  assert.equal((await svc.compensateDecline(f.state.jobs[0].id)).status, 'FAILED');
  assert.equal(f.state.gatewayReleases.length, 0);
  assert.equal(f.state.authorizations[0].status, 'APPROVED');
});

test('insurance gateway simulator exposes stable reversal contract and external mode fails closed', async () => {
  const { InsuranceGatewayService } = require(paths.insurance);
  const gateway = new InsuranceGatewayService();
  const original = process.env.INSURANCE_GATEWAY_PROVIDER;
  const originalNodeEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'test';
    process.env.INSURANCE_GATEWAY_PROVIDER = 'mock';
    const input = { idempotencyKey: 'decline-auth-1', authorizationReference: 'mock_pa_abc', amountMinor: 11900, currency: 'SAR' };
    const first = await gateway.releasePriorAuthorization(input);
    assert.equal(first.status, 'CANCELLED');
    assert.deepEqual(await gateway.releasePriorAuthorization(input), first);
    process.env.INSURANCE_GATEWAY_PROVIDER = 'external';
    await assert.rejects(gateway.releasePriorAuthorization(input), /not configured|unsupported|reversal/i);
    process.env.INSURANCE_GATEWAY_PROVIDER = 'mock';
    process.env.NODE_ENV = 'production';
    await assert.rejects(gateway.releasePriorAuthorization(input), /forbidden in production/i);
  } finally {
    if (original === undefined) delete process.env.INSURANCE_GATEWAY_PROVIDER; else process.env.INSURANCE_GATEWAY_PROVIDER = original;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = originalNodeEnv;
  }
});
