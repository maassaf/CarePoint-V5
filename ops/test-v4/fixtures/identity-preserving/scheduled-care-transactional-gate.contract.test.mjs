import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const repo=(relative)=>readFileSync(new URL('../../../../'+relative,import.meta.url),'utf8');
const gate=repo('services/api/src/modules/telehealth/scheduled-care-financial-gate.ts');
const clinical=repo('services/api/src/modules/clinical/clinical.service.ts');
const field=repo('services/api/src/modules/other-provider-workspace/provider-field-jobs.module.ts');
const telehealth=repo('services/api/src/modules/telehealth/telehealth.service.ts');
function method(source,start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,'Expected method signature and boundary');
 return source.slice(a,b);
}
test('scheduled-care gate requires explicit opt-in and does not silently change active V4',()=>{
 assert.match(gate,/CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED/);
 assert.match(gate,/\.trim\(\)\.toLowerCase\(\) === "true"/);
 assert.match(gate,/if \(!scheduledCareFinancialGateEnabled\(\)\) return/);
});
test('scheduled-care finance gate rejects unsupported emergency and transport modes',()=>{
 assert.match(gate,/\["CLINIC", "HOME_VISIT"\]/);
 assert.match(gate,/cannot authorize this modality/);
 assert.doesNotMatch(gate,/EMERGENCY_BYPASS|TRANSPORT_BYPASS/);
});
test('telemedicine gateway also counts pending refunds before admitting a patient',()=>{
 assert.match(telehealth,/paymentRefund\.count/);
 assert.match(telehealth,/status: "PENDING"/);
 assert.match(telehealth,/pendingRefundCount/);
});

test('scheduled-care gate checks pending refunds inside the caller transaction',()=>{
 assert.match(gate,/tx\.paymentRefund\.count/);
 assert.match(gate,/status: "PENDING"/);
 assert.match(gate,/pendingRefundCount/);
});

test('transactional gate reads billing, receipts, eligibility and authorization from the transaction only',()=>{
 for(const name of ['invoice.findUnique','pricingSnapshot.findUnique','paymentReceipt.findMany',
 'insuranceEligibilityCheck.findFirst','insuranceCoverage.findUnique','priorAuthorization.findFirst'])
 assert.ok(gate.includes('tx.'+name),name);
 assert.match(gate,/decideScheduledCareFinancialClearance/);
 assert.match(gate,/ConflictException.*Financial clearance required|new ConflictException\("Financial clearance required/);
 assert.doesNotMatch(gate,/\.create\(|\.update\(|\.delete\(/);
});
test('clinic/home clinical record write checks finances after lock and before encrypted record creation',()=>{
 const s=method(clinical,'async writeRecord(', 'async getEncounter(');
 const iLock=s.indexOf('FOR UPDATE');
 const iGate=s.indexOf('await assertScheduledCareFinancialClearance(tx, locked)');
 const iCreate=s.indexOf('tx.clinicalRecord.create(');
 assert.ok(iLock>=0&&iLock<iGate&&iGate<iCreate);
 assert.match(s,/locked\.modality === "CLINIC" \|\| locked\.modality === "HOME_VISIT"/);
});
test('clinic/home encounter finalization rechecks billing after lock and before status completion',()=>{
 const s=method(clinical,'async finalizeEncounter(', 'private async timelineForPatient(');
 const iLock=s.indexOf('FOR UPDATE');
 const iGate=s.indexOf('await assertScheduledCareFinancialClearance(tx, locked)');
 const iCompleted=s.indexOf('tx.appointment.update(');
 assert.ok(iLock>=0&&iLock<iGate&&iGate<iCompleted);
});
test('home-visit job completion gates authorization before appointment becomes completed',()=>{
 const s=method(field,'async complete(', 'private async appendEventWithRetry(');
 const iLock=s.indexOf('this.lockAndReload(tx, provider.id, source)');
 const iCheck=s.indexOf('await assertScheduledCareFinancialClearance(tx, appointment)');
 const iComplete=s.indexOf('tx.appointment.updateMany(');
 assert.ok(iLock>=0&&iLock<iCheck&&iCheck<iComplete);
 assert.match(s,/appointment\.providerId !== provider\.id/);
 assert.match(s,/appointment\.modality !== "HOME_VISIT"/);
});
test('home-visit arrival signal cannot be recorded before clearance',()=>{
 const s=method(field,'private async appendEventWithRetry(', 'private async appendEventInTransaction(');
 const iLock=s.indexOf('this.lockAndReload(tx, source.providerId, source)');
 const iGate=s.indexOf('await assertScheduledCareFinancialClearance(tx, appointment)');
 const iEvent=s.indexOf('await this.appendEventInTransaction(');
 assert.ok(iLock>=0&&iLock<iGate&&iGate<iEvent);
 assert.match(s,/locked.sourceType === "HOME_VISIT" && eventType === "ARRIVAL_CONFIRMED"/);
});
test('no financial gate is injected into emergency or transport dispatch flows',()=>{
 const transport=repo('services/api/src/modules/transport/transport.module.ts');
 assert.doesNotMatch(transport,/assertScheduledCareFinancialClearance/);
 assert.doesNotMatch(field.slice(field.indexOf('} else {',field.indexOf('async complete('))),
 /assertScheduledCareFinancialClearance\(tx, locked\)/);
});
