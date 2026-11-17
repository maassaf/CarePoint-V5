/**
 * Read-only UAT case selection reconciler.
 * No database writes, historical PASS upgrades, or release approvals.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function uniqueMap(rows, label) {
  if (!Array.isArray(rows)) throw new TypeError(label + ' must be an array');
  const map = new Map();
  for (const entry of rows) {
    if (!entry || typeof entry.id !== 'string' || !entry.id.trim()) {
      throw new Error(label + ' contains an invalid case ID');
    }
    if (map.has(entry.id)) throw new Error(label + ' duplicates ' + entry.id);
    map.set(entry.id, entry);
  }
  return map;
}

export function reconcileUatSelection({ selection, ledger, inventory, environment, selectedTotal = 52 }) {
  if (!selection || !ledger) throw new Error('Selection and ledger are required');
  if (!Number.isInteger(selectedTotal) || selectedTotal < 1) throw new Error('Invalid selection size');
  const chosen = uniqueMap(selection.selectedCases, 'selected cases');
  const retained = uniqueMap(selection.retainedBacklogCases, 'retained cases');
  const executed = uniqueMap(ledger.selectedCases, 'candidate ledger');
  const clinical = uniqueMap(inventory, 'application inventory');
  const prerequisites = uniqueMap(environment, 'environment inventory');
  if (chosen.size !== selectedTotal || executed.size !== selectedTotal) {
    throw new Error('Candidate/ledger selection count differs from ' + selectedTotal);
  }
  const overlap = [...chosen.keys()].filter(id => retained.has(id));
  if (overlap.length) throw new Error('Selection overlaps backlog: ' + overlap.join(', '));
  const duplicate = [...clinical.keys()].filter(id => prerequisites.has(id));
  if (duplicate.length) throw new Error('Application and environment IDs overlap');
  const all = new Map([...clinical, ...prerequisites]);
  const ids = new Set([...chosen.keys(), ...retained.keys()]);
  const missing = [...ids].filter(id => !all.has(id)).sort();
  const unaccounted = [...all.keys()].filter(id => !ids.has(id)).sort();
  const ledgerMissing = [...chosen.keys()].filter(id => !executed.has(id)).sort();
  const ledgerExtra = [...executed.keys()].filter(id => !chosen.has(id)).sort();
  if (missing.length || unaccounted.length || ledgerMissing.length || ledgerExtra.length) {
    throw new Error(JSON.stringify({ missing, unaccounted, ledgerMissing, ledgerExtra }));
  }
  const labelDifferences = [];
  for (const item of [...chosen.values(), ...retained.values()]) {
    const current = all.get(item.id);
    if (item.page !== current.label) {
      labelDifferences.push({ id: item.id, sourceLabel: item.page, siteLabel: current.label });
    }
  }
  const candidateSha = ledger.candidateSha;
  if (typeof candidateSha !== 'string' || !/^[0-9a-f]{40}$/i.test(candidateSha)) {
    throw new Error('Ledger candidate must be an explicit full SHA');
  }
  if ([...executed.values()].some(row => row.status !== 'NOT_RUN')) {
    throw new Error('Executed cases require independent evidence review, not automatic reconciliation');
  }
  return {
    schema: 'v4-uat52-crosswalk-review-v1',
    candidateSha,
    approval: 'REQUIRES_MANUAL_APPROVAL',
    clinicalUatExecuted: false,
    currentAcceptedCases: 0,
    selectedCount: chosen.size,
    retainedCount: retained.size,
    inventoryApplicationCount: clinical.size,
    inventoryEnvironmentCount: prerequisites.size,
    coverageComplete: true,
    labelDifferences,
    selectedIds: [...chosen.keys()],
    retainedIds: [...retained.keys()],
  };
}

export function parseSiteSeed(source) {
  const prefix = 'window.CAREPOINT_SEED=';
  if (typeof source !== 'string' || !source.startsWith(prefix)) {
    throw new Error('Expected a literal CarePoint Site seed');
  }
  const body = source.slice(prefix.length).trim().replace(/;$/, '');
  const data = JSON.parse(body);
  if (!Array.isArray(data.uatCases) || !Array.isArray(data.environmentChecks)) {
    throw new Error('The Site seed has no UAT inventory');
  }
  return { inventory: data.uatCases, environment: data.environmentChecks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [selectionPath, ledgerPath, siteSeedPath] = process.argv.slice(2);
  if (!selectionPath || !ledgerPath || !siteSeedPath) {
    console.error('Usage: node v4-uat52-site-crosswalk.mjs SELECTION.json LEDGER.json SITE_SEED.js');
    process.exitCode = 2;
  } else {
    try {
      const selection = JSON.parse(readFileSync(selectionPath, 'utf8'));
      const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'));
      const seed = parseSiteSeed(readFileSync(siteSeedPath, 'utf8'));
      console.log(JSON.stringify(reconcileUatSelection({ selection, ledger, ...seed }), null, 2));
    } catch (error) {
      console.error('UAT52_CROSSWALK_BLOCKED', String(error.message || error));
      process.exitCode = 1;
    }
  }
}
