import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const manifest = JSON.parse(readFileSync('ops/ci/forgejo-pr-gate-manifest.json', 'utf8'));
if (manifest.schema !== 'carepoint-v4.pr-gate/v1') throw new Error('Unknown PR gate manifest');
const names = Object.keys(manifest.workflows).sort();
if (names.length !== 34) throw new Error('Expected 34 legacy workflows');
const gate = "(contains(github.event.pull_request.labels.*.name, 'ci-full') && github.event.pull_request.head.repo.full_name == github.repository)";
let jobs = 0;
for (const name of names) {
  const text = readFileSync(resolve('.github/workflows', name), 'utf8');
  const onStart = text.indexOf('\non:\n');
  const jobsStart = text.indexOf('\njobs:\n');
  if (onStart < 0 || jobsStart < onStart) throw new Error(name + ': missing sections');
  const on = text.slice(onStart, jobsStart);
  if (!/^\s{2}pull_request:\s*$/m.test(on)) throw new Error(name + ': PR event missing');
  if (!/^\s{4}types: \[opened, synchronize, reopened, labeled\]$/m.test(on)) throw new Error(name + ': label trigger missing');
  const body = text.slice(jobsStart + '\njobs:\n'.length);
  const headers = [...body.matchAll(/^  ([a-zA-Z0-9_-]+):\s*$/gm)];
  const seen = headers.map(x => x[1]).sort();
  const expected = [...manifest.workflows[name].jobIds].sort();
  if (JSON.stringify(seen) !== JSON.stringify(expected)) throw new Error(name + ': original job inventory changed');
  for (let i=0;i<headers.length;i++) {
    const chunk = body.slice(headers[i].index, i+1<headers.length?headers[i+1].index:undefined);
    const line = chunk.match(/^    if:\s*(.+)$/m)?.[1];
    if (!line || !line.includes(gate) || !line.includes("github.event_name != 'pull_request'")) {
      throw new Error(name + '/' + headers[i][1] + ': opt-in and same-repo guard missing');
    }
    if (manifest.workflows[name].originalIfJobs.includes(headers[i][1]) && !line.includes(' && (')) {
      throw new Error(name + '/' + headers[i][1] + ': original condition not retained');
    }
    jobs++;
  }

  // Reconstruct the exact pre-migration workflow; even a removed step must fail CI.
  const restored = [];
  let insideJobs = false;
  let jobId = '';
  const originalIfLines = manifest.workflows[name].originalIfLines;
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) || []) {
    if (line === '    types: [opened, synchronize, reopened, labeled]\n') continue;
    if (line === 'jobs:\n') insideJobs = true;
    if (insideJobs) {
      const header = line.match(/^  ([a-zA-Z0-9_-]+):\s*\n$/);
      if (header) jobId = header[1];
      if (jobId && line.startsWith('    if: ') &&
          line.includes("contains(github.event.pull_request.labels.*.name, 'ci-full')")) {
        if (Object.hasOwn(originalIfLines, jobId)) restored.push(originalIfLines[jobId] + '\n');
        continue;
      }
    }
    restored.push(line);
  }
  // Exact, audited Forgejo artifact transport compatibility shim.
  // We preserve the original workflow evidence SHA by normalizing ONLY the
  // pinned upload-action substitution back to its immutable historical line.
  // This never legitimizes removed steps, changed commands, or new jobs.
  const forgejoUpload = 'https://code.forgejo.org/forgejo/upload-artifact@16871d9e8cfcf27ff31822cac382bbb5450f1e1e';
  const githubUploadV7 = 'actions/upload-artifact@043fb46d1a93c77aae656e7c1c64a875d1fc6a0a';
  const githubUploadV4 = 'actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02';
  const oldV4Names = new Set(['release1-container-compatibility.yml','release1-immutable-containers.yml']);
  const withoutCommentNames = new Set(['performance-harness-contract.yml','resilience-rehearsal-contract.yml']);
  let substituted = 0;
  for (let i = 0; i < restored.length; i++) {
    const line = restored[i];
    if (!line.includes(forgejoUpload)) continue;
    const match = line.match(/^(\s*uses: )https:\/\/code\.forgejo\.org\/forgejo\/upload-artifact@16871d9e8cfcf27ff31822cac382bbb5450f1e1e( # Forgejo-patched v4, pinned SHA)?(\n?)$/);
    if (!match) throw Error(name+': artifact shim changed or misplaced');
    if (++substituted > 1) throw Error(name+': multiple artifact shim substitutions');
    const isV4 = oldV4Names.has(name);
    const original = isV4 ? githubUploadV4 : githubUploadV7;
    const comment = isV4 ? ' # v4' : withoutCommentNames.has(name) ? '' : ' # v7.0.1';
    restored[i] = match[1]+original+comment+match[3];
  }
  // A pinned Forgejo-compatible GitHub action URL preserves the same action SHA.
  // Normalize only the exact single-line substitution in the web-test workflow;
  // all other job steps and the historical manifest digest remain protected.
  if (name === 'test-version-web.yml') {
    const compat = '        uses: https://github.com/subosito/flutter-action@1a449444c387b1966244ae4d4f8c696479add0b2 # v2\n';
    const historical = '        uses: subosito/flutter-action@1a449444c387b1966244ae4d4f8c696479add0b2 # v2\n';
    const matches = restored.flatMap((line, i) => line === compat ? [i] : []);
    if (matches.length !== 1) throw Error(name+': missing exact pinned Flutter compatibility shim');
    restored[matches[0]] = historical;
  }
  const sha256 = createHash('sha256').update(restored.join('')).digest('hex');
  if (sha256 !== manifest.workflows[name].sha256) {
    throw new Error(name + ': unguarded baseline content changed (steps or functionality missing)');
  }
}
if (jobs !== 40) throw new Error('Expected 40 guarded jobs');
console.log('Forgejo V4 opt-in PR fanout policy passed: 34 workflows and 40 jobs; Android retained, iOS preserved in manual-only Mac lane');
const mainPush = manifest.mainPushOptIn;
if (!mainPush || mainPush.marker !== '[ci-full]') throw new Error('Missing main-push authorization marker');
const mainNames = Object.keys(mainPush.workflows).sort();
if (mainNames.length !== 23) throw new Error('Expected 23 main-push workflows');
let mainJobs = 0;
for (const name of mainNames) {
  const text = readFileSync(resolve('.github/workflows', name), 'utf8');
  const jobsStart = text.indexOf('\njobs:\n');
  if (jobsStart < 0) throw new Error(name + ': missing jobs');
  const body = text.slice(jobsStart);
  const headers = [...body.matchAll(/^  ([a-zA-Z0-9_-]+):\s*$/gm)];
  if (JSON.stringify(headers.map(x => x[1]).sort()) !== JSON.stringify([...mainPush.workflows[name]].sort())) {
    throw new Error(name + ': main-push job inventory changed');
  }
  for (let i=0; i<headers.length; i++) {
    const chunk = body.slice(headers[i].index, i+1<headers.length?headers[i+1].index:undefined);
    const cond = chunk.match(/^    if:\s*(.+)$/m)?.[1] || '';
    if (!cond.includes("github.ref != 'refs/heads/main'") ||
        !cond.includes("contains(github.event.head_commit.message, '[ci-full]')")) {
      throw new Error(name + '/' + headers[i][1] + ': full main-push opt-in missing');
    }
    mainJobs++;
  }
}
if (mainJobs !== 25) throw new Error('Expected 25 gated main-push jobs');
console.log('Forgejo V4 opt-in main-push policy passed: 23 workflows and 25 jobs');
// Preserve the original iOS job byte-for-byte as a separate manual-only macOS lane.
const migrated = manifest.workflows['mobile-native-compatibility.yml'].iosMigration;
if (!migrated || migrated.manualWorkflow !== 'mobile-ios-compatibility.yml' ||
    migrated.originalRunsOn !== 'macos-15') throw new Error('Missing iOS migration proof');
const iosWorkflow = readFileSync(resolve('.github/workflows', migrated.manualWorkflow), 'utf8');
const marker = '\n  ios:\n';
const iosIndex = iosWorkflow.indexOf(marker);
if (iosIndex < 0 || iosWorkflow.indexOf(marker, iosIndex + 1) !== -1) throw new Error('Missing/multiple iOS jobs');
const iosJob = iosWorkflow.slice(iosIndex + 1);
if (createHash('sha256').update(iosJob).digest('hex') !== migrated.movedJobSha256) {
  throw new Error('Original iOS steps or macOS runner changed');
}
const preJobs = iosWorkflow.slice(0, iosIndex);
if (!/on:\s*\n  workflow_dispatch:/m.test(preJobs) ||
    /\n  (?:pull_request|push|schedule):/m.test(preJobs) ||
    !iosJob.includes('    runs-on: macos-15')) throw new Error('iOS workflow is not macOS/manual-only');
console.log('Forgejo V4 native iOS migration passed: exact original iOS job preserved, macOS-only and explicit dispatch');
