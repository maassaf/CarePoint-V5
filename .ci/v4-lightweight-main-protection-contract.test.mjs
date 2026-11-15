import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(
  new URL("../.github/workflows/forgejo-v4-lightweight-gates.yml", import.meta.url),
  "utf8",
);
const d1 = readFileSync(
  new URL("../.github/workflows/v4-d1-isolated-postgres.yml", import.meta.url),
  "utf8",
);

function checkWorkflow(value) {
  assert.match(value, /^name: CarePoint V4 Forgejo Lightweight Gates$/m);
  assert.match(value, /^on:\n  pull_request:\n    branches: \[main\]\n  workflow_dispatch:$/m);
  assert.doesNotMatch(value, /^  (?:push|schedule|pull_request_target):/m);
  assert.match(value, /^permissions:\n  contents: read$/m);
  assert.match(value, /^  v4-lightweight:\n    name: Security, lockfile and UAT evidence contracts$/m);
  assert.match(value, /^    runs-on: v4-ci-isolated$/m);
  assert.match(value, /^    timeout-minutes: 12$/m);
  assert.match(value, /^    container:\n      image: node:22-bookworm$/m);
  assert.equal((value.match(/^  [a-z][a-z0-9-]*:\n    name:/gm) ?? []).length, 1,
    "only one bounded gate job is allowed");
  assert.match(value, /actions\/checkout@11d5960a326750d5838078e36cf38b85af677262/);
  assert.match(value, /persist-credentials: false/);
  assert.match(value, /fetch-depth: 1/);
  assert.match(value, /ref: \$\{\{ env\.CAREPOINT_V4_EXPECTED_SHA \}\}/);
  assert.match(value, /test "\$\(git rev-parse HEAD\)" = "\$CAREPOINT_V4_EXPECTED_SHA"/);
  assert.match(value, /FORGEJO_REPOSITORY:-\$\{GITHUB_REPOSITORY:-\}/);
  assert.match(value, /CAREPOINT_V4_HEAD_REPO/);
  assert.match(value, /test "\$CAREPOINT_V4_HEAD_REPO" = "\$\{FORGEJO_REPOSITORY:-\$\{GITHUB_REPOSITORY:-\}\}"/);
  assert.match(value, /node --test \.ci\/v4-lightweight-main-protection-contract\.test\.mjs/);
  assert.match(value, /test ! -S \/var\/run\/docker\.sock/);
  assert.match(value, /test ! -e services\/api\/\.env/);
  assert.match(value, /node \.ci\/repository-security-scan\.mjs --self-test/);
  assert.match(value, /node \.ci\/repository-security-scan\.mjs\n/);
  assert.match(value, /node \.ci\/verify-npm-lock\.mjs/);
  assert.match(value, /node \.ci\/release-uat-evidence-contract\.mjs --self-test/);
  assert.match(value, /node \.ci\/release-uat-evidence-contract\.mjs --validate-template ops\/release-1\/uat-evidence\.example\.json/);
  assert.match(value, /test -f \.github\/workflows\/v4-d1-isolated-postgres\.yml/);
  assert.match(value, /V4_MAIN_LIGHTWEIGHT_SOURCE_ONLY_NOT_CLINICAL_UAT/);
  assert.doesNotMatch(value, /^\s*services:|^\s*ports:|^\s*volumes:|^\s*privileged:|^\s*continue-on-error:/m);
  assert.doesNotMatch(value, /\bnpm ci\b|npm run (?:build|deploy)|prisma migrate|docker (?:run|compose|build)/);
  assert.doesNotMatch(value, /\|\| true/);
  assert.equal(value.split("name: Security, lockfile and UAT evidence contracts").length, 2);
}

test("required protected-main status has exact identity and bounded source-only controls", () => {
  checkWorkflow(workflow);
});

