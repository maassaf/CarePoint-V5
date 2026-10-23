import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const base = fileURLToPath(new URL('../src/modules/scheduling/', import.meta.url));
const read = (name) => readFileSync(`${base}/${name}`, 'utf8');

test('provider and patient appointment listings enrich only records returned by scoped scheduling queries', () => {
  const module = read('scheduling.module.ts');
  assert.match(module, /class ProviderAppointmentsController/);
  assert.match(module, /class BookingController/);
  assert.match(module, /this\.careStart\.present\(await this\.release1\.listProviderAppointments\(/);
  assert.match(module, /this\.careStart\.present\(await this\.release1\.listPatientAppointments\(/);
  assert.match(module, /providers: \[[^\]]*CareStartEligibilityService/);
  assert.match(module, /exports: \[CareStartEligibilityService\]/);
  assert.match(module, /ProfessionalDecisionReadService/);
});

test('read service batches all financial joins and reuses the existing scheduled-care clearance policy', () => {
  const source = read('professional-decision-read.service.ts');
  for (const table of [
    'appointmentProfessionalDecisionEvent.findMany', 'invoice.findMany', 'pricingSnapshot.findMany',
    'paymentReceipt.findMany', 'paymentRefund.findMany', 'insuranceEligibilityCheck.findMany',
    'insuranceCoverage.findMany', 'priorAuthorization.findMany', 'professionalDeclineCompensationJob.findMany',
  ]) assert.ok(source.includes(table), `Missing ${table}`);
  assert.match(source, /decideScheduledCareFinancialClearance/);
  assert.match(source, /presentProfessionalAppointment/);
  assert.match(source, /if \(!rows\.length\) return/);
  assert.doesNotMatch(source, /paymentRefund\.(create|update)|invoice\.update/);
});
