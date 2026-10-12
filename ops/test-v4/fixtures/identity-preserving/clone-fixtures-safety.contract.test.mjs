import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
const here=dirname(fileURLToPath(import.meta.url));
const read=name=>readFileSync(join(here,name),'utf8');
test('clone reset protects existing identities',()=>{
 const sql=read('reset-operational-clone-only.sql');
 assert.match(sql,/current_database\(\) <> 'carepoint_v4_regen_audit_20261012'/);
 assert.match(sql,/BEGIN;/);assert.match(sql,/COMMIT;/);
 assert.match(sql,/count\(\*\) FROM "User"/);
 assert.match(sql,/count\(\*\) FROM "ProviderCredential"/);
 const list=sql.match(/TRUNCATE TABLE([\s\S]*?)RESTART IDENTITY CASCADE;/)?.[1];
 assert.ok(list,'requires explicit operational-only roots');
 for(const name of ['User','Provider','PatientProfile','DoctorProfile','ProviderCredential','AuthSession']) {
  assert.ok(!list.includes('"'+name+'"'),'must not reset '+name);
 }
});
test('generation is guarded and uses existing price/invoice trigger',()=>{
 const sql=read('generate-operational-fixtures-clone.sql');
 assert.match(sql,/current_database\(\) <> 'carepoint_v4_regen_audit_20261012'/);
 assert.match(sql,/pg_advisory_xact_lock/);
 assert.match(sql,/BEGIN;/);assert.match(sql,/COMMIT;/);
 assert.match(sql,/created atomically by the active/);
 assert.ok(!sql.includes('INSERT INTO "PricingSnapshot"'));
 assert.ok(!sql.includes('INSERT INTO "Invoice"'));
});
test('payment and transport assertions prevent unsafe fixtures',()=>{
 const sql=read('generate-operational-fixtures-clone.sql');
 for(const text of ['Historical visit/payment mismatch','Historical visit was paid too late',
  'Transport assigned before service and financial gate',
  'Overlapping patient/provider appointments discovered',
  'Paid transactions missing receipts','Insufficient approved insurance/payment fixture coverage']) {
  assert.ok(sql.includes(text),text);
 }
 assert.ok(sql.includes('Fixture modalities must cover telemedicine, clinic, and home visits'));
 assert.ok(sql.includes('SYNTHETIC_HISTORY_ENCOUNTER_IMPORTED'));
 assert.ok(sql.includes('Preparation tasks must match confirmed visit modality and defaults'));
 assert.ok(sql.includes('Synthetic approved insurance must cover all three visit modalities'));
 assert.ok(sql.includes('clinicalSignature'));
  for(const table of ['InsuranceEligibilityCheck','PriorAuthorization','PaymentIntent','PaymentReceipt']) {
  assert.ok(sql.includes('INSERT INTO "'+table+'"'),table);
 }
});

test('read-only database verifier preserves immutable audit-chain evidence',()=>{
 const sql=read('verify-isolated-clone.sql');
 assert.ok(sql.includes('BEGIN TRANSACTION READ ONLY'));
 assert.ok(sql.includes("current_database()<>'carepoint_v4_regen_audit_20261012'"));
 assert.ok(sql.includes('AuditIntegrityRecord'));
 assert.ok(sql.includes('AuditIntegrityHead'));
 assert.ok(sql.includes('lag("eventHash")'));
 assert.ok(sql.includes('PRESERVED_LEGACY_AUDIT_REFERENCE'));
 assert.ok(!sql.includes('TRUNCATE TABLE'));
 assert.ok(!sql.includes('DELETE FROM'));
});
test('authenticated UAT script refuses public endpoints and requires external credentials',()=>{
 const script=read('patient-prep-authenticated-uat.mjs');
 assert.ok(script.includes("const BASE = 'http://carepoint-v4-uat-api-20261012:4200/api/v1'"));
 assert.ok(script.includes("env.CAREPOINT_UAT_API_BASE !== BASE"));
 assert.ok(script.includes('RUN_ISOLATED_V4_PREP_UAT'));
 assert.ok(script.includes('CAREPOINT_UAT_EXPECTED_SHA'));
 assert.ok(script.includes('CAREPOINT_PILOT_FIXTURE_PASSWORD'));
 assert.ok(script.includes('CAREPOINT_UAT_ALLOW_MUTATION'));
 assert.ok(!script.includes('https://forgejo.'));
});
