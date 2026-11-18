/**
 * Generate a deterministic, approval-pending canonical 52-case definition.
 *
 * Input: independent D001 crosswalk, Option B execution plan, deployed Site seed.
 * Output: reviewable manifest and label-difference report. Never writes a live DB.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const unique = rows => new Set(rows.map(row => row.id)).size === rows.length;
const equalSets = (a, b) => a.size === b.size && [...a].every(id => b.has(id));

export const selectedLabelOverrides = Object.freeze({
  'UAT-0002': 'V4 release identity',
  'UAT-0003': 'V4 public HTTPS',
  'TRN-UAT-016': 'Lifecycle skip attempt — server rejection required',
});

export const retainedLabelRecommendations = Object.freeze({
  'UAT-0006': 'Admin login / expected MFA challenge',
  'TRN-UAT-012': 'Lifecycle ASSIGNED → EN_ROUTE',
  'TRN-UAT-013': 'Lifecycle EN_ROUTE → ARRIVED',
  'TRN-UAT-014': 'Lifecycle ARRIVED → TRANSPORTING',
  'TRN-UAT-015': 'Lifecycle TRANSPORTING → COMPLETED',
});

export function parseSiteSeed(source) {
  const prefix = 'window.CAREPOINT_SEED=';
  if (!source.startsWith(prefix)) throw new Error('Invalid Site seed prefix');
  const seed = JSON.parse(source.slice(prefix.length).trim().replace(/;$/, ''));
  if (!Array.isArray(seed.uatCases) || !Array.isArray(seed.environmentChecks)) {
    throw new Error('Missing Site application or environment inventory');
  }
  return seed;
}

export function buildCanonicalDraft({ crosswalk, execution, seed, sourceSha256 = {} }) {
  assert.equal(crosswalk.schema, 'carepoint-v4-d001-crosswalk-proposal-v1');
  assert.equal(execution.schema, 'cpv4-option-b-uat52-execution-plan-v1');
  assert.equal(crosswalk.approval, 'NOT_APPROVED');
  assert.equal(execution.approvedCanonicalDefinitions, false);
  assert.equal(execution.executedPassCount, 0);
  assert.equal(execution.primaryReady, false);
  assert.match(crosswalk.candidateSha, /^[a-f0-9]{40}$/);
  assert.equal(crosswalk.candidateSha, execution.candidateApiSha);

  const selected = crosswalk.rows.filter(row => row.selection === 'SELECTED_CANDIDATE');
  const retained = crosswalk.rows.filter(row => row.selection === 'RETAINED_BACKLOG');
  assert.equal(selected.length, 52);
  assert.equal(retained.length, 38);
  assert.equal(crosswalk.rows.length, 90);
  assert.equal(seed.uatCases.length, 84);
  assert.equal(seed.environmentChecks.length, 6);
  assert.equal(execution.selectedCases.length, 52);
  assert.ok(unique(selected) && unique(retained), 'Duplicate crosswalk case');
  assert.ok(unique(seed.uatCases.concat(seed.environmentChecks)), 'Duplicate Site case');

  const siteIndex = new Map(seed.uatCases.concat(seed.environmentChecks).map(row => [row.id, row]));
  assert.ok(equalSets(new Set(crosswalk.rows.map(row => row.id)), new Set(siteIndex.keys())), 'Source/Site inventory mismatch');
  assert.ok(equalSets(new Set(selected.map(row => row.id)), new Set(execution.selectedCases.map(row => row.caseId))), 'Execution plan selection mismatch');
  assert.ok(equalSets(new Set(crosswalk.rows.map(row => row.id)), new Set(selected.concat(retained).map(row => row.id))));
  const byId = new Map(selected.map(row => [row.id, row]));

  const cases = execution.selectedCases.map(entry => {
    const row = byId.get(entry.caseId);
    assert.ok(row, 'Selected case missing: ' + entry.caseId);
    assert.equal(row.candidateStatus, 'NOT_RUN');
    assert.equal(row.ledgerStatus, 'NOT_RUN');
    assert.equal(siteIndex.get(row.id).label, row.siteLabel, 'Site label differs: ' + row.id);
    assert.ok(row.sourceExpected?.trim(), 'Expected behavior missing: ' + row.id);
    const collection = seed.environmentChecks.some(item => item.id === row.id) ? 'environmentChecks' : 'uatCases';
    assert.equal(collection === 'environmentChecks', row.sourceDomain === 'environment', 'Wrong case category: ' + row.id);
    return {
      id: row.id,
      label: selectedLabelOverrides[row.id] ?? row.sourceLabel,
      mappedCaseIds: [row.id],
      route: collection,
      expected: row.sourceExpected,
    };
  });
  assert.equal(cases.filter(row => row.route === 'environmentChecks').length, 4);
  assert.ok(unique(cases));
  assert.equal(new Set(cases.flatMap(row => row.mappedCaseIds)).size, 52);

  const differences = crosswalk.rows.filter(row => row.sourceLabel !== row.siteLabel).map(row => ({
    id: row.id,
    scope: row.selection,
    sourceLabel: row.sourceLabel,
    siteLabel: row.siteLabel,
    suggestedCanonicalLabel: row.selection === 'SELECTED_CANDIDATE'
      ? (selectedLabelOverrides[row.id] ?? row.sourceLabel)
      : (retainedLabelRecommendations[row.id] ?? row.sourceLabel),
    expected: row.sourceExpected,
    existingTestStatus: row.candidateStatus,
    resolution: row.selection === 'SELECTED_CANDIDATE'
      ? 'CLARIFY_LABEL_KEEP_EXPECTED_BEHAVIOR'
      : 'RETAIN_BACKLOG_RECOMMEND_ONLY',
  }));
  assert.equal(differences.length, 8);
  assert.equal(differences.filter(row => row.scope === 'SELECTED_CANDIDATE').length, 3);
  assert.equal(differences.filter(row => row.scope === 'RETAINED_BACKLOG').length, 5);

  const manifest = {
    schema: 'carepoint-v4-canonical52-proposal-v1',
    status: 'PROPOSED_AWAITING_APPROVAL',
    approved: false,
    approvalReference: '',
    candidateApiSha: crosswalk.candidateSha,
    definitionSha: hash(Buffer.from(JSON.stringify(cases), 'utf8')),
    sourceSha256,
    cases,
  };
  const review = {
    schema: 'carepoint-v4-canonical52-label-review-v1',
    status: 'PREPARED_NOT_APPROVED',
    scopeDecision: execution.decision,
    candidateApiSha: crosswalk.candidateSha,
    definitionSha: manifest.definitionSha,
    counts: {
      totalInventory: 90, selectedCases: 52, retainedBacklog: 38,
      selectedEnvironment: 4, selectedApplication: 48,
      selectedLabelDifferences: 3, retainedLabelDifferences: 5,
      currentVerifiedUatPass: 0,
    },
    sourceSha256,
    differences,
    gates: {
      canonicalDefinitionsApproved: false,
      actualUatExecuted: false,
      primaryReady: false,
      releasePromotionAuthorized: false,
    },
  };
  return { manifest, review };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [crosswalkPath, executionPath, siteSeedPath, manifestPath, reviewPath] = process.argv.slice(2);
  if (![crosswalkPath, executionPath, siteSeedPath, manifestPath, reviewPath].every(Boolean)) {
    console.error('Usage: node v4-uat52-canonical-draft.mjs CROSSWALK.json EXECUTION.json SITE_SEED.js MANIFEST.json REVIEW.json');
    process.exitCode = 2;
  } else {
    try {
      const crosswalkBytes = readFileSync(crosswalkPath);
      const executionBytes = readFileSync(executionPath);
      const seedBytes = readFileSync(siteSeedPath);
      const { manifest, review } = buildCanonicalDraft({
        crosswalk: JSON.parse(crosswalkBytes),
        execution: JSON.parse(executionBytes),
        seed: parseSiteSeed(seedBytes.toString('utf8')),
        sourceSha256: {
          crosswalk: hash(crosswalkBytes),
          execution: hash(executionBytes),
          siteSeed: hash(seedBytes),
        },
      });
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
      writeFileSync(reviewPath, JSON.stringify(review, null, 2) + '\n', { flag: 'wx' });
      console.log(JSON.stringify({
        result: 'PREPARED_NOT_APPROVED',
        selected: manifest.cases.length,
        retained: review.counts.retainedBacklog,
        selectedEnvironment: review.counts.selectedEnvironment,
        labelDifferences: review.differences.length,
        definitionSha: manifest.definitionSha,
      }));
    } catch (err) {
      console.error('CANONICAL52_PREPARATION_FAILED:', err.message);
      process.exitCode = 1;
    }
  }
}
