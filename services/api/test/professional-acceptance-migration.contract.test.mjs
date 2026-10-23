import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const schema = readFileSync(resolve(apiRoot, 'prisma/schema.prisma'), 'utf8');
const migrationPath = resolve(
  apiRoot,
  'prisma/migrations/20261023000000_professional_decision/migration.sql',
);

function block(kind, name) {
  const match = schema.match(new RegExp(`^${kind} ${name} \\{([\\s\\S]*?)^\\}`, 'm'));
  assert.ok(match, `${kind} ${name} must be defined`);
  return match[1];
}

test('professional decision enum supports pending and two terminal outcomes', () => {
  const values = block('enum', 'ProfessionalDecisionStatus');
  for (const outcome of ['PENDING', 'ACCEPTED', 'DECLINED']) {
    assert.match(values, new RegExp(`^\\s*${outcome}\\s*$`, 'm'));
  }
});

test('legacy appointments retain nullable decision state without invented acceptance', () => {
  const appointment = block('model', 'Appointment');
  assert.match(appointment, /professionalDecisionStatus\s+ProfessionalDecisionStatus\?/);
  assert.doesNotMatch(appointment, /professionalDecisionStatus[^\n]*@default/);
  assert.match(appointment, /professionalDecisionEvent\s+AppointmentProfessionalDecisionEvent\?/);
});

test('standard patient booking explicitly starts with PENDING professional decision', () => {
  const source = readFileSync(resolve(apiRoot, 'src/modules/scheduling/scheduling.service.ts'), 'utf8');
  assert.equal((source.match(/\bappointment\.create\(/g) ?? []).length, 1);
  assert.ok(/status:\s*"REQUESTED",\s*professionalDecisionStatus:\s*"PENDING"/.test(source), 'standard booking must persist PENDING');
});

test('contextual patient booking explicitly starts with PENDING professional decision', () => {
  const source = readFileSync(resolve(apiRoot, 'src/modules/scheduling/release1-contextual-booking.service.ts'), 'utf8');
  assert.equal((source.match(/\bappointment\.create\(/g) ?? []).length, 1);
  assert.ok(/status:\s*"REQUESTED",\s*professionalDecisionStatus:\s*"PENDING"/.test(source), 'contextual booking must persist PENDING');
});

test('one immutable terminal event per appointment, with unique replay key', () => {
  const event = block('model', 'AppointmentProfessionalDecisionEvent');
  assert.match(event, /appointmentId\s+String\s+@unique/);
  assert.match(event, /idempotencyKey\s+String\s+@unique/);
  assert.match(event, /actorAccountId\s+String/);
  assert.match(event, /decision\s+ProfessionalDecisionStatus/);
  assert.match(event, /reason\s+String\?/);
  assert.match(event, /decidedAt\s+DateTime/);
});

test('each compensation source can have at most one resumable job per decision', () => {
  const job = block('model', 'ProfessionalDeclineCompensationJob');
  assert.match(job, /decisionEventId\s+String/);
  assert.match(job, /sourceKind\s+ProfessionalCompensationSourceKind/);
  assert.match(job, /sourceRef\s+String/);
  assert.match(job, /status\s+ProfessionalCompensationStatus/);
  assert.match(job, /attemptCount\s+Int/);
  assert.match(job, /@@unique\(\[decisionEventId,\s*sourceKind,\s*sourceRef\],\s*map:\s*"profacc_comp_source_unique"\)/);
});

test('SQL migration is additive and never backfills historical acceptance', () => {
  assert.ok(existsSync(migrationPath), 'additive migration must exist');
  const sql = readFileSync(migrationPath, 'utf8');
  assert.match(sql, /ALTER TABLE "Appointment" ADD COLUMN "professionalDecisionStatus"/);
  assert.doesNotMatch(sql, /ALTER TABLE "Appointment"[^;]*\bDEFAULT\s+'ACCEPTED'/i);
  assert.match(sql, /CREATE TABLE "AppointmentProfessionalDecisionEvent"/);
  assert.match(sql, /CREATE TABLE "ProfessionalDeclineCompensationJob"/);
  assert.match(sql, /CREATE UNIQUE INDEX "profacc_comp_source_unique"/);
  assert.doesNotMatch(sql, /\b(TRUNCATE|DROP TABLE|DELETE FROM|UPDATE "Appointment")\b/i);
});
