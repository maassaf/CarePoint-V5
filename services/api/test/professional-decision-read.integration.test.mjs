import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const ts = require('typescript');
const oldLoad = Module._load;
const oldTs = require.extensions['.ts'];

test('real read service batches finance evidence and projects scoped card, insurance and legacy appointments', async (t) => {
  require.extensions['.ts'] = (module, path) => module._compile(ts.transpileModule(readFileSync(path, 'utf8'), {
    fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true },
  }).outputText, path);
  Module._load = function (request, parent, isMain) {
    if (request === '../../infrastructure/prisma/prisma.module' && parent?.filename.endsWith('professional-decision-read.service.ts')) {
      return { PrismaService: class MockPrismaService {} };
    }
    return oldLoad.apply(this, arguments);
  };
  t.after(() => { Module._load = oldLoad; require.extensions['.ts'] = oldTs; });

  const modulePath = fileURLToPath(new URL('../src/modules/scheduling/professional-decision-read.service.ts', import.meta.url));
  const { ProfessionalDecisionReadService } = require(modulePath);
  const paid = { id: 'paid', patientId: 'patient', providerId: 'provider', serviceId: 'service',
    modality: 'CLINIC', status: 'CONFIRMED', professionalDecisionStatus: 'ACCEPTED' };
  const insured = { ...paid, id: 'insured', modality: 'HOME_VISIT', professionalDecisionStatus: 'PENDING' };
  const legacy = { ...paid, id: 'legacy', professionalDecisionStatus: null };
  const invoices = [
    { id: 'inv-paid', appointmentId: paid.id, patientId: 'patient', providerId: 'provider', currency: 'SAR',
      totalMinor: 15500, patientResponsibilityMinor: 15500, insurerResponsibilityMinor: 0,
      amountPaidMinor: 15500, amountRefundedMinor: 0, balanceDueMinor: 0, status: 'PAID' },
    { id: 'inv-insured', appointmentId: insured.id, patientId: 'patient', providerId: 'provider', currency: 'SAR',
      totalMinor: 17000, patientResponsibilityMinor: 5100, insurerResponsibilityMinor: 11900,
      amountPaidMinor: 5100, amountRefundedMinor: 0, balanceDueMinor: 0, status: 'PAID' },
  ];
  const snapshots = [
    { appointmentId: 'paid', patientId: 'patient', providerId: 'provider', serviceId: 'service',
      modality: 'CLINIC', totalMinor: 15500, currency: 'SAR' },
    { appointmentId: 'insured', patientId: 'patient', providerId: 'provider', serviceId: 'service',
      modality: 'HOME_VISIT', totalMinor: 17000, currency: 'SAR' },
  ];
  const receipts = [
    { invoiceId: 'inv-paid', patientId: 'patient', providerId: 'provider', amountMinor: 15500, currency: 'SAR' },
    { invoiceId: 'inv-insured', patientId: 'patient', providerId: 'provider', amountMinor: 5100, currency: 'SAR' },
  ];
  const events = [{ id: 'event-paid', appointmentId: 'paid', actorAccountId: 'doctor',
    decidedAt: new Date('2026-10-23T12:00:00Z') }];
  const eligibilities = [{ appointmentId: 'insured', coverageId: 'coverage', patientId: 'patient',
    status: 'ELIGIBLE', estimatedPatientMinor: 5100, estimatedInsurerMinor: 11900,
    expiresAt: new Date('2026-11-30T00:00:00Z'), checkedAt: new Date('2026-10-23T12:00:00Z'), createdAt: new Date() }];
  const coverages = [{ id: 'coverage', patientId: 'patient', status: 'ACTIVE',
    effectiveFrom: new Date('2026-01-01T00:00:00Z'), effectiveUntil: new Date('2026-12-31T00:00:00Z') }];
  const authorizations = [{ appointmentId: 'insured', coverageId: 'coverage', patientId: 'patient',
    status: 'APPROVED', approvedAmountMinor: 11900, validUntil: new Date('2026-11-30T00:00:00Z'), createdAt: new Date() }];
  const fixtures = { appointmentProfessionalDecisionEvent: events, invoice: invoices,
    pricingSnapshot: snapshots, insuranceEligibilityCheck: eligibilities, paymentReceipt: receipts,
    paymentRefund: [], insuranceCoverage: coverages, priorAuthorization: authorizations,
    professionalDeclineCompensationJob: [] };
  const calls = [];
  const db = Object.fromEntries(Object.entries(fixtures).map(([table, rows]) => [table, {
    findMany: async ({ where }) => {
      calls.push({ table, where });
      return rows.filter((row) => Object.entries(where ?? {}).every(([field, filter]) =>
        (typeof filter === 'object' && filter && 'in' in filter)
          ? filter.in.includes(row[field]) : field === 'status' ? row.status === filter : true));
    },
  }]));
  db.appointment = { findUnique: async ({ where }) => where.id === 'paid' ? paid : null };

  const result = await new ProfessionalDecisionReadService(db).present([paid, insured, legacy]);
  assert.equal(result.length, 3);
  assert.deepEqual(result.map((item) => item.financialClearance.cleared), [true, true, false]);
  assert.deepEqual(result.map((item) => item.professionalDecisionStatus), ['ACCEPTED', 'PENDING', null]);
  assert.equal(result[0].professionalDecidedBy, 'doctor');
  assert.equal(result[2].professionalDecidedBy, null);
  const readback = await new ProfessionalDecisionReadService(db).decisionReadback('paid');
  assert.deepEqual(readback, { financialClearance: { cleared: true, reason: 'CLEARED' }, compensationStatus: null });
  assert.equal(calls.length, 18, 'nine batched queries for list and nine for independent decision readback');
  for (const [index, call] of calls.entries()) {
    if ('appointmentId' in call.where) {
      assert.deepEqual(call.where.appointmentId.in,
        index < 9 ? ['paid', 'insured', 'legacy'] : ['paid']);
    }
  }
});
