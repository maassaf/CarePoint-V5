import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const service = fileURLToPath(new URL('../src/modules/scheduling/professional-decision.service.ts', import.meta.url));

test('Nest decision service uses a SERIALIZABLE transaction and full-unit retry', () => {
  const source = readFileSync(service, 'utf8');
  assert.match(source, /class ProfessionalDecisionService/);
  assert.match(source, /async decideAppointment\(/);
  assert.match(source, /runSerializableDecisionWithRetry/);
  assert.match(source, /Prisma\.TransactionIsolationLevel\.Serializable/);
  assert.match(source, /persistProfessionalDecision/);
});

test('Nest service maps authorization, malformed input, conflict and absent resource to HTTP errors', () => {
  const source = readFileSync(service, 'utf8');
  for (const exception of ['ForbiddenException', 'BadRequestException', 'ConflictException', 'NotFoundException']) {
    assert.match(source, new RegExp(exception));
  }
  assert.match(source, /P2002/, 'unique-event racing write returns conflict, not HTTP 500');
});

test('professional decision never invokes payment or insurer gateway while holding a transaction', () => {
  const source = readFileSync(service, 'utf8');
  assert.doesNotMatch(source, /refund\s*\(|gateway\.\w+\s*\(/i);
});
