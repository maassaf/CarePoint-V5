/**
 * Exact, source-derived 52-case CarePoint V4 revalidation selection.
 * This is an inventory integrity check only, NEVER an executable UAT/PASS gate.
 */
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const source = JSON.parse(readFileSync(new URL('../docs/testing/v4-risk-selected-52-revalidation.json',import.meta.url),'utf8'));
const historic = readFileSync(new URL('../ops/test-v4/UAT_PAGE_BY_PAGE.md',import.meta.url),'utf8');
const negative = JSON.parse(readFileSync(new URL('../docs/testing/v4-negative-regression-inventory.json',import.meta.url),'utf8'));
const expectedIds=Object.freeze({
  environment: ['UAT-0001','UAT-0002','UAT-0003','UAT-0004'],
  admin: ['ADM-UAT-001','ADM-UAT-003','ADM-UAT-004','ADM-UAT-005','ADM-UAT-007','ADM-UAT-008','ADM-UAT-010','ADM-UAT-011','ADM-UAT-012','ADM-UAT-014','ADM-UAT-016','ADM-UAT-020'],
  patient: ['PAT-UAT-001','PAT-UAT-002','PAT-UAT-003','PAT-UAT-004','PAT-UAT-007','PAT-UAT-009','PAT-UAT-010','PAT-UAT-011','PAT-UAT-014','PAT-UAT-015','PAT-UAT-016','PAT-UAT-018','PAT-UAT-019'],
  doctor: ['DOC-UAT-001','DOC-UAT-004','DOC-UAT-005','DOC-UAT-006','DOC-UAT-008','DOC-UAT-009','DOC-UAT-010','DOC-UAT-012'],
  provider: ['PRV-UAT-001','PRV-UAT-004','PRV-UAT-005','PRV-UAT-006','PRV-UAT-008','PRV-UAT-012'],
  transport: ['TRN-UAT-001','TRN-UAT-002','TRN-UAT-003','TRN-UAT-004','TRN-UAT-007','TRN-UAT-008','TRN-UAT-016','TRN-UAT-018','TRN-UAT-019'],
});
const expectedFlat=Object.values(expectedIds).flat();

function collectHistory(text){
 const rows=new Map();
 for(const line of text.split(/\r?\n/)){
   const m=line.match(/^\| ((?:UAT-\d{4}|(?:ADM|PAT|DOC|PRV|TRN)-UAT-\d{3})) \| ([^|]+) \| ([^|]+) \| ([A-Z_]+) \|\s*$/);
   if(!m)continue;
   const [,id,page,legacyExpected,status]=m;
   if(rows.has(id))throw new Error('Duplicate historical UAT case '+id);
   if(status!=='PASS')throw new Error('Known historical PASS record changed: '+id);
   rows.set(id,{id,page:page.trim(),legacyExpected:legacyExpected.trim(),historicalStatus:status});
 }
 if(rows.size!==90)throw new Error('Historical UAT expected 90 cases; got '+rows.size);
 return rows;
}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
export function validateRiskSelected52(input=source,legacyText=historic,negativeInventory=negative){
 if(!input||input.schemaVersion!==1||input.program!=='CarePoint-V4-52-risk-prioritized-revalidation'
     ||!Array.isArray(input.selectedCases)||!Array.isArray(input.retainedBacklogCases)
     ||input.selectionDate!=='2026-11-13'){
    throw new Error('Unsupported or missing risk-prioritized 52-case program');
 }
 if(input.sourceHistoricalSha!=='901d9355d40ab7467a6467c0fae515a1f6db473a'||
   !/^[0-9a-f]{40}$/.test(input.targetCandidateSha)||
   input.sourceLedger!=='ops/test-v4/UAT_PAGE_BY_PAGE.md'){
   throw new Error('Historical or candidate SHA provenance changed');
 }
 if(input.sourceHistoricalSha===input.targetCandidateSha){
   throw new Error('The historical UAT and candidate SHA must differ');
 }
 if(!same(input.countsByDomain,Object.fromEntries(Object.entries(expectedIds).map(([key,ids])=>[key,ids.length])))
   ||input.selectedCount!==52||input.notSelectedCount!==38||
   input.selectedCases.length!==52||input.retainedBacklogCases.length!==38)
   throw new Error('Exact 52/38 distribution changed');
 if(!same(input.selectedCases.map(x=>x.id),expectedFlat))
   throw new Error('Exact approved 52-case selection/order changed');
 const rows=collectHistory(legacyText), selected=new Set(expectedFlat);
 const deferred=[...rows.keys()].filter(id=>!selected.has(id));
 if(!same(input.retainedBacklogCases.map(x=>x.id),deferred))
    throw new Error('The 38 unselected historical cases must remain in the backlog');
 for(const [k,ids] of Object.entries(expectedIds)){
  const scoped=input.selectedCases.filter(x=>x.domain===k);
  if(!same(scoped.map(x=>x.id),ids))throw new Error('UAT domain case selection mismatch: '+k);
 }
 for(const item of input.selectedCases){
  const original=rows.get(item.id);
  if(!original||!same([item.page,item.legacyExpected,item.historicalStatus],
    [original.page,original.legacyExpected,original.historicalStatus]))
      throw new Error('Historical page, expected result or PASS provenance altered: '+item.id);
  if(!['P0','P1'].includes(item.priority)||
    !['clinical_integrity','financial_integrity','security_or_session','critical_functional'].includes(item.focus)||
    !Array.isArray(item.conditionalPolicyLimits)||
    item.conditionalPolicyLimits.some(x=>!/^DEC-0[1-5]: /.test(x))||
    item.candidateStatus!=='NOT_RUN'||item.evidence!==null||item.executedAt!==null||
    item.testedServedSha!==null||item.tester!==null||item.reviewedBy!==null)
     throw new Error('Selected case is prematurely approved or lacks evidence discipline: '+item.id);
 }
 for(const item of input.retainedBacklogCases){
  const original=rows.get(item.id);
  if(!original||!same([item.page,item.legacyExpected,item.historicalStatus],
    [original.page,original.legacyExpected,original.historicalStatus])||
    item.selectionStatus!=='DEFERRED_WITHIN_90_CASE_BACKLOG')
     throw new Error('Historical backlog case lost or altered: '+item.id);
 }
 if(!negativeInventory||negativeInventory.schemaVersion!==1||
   negativeInventory.inventoryVersion!==1||!Array.isArray(negativeInventory.cases)||
   negativeInventory.cases.length!==38||negativeInventory.cases.filter(x=>x.requiresPolicy).length!==15||
   !same(input.separateNegativeMatrix,{count:38,notRunWithoutPolicy:23,blockedByPolicy:15,notPartOfThis52:true}))
     throw new Error('Separate 38-case negative security matrix must stay independent');
 if(input.executionStatus!=='NOT_RUN'||input.authenticatedUatExecuted!==false||
    input.clinicalUatExecuted!==false||input.releaseAccepted!==false||input.primaryReady!==false){
   throw new Error('A source selection is not UAT or release approval');
 }
 return {status:'V4_UAT52_SELECTION_CONTRACT_PASS',selected:52,deferredHistorical:38,
    historicalPassPreserved:90,negativeCasesSeparate:38,policyDependentNegative:15,
    criticalP0:input.selectedCases.filter(x=>x.priority==='P0').length,
    candidateSha:input.targetCandidateSha,casePassesOnCandidate:0,
    authenticatedUatExecuted:false,releaseAccepted:false,primaryReady:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(validateRiskSelected52()));}
 catch(error){console.error('V4_UAT52_SELECTION_CONTRACT_FAIL '+error.message);process.exitCode=1;}
}
