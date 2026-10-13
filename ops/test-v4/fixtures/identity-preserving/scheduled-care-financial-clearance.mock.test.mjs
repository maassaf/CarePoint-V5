import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 decideScheduledCareFinancialClearance as decide,
 decideTelehealthFinancialClearance as telemedicineOnly,
} from '../../../../services/api/src/modules/telehealth/telehealth-financial-clearance.engine.ts';

// All amounts and patients are synthetic. No payment processor or database.
const now = new Date('2026-10-13T12:00:00Z');
const appointment = {
 id: 'uat-app',patientId: 'uat-patient',providerId: 'uat-doctor',
 serviceId: 'uat-service',modality: 'CLINIC',status: 'CONFIRMED',
};
const snapshot = {
 appointmentId: appointment.id,patientId: appointment.patientId,
 providerId: appointment.providerId,serviceId: appointment.serviceId,
 modality: appointment.modality,totalMinor: 20000,currency: 'USD',
};
const invoice = {
 id: 'uat-invoice',appointmentId: appointment.id,patientId: appointment.patientId,
 providerId: appointment.providerId,currency: 'USD',totalMinor: 20000,
 patientResponsibilityMinor: 20000,insurerResponsibilityMinor: 0,
 amountPaidMinor: 20000,amountRefundedMinor: 0,balanceDueMinor: 0,
 status: 'PAID',
};
const receipt = {
 invoiceId: invoice.id,patientId:appointment.patientId,
 providerId:appointment.providerId,amountMinor: 20000,currency: 'USD',
};
const card = {
 now,appointment,snapshot,invoice,receipts:[receipt],pendingRefundCount:0,
 coverage:null,eligibility:null,authorization:null,
};
const coverage = {
 id:'uat-coverage',patientId:appointment.patientId,status:'ACTIVE',
 effectiveFrom:new Date('2026-01-01T00:00:00Z'),
 effectiveUntil:new Date('2027-11-01T00:00:00Z'),
};
const insurer = {
 ...card,
 invoice:{...invoice,patientResponsibilityMinor:0,insurerResponsibilityMinor:20000,
  amountPaidMinor:0,balanceDueMinor:0},
 receipts:[],
 coverage,
 eligibility:{
  appointmentId:appointment.id,coverageId:coverage.id,
  patientId:appointment.patientId,status:'ELIGIBLE',
  estimatedPatientMinor:0,estimatedInsurerMinor:20000,
  expiresAt:new Date('2026-12-31T00:00:00Z'),
 },
 authorization:{
  appointmentId:appointment.id,coverageId:coverage.id,
  patientId:appointment.patientId,status:'APPROVED',
  approvedAmountMinor:20000,validUntil:new Date('2026-12-31T00:00:00Z'),
 },
};
function home(e) {
 return {...e,
  appointment:{...e.appointment,modality:'HOME_VISIT'},
  snapshot:e.snapshot?{...e.snapshot,modality:'HOME_VISIT'}:null,
 };
}
const scenarios=[
 ['paid clinic with matched receipt',card,true,'CLEARED'],
 ['verified insurer authorization clinic',insurer,true,'CLEARED'],
 ['paid home visit with matched receipt',home(card),true,'CLEARED'],
 ['verified insurer authorization home visit',home(insurer),true,'CLEARED'],
 ['unpaid clinic',{...card,invoice:{...invoice,amountPaidMinor:0,balanceDueMinor:20000},receipts:[]},
  false,'PATIENT_PAYMENT_PENDING'],
 ['unpaid home',home({...card,invoice:{...invoice,amountPaidMinor:0,balanceDueMinor:20000},receipts:[]}),
  false,'PATIENT_PAYMENT_PENDING'],
 ['receipt missing home',home({...card,receipts:[]}),false,'PATIENT_PAYMENT_UNVERIFIED'],
 ['different patient receipt',home({...card,receipts:[{...receipt,patientId:'wrong-patient'}]}),
  false,'PATIENT_PAYMENT_UNVERIFIED'],
 ['wrong service on clinic snapshot',{...card,snapshot:{...snapshot,serviceId:'wrong-service'}},
  false,'BILLING_INCONSISTENT'],
 ['forged home snapshot',{...home(card),snapshot},false,'BILLING_INCONSISTENT'],
 ['incorrect patient insurer',home({...insurer,eligibility:{...insurer.eligibility,patientId:'other'}}),
  false,'ELIGIBILITY_NOT_CONFIRMED'],
 ['invalid prior authorization amount',home({...insurer,authorization:{...insurer.authorization,approvedAmountMinor:5000}}),
  false,'PRIOR_AUTHORIZATION_NOT_CONFIRMED'],
 ['missing insurer policy',{...insurer,coverage:null},false,'COVERAGE_NOT_ACTIVE'],
 ['policy expired',{...insurer,coverage:{...coverage,effectiveUntil:new Date('2026-10-01T00:00:00Z')}},
  false,'COVERAGE_NOT_ACTIVE'],
 ['refund on clinic',{...card,invoice:{...invoice,amountRefundedMinor:100}},false,'REFUND_REQUIRES_REVIEW'],
 ['cancelled visit',{...card,appointment:{...appointment,status:'CANCELLED'}},false,'APPOINTMENT_NOT_CONFIRMED'],
 ['missing home invoice',home({...card,invoice:null}),false,'BILLING_RECORD_MISSING'],
 ['missing home snapshot',home({...card,snapshot:null}),false,'BILLING_RECORD_MISSING'],
 ['transport cannot reuse scheduled visit policy',{
  ...card,appointment:{...appointment,modality:'MEDICAL_TRANSPORT'},
  snapshot:{...snapshot,modality:'MEDICAL_TRANSPORT'},
 },false,'APPOINTMENT_NOT_CONFIRMED'],
 ['no implicit emergency override',{
  ...card,appointment:{...appointment,modality:'EMERGENCY_AMBULANCE'},
  snapshot:{...snapshot,modality:'EMERGENCY_AMBULANCE'}
 },false,'APPOINTMENT_NOT_CONFIRMED'],
 ['explicit zero priced clinic',{
  ...card,
  snapshot:{...snapshot,totalMinor:0},
  invoice:{...invoice,totalMinor:0,patientResponsibilityMinor:0,amountPaidMinor:0,balanceDueMinor:0},
  receipts:[]
 },true,'CLEARED'],
];
for(const [name,evidence,expected,reason] of scenarios){
 test(name,()=>{
  assert.deepEqual(decide(evidence),{cleared:expected,reason});
  if(['CLINIC','HOME_VISIT'].includes(evidence.appointment.modality)){
    assert.deepEqual(telemedicineOnly(evidence),{
      cleared:false,reason:'APPOINTMENT_NOT_CONFIRMED'
    },'Existing telemedicine join gate must stay telemedicine-only');
  }
 });
}
