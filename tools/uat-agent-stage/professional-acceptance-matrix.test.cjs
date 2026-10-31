'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');

// Mutations these tests catch: a missing Cartesian scenario, duplicated IDs,
// conflating financial clearance with provider acceptance, or manufactured PASS.
const target=()=>require('./professional-acceptance-matrix.cjs');

test('covers all 36 distinct modality × finance × professional-decision scenarios',()=>{
 const {buildMatrix,validateMatrixCoverage}=target();
 const rows=buildMatrix();
 assert.equal(rows.length,36);
 assert.equal(new Set(rows.map(r=>r.id)).size,36);
 assert.equal(new Set(rows.map(r=>[r.modality,r.finance,r.decision].join('|'))).size,36);
 assert.deepEqual(rows.filter(r=>r.modality==='TELEMEDICINE').map(r=>r.finance)
  .reduce((acc,f)=>(acc[f]=(acc[f]||0)+1,acc),{}),
  {CARD:3,CASH:3,INSURANCE_100:3,INSURANCE_70_30:3});
 assert.deepEqual(validateMatrixCoverage(rows),{complete:true,duplicates:[],missing:[],unsupported:[]});
});

test('declines always disallow care start and require evidence of non-start',()=>{
 const {buildMatrix}=target();
 const rows=buildMatrix();
 for(const r of rows.filter(x=>x.decision!=='ACCEPT')){
  assert.equal(r.expectedDecisionStatus,'DECLINED');
  assert.equal(r.expectedCanStartCare,'FALSE');
  assert.match(r.evidenceRequired,/server start gate/i);
 }
 for(const r of rows.filter(x=>x.decision==='ACCEPT')){
  assert.equal(r.expectedDecisionStatus,'ACCEPTED');
  assert.equal(r.expectedCanStartCare,'CONDITIONAL');
 }
});

test('before-payment decline forbids a captured charge; after-payment decline verifies compensation',()=>{
 const {buildMatrix}=target();
 const rows=buildMatrix();
 for(const r of rows.filter(x=>x.decision==='DECLINE_BEFORE_PAYMENT')){
  assert.equal(r.expectedFinancialResult,'NO_CHARGE_OR_AUTHORIZATION');
  assert.match(r.evidenceRequired,/absence of charge/i);
 }
 for(const r of rows.filter(x=>x.decision==='DECLINE_AFTER_PAYMENT')){
  assert.equal(r.expectedFinancialResult,'COMPENSATION_RECONCILED');
  assert.match(r.evidenceRequired,/compensation status and source jobs/i);
 }
});

test('all cases remain unexecuted and product support unverified until evidence is gathered',()=>{
 const {buildMatrix}=target();
 for(const r of buildMatrix()){
  assert.equal(r.status,'NOT_RUN');
  assert.equal(r.support,'UNVERIFIED');
  assert.equal(r.runId,'');
  assert.equal(r.appointmentId,'');
  assert.equal(r.visualSha256,'');
  assert.equal(r.paymentId,'');
  assert.equal(r.insurerAuthorizationId,'');
 }
});

test('a missing and a duplicate combination are detected independently',()=>{
 const {buildMatrix,validateMatrixCoverage}=target();
 const original=buildMatrix();
 const missing=validateMatrixCoverage(original.slice(1));
 assert.equal(missing.complete,false);
 assert.equal(missing.missing.length,1);
 assert.equal(missing.duplicates.length,0);
 const duplicated=validateMatrixCoverage([...original,original[0]]);
 assert.equal(duplicated.complete,false);
 assert.equal(duplicated.duplicates.length,1);
});