test("D1 remains isolated, manually dispatched, and never a PR-triggered DB migration", () => {
  assert.match(d1, /^name: V4 D1 Isolated PostgreSQL Acceptance$/m);
  assert.match(d1, /^on:\n  workflow_dispatch:/m);
  assert.doesNotMatch(d1, /^  (?:push|pull_request|schedule):/m);
  assert.match(d1, /^    runs-on: cpv4-finance-isolated$/m);
  assert.doesNotMatch(d1, /^\s*ports:|^\s*volumes:/m);
});

for (const [name, make] of [
  ["forked PR without identity assertion", (s) => s.replace('          test "$CAREPOINT_V4_HEAD_REPO" = "${FORGEJO_REPOSITORY:-${GITHUB_REPOSITORY:-}}"\n', "")],
  ["skipped gate integrity self-tests", (s) => s.replace("node --test .ci/v4-lightweight-main-protection-contract.test.mjs", "echo skipped-gate-contracts")],
  ["wrong required context", (s) => s.replace("name: CarePoint V4 Forgejo Lightweight Gates", "name: Unsafe renamed gate")],
  ["missing PR check", (s) => s.replace("  pull_request:\n    branches: [main]\n", "")],
  ["PR targeting V4 test", (s) => s.replace("branches: [main]", "branches: [entorno-v4]")],
  ["automatic push trigger", (s) => s.replace("  workflow_dispatch:", "  push:\n  workflow_dispatch:")],
  ["unbounded ubuntu runner", (s) => s.replace("runs-on: v4-ci-isolated", "runs-on: ubuntu-24.04")],
  ["missing CI timeout", (s) => s.replace("    timeout-minutes: 12\n", "")],
  ["wrong runtime", (s) => s.replace("node:22-bookworm", "node:18-bookworm")],
  ["extra job", (s) => s.replace("jobs:\n", "jobs:\n  rogue:\n    name: unauthorized\n")],
  ["unpinned checkout", (s) => s.replace("actions/checkout@11d5960a326750d5838078e36cf38b85af677262", "actions/checkout@main")],
  ["persisted token", (s) => s.replace("persist-credentials: false", "persist-credentials: true")],
  ["branch checkout", (s) => s.replace("ref: ${{ env.CAREPOINT_V4_EXPECTED_SHA }}", "ref: main")],
  ["removed exact SHA assertion", (s) => s.replace('          test "$(git rev-parse HEAD)" = "$CAREPOINT_V4_EXPECTED_SHA"\n', "")],
  ["host Docker socket", (s) => s.replace("          test ! -S /var/run/docker.sock\n", "")],
  ["skipped security scanner", (s) => s.replace("node .ci/repository-security-scan.mjs\n", "echo skipped-security\n")],
  ["skipped lock integrity", (s) => s.replace("node .ci/verify-npm-lock.mjs", "echo skipped-lock")],
  ["skipped UAT self-test", (s) => s.replace("node .ci/release-uat-evidence-contract.mjs --self-test", "echo skipped-uat")],
  ["skipped UAT template", (s) => s.replace("node .ci/release-uat-evidence-contract.mjs --validate-template ops/release-1/uat-evidence.example.json", "echo skipped-template")],
  ["unbounded memory via privileged", (s) => s.replace("    container:\n", "    container:\n      privileged: true\n")],
  ["ignored errors", (s) => s.replace("    timeout-minutes: 12", "    continue-on-error: true\n    timeout-minutes: 12")],
  ["extra production deploy", (s) => s.replace("          echo \"V4_MAIN_LIGHTWEIGHT_SOURCE_ONLY_NOT_CLINICAL_UAT\"", "          npm run deploy")],
  ["untracked D1", (s) => s.replace("test -f .github/workflows/v4-d1-isolated-postgres.yml", "echo skip-d1")],
]) {
  test("reject " + name, () => {
    const candidate = make(workflow);
    assert.notEqual(candidate, workflow);
    assert.throws(() => checkWorkflow(candidate));
  });
}
