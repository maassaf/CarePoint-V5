/**
 * Read-only UAT provenance inventory, NOT an execution runner or PASS ledger.
 * Historical page-level PASS != current-candidate acceptance.
 * `node ops/test-v4/v4-uat-provenance-readonly.mjs <40-char-candidate-SHA>`
 */
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const read=(relative)=>readFileSync(new URL(relative,import.meta.url),'utf8');
const oldLedgerPath='./UAT_PAGE_BY_PAGE.md';
const matrixPath='../../docs/testing/CAREPOINT_V4_NEGATIVE_REGRESSION_MATRIX_2026-11-07.md';
const manifestPath='../../docs/testing/v4-negative-regression-inventory.json';
const casePattern=/^(?:UAT-\d{4}|(?:ADM|PAT|DOC|PRV|TRN)-UAT-\d{3})$/;
const validStates=new Set(['PASS','FAIL','BLOCKED','NOT_STARTED','IN_PROGRESS','NOT_APPLICABLE']);

export function inspectUatProvenance({candidateSha,legacyText=read(oldLedgerPath),
  matrixText=read(matrixPath),manifest=JSON.parse(read(manifestPath))}={}){
  if(typeof candidateSha!=='string'||!/^[0-9a-f]{40}$/.test(candidateSha)){
    throw new Error('An explicit 40-character lowercase candidate commit SHA is required');
  }
  const matches=[...legacyText.matchAll(/Live application release validated by this UAT: `([0-9a-f]{40})`/g)];
  if(matches.length!==1)throw new Error('Historical UAT release SHA must be unambiguous');
  const historicalSha=matches[0][1];
  if(candidateSha===historicalSha)throw new Error('This checkpoint is for a new, different candidate SHA');
  const historical=[];
  const ids=new Set();
  for(const line of legacyText.split(/\r?\n/)){
    const tokens=line.trim().split('|').map(s=>s.trim());
    if(tokens.length!==6||!casePattern.test(tokens[1]??''))continue;
    const [id,status]=[tokens[1],tokens[4]];
    if(!validStates.has(status))throw new Error('Unsupported historical UAT status for '+id);
    if(ids.has(id))throw new Error('Duplicate historical UAT ID '+id);
    ids.add(id);
    historical.push({id,historicalStatus:status,
      candidateRevalidation:'NOT_RUN',evidenceUri:null,executedAt:null,
      deployedSourceAttested:false});
  }
  if(historical.length!==90)throw new Error('Expected 90 independent historical page-level cases');
  if(historical.some(item=>item.historicalStatus!=='PASS')){
    throw new Error('The known historical baseline has changed; verify separately');
  }
  if(!manifest||manifest.schemaVersion!==1||manifest.inventoryVersion!==1||!Array.isArray(manifest.cases)){
    throw new Error('Unknown negative test inventory schema/version');
  }
  if(manifest.cases.length!==38)throw new Error('Expected exactly 38 negative-case specifications');
  const negative=[];
  const negativeIds=new Set();
  for(const item of manifest.cases){
    if(!item||typeof item.id!=='string'||!/^(TR|PAT|ADM|FIN)-NEG-\d{2}$/.test(item.id)||
       typeof item.requiresPolicy!=='boolean'||negativeIds.has(item.id)){
       throw new Error('Invalid/duplicate negative-case ID or policy classification');
    }
    negativeIds.add(item.id);
    const rows=matrixText.split(/\r?\n/).filter(row=>row.startsWith(`| ${item.id} |`));
    if(rows.length!==1)throw new Error('Negative case must appear once in authoritative matrix: '+item.id);
    const status=rows[0].split('|').map(s=>s.trim()).at(-2);
    const expected=item.requiresPolicy?'BLOCKED_POLICY':'NOT_RUN';
    if(status!==expected)throw new Error('Negative status/policy mismatch: '+item.id);
    negative.push({id:item.id,requiresPolicy:item.requiresPolicy,status,
      candidateRevalidation:status,evidenceUri:null,executedAt:null});
  }
  const policyCount=negative.filter(item=>item.requiresPolicy).length;
  if(policyCount!==15||negative.length-policyCount!==23){
    throw new Error('Unexpected negative policy case distribution');
  }
  return {
    status:'READONLY_UAT_PROVENANCE_OK',candidateSha,historicalSha,
    historicalPageLevel:{total:historical.length,historicalPassRecorded:historical.length,
      newlyRevalidated:0,cases:historical},
    separateNegativeCases:{total:negative.length,policyBlocked:policyCount,
      policyIndependentNotRun:negative.length-policyCount,newlyRevalidated:0,cases:negative},
    separate52CaseProgram:{targetCountMentioned:52,exactCaseIdsAvailableFromTheseSources:false,
      candidateRevalidation:'NOT_ESTABLISHED'},
    releaseAcceptance:false,primaryReady:false,
    warnings:['Historical PASS records are not new candidate PASS',
      'No current candidate authenticated/clinical UAT executed',
      'Separate 52-case target lacks an authoritative case-ID inventory here'],
  };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const output=inspectUatProvenance({candidateSha:process.argv[2]});
    console.log(JSON.stringify(output));
  }catch(e){console.error('V4_UAT_PROVENANCE_FAIL '+e.message);process.exitCode=1;}
}
