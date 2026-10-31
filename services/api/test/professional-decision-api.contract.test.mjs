import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src/modules/scheduling/', import.meta.url));
const read = (relative) => readFileSync(`${root}/${relative}`, 'utf8');
const openapi = fileURLToPath(new URL('../../../docs/uat/professional-acceptance-decision.openapi.yaml', import.meta.url));

test('provider decision has an authenticated POST route with provider permission and scoped principal', () => {
  const route = read('professional-decision.controller.ts');
  assert.match(route, /@Controller\("provider\/appointments"\)/);
  assert.match(route, /@Post\(":appointmentId\/decision"\)/);
  assert.match(route, /@RequirePermissions\("PROVIDER_MANAGE_AVAILABILITY"\)/);
  assert.match(route, /@CurrentPrincipal\(\)/);
  assert.match(route, /this\.decisions\.decideAppointment\(appointmentId, principal/);
  assert.doesNotMatch(route, /@Public\(\)/);
});

test('decision route validates a closed input DTO and delegates no patient-supplied provider identity', () => {
  const route = read('professional-decision.controller.ts');
  const dto = read('dto/professional-decision.dto.ts');
  assert.match(route, /parseProfessionalDecisionBody\(body\)/);
  assert.match(dto, /BadRequestException/);
  assert.match(dto, /idempotencyKey/);
  assert.match(dto, /DECLINE_REASON_REQUIRED/);
  assert.match(dto, /Object\.keys\(value\)/);
  assert.doesNotMatch(dto, /providerId/);
});

test('decision response includes separately sourced financial clearance and compensation state', () => {
  const route = read('professional-decision.controller.ts');
  const reads = read('professional-decision-read.service.ts');
  assert.match(route, /this\.decisionReads\.decisionReadback\(appointmentId\)/);
  assert.match(reads, /async decisionReadback\(appointmentId: string\)/);
  assert.match(reads, /financialClearance:/);
  assert.match(reads, /compensationStatus:/);
});

test('scheduling module registers decision controller and injectable transaction service', () => {
  const module = read('scheduling.module.ts');
  assert.match(module, /ProfessionalDecisionController/);
  assert.match(module, /ProfessionalDecisionService/);
  assert.match(module, /controllers:\s*\[[^\]]*ProfessionalDecisionController/);
  assert.match(module, /providers:\s*\[[^\]]*ProfessionalDecisionService/);
});

test('existing patient and provider agenda routes remain in place', () => {
  const module = read('scheduling.module.ts');
  assert.match(module, /@RequirePermissions\("PATIENT_MANAGE_APPOINTMENT"\) @Get\("me"\)/);
  assert.match(module, /@RequirePermissions\("PROVIDER_MANAGE_AVAILABILITY"\) @Get\(\)/);
});

test('versioned OpenAPI request, idempotency and error contract matches the registered route', () => {
  const yaml = readFileSync(openapi, 'utf8');
  assert.match(yaml, /openapi: 3\.1\.0/);
  assert.match(yaml, /\/provider\/appointments\/\{appointmentId\}\/decision:/);
  for (const code of ['200', '400', '401', '403', '404', '409', '503']) {
    assert.ok(yaml.includes(`'${code}':`), `Missing ${code} response contract`);
  }
  assert.match(yaml, /bearerAuth/);
  assert.match(yaml, /additionalProperties: false/);
  assert.match(yaml, /financialClearance:/);
  assert.match(yaml, /compensationStatus:/);
});
