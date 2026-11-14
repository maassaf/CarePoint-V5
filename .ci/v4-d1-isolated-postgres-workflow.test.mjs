import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(
  new URL("../.github/workflows/v4-d1-isolated-postgres.yml", import.meta.url),
  "utf8",
).replaceAll("\r\n", "\n");

function assertD1ManualIsolation(yaml) {
  assert.match(yaml, /^name: V4 D1 Isolated PostgreSQL Acceptance$/m);
  assert.match(yaml, /^on:\n  workflow_dispatch:\s*$/m,
    "the finance database test must require a manual, authenticated dispatch");
  assert.doesNotMatch(yaml, /^  (?:pull_request|push|schedule):/m,
    "never trigger finance database work on PR or branch push");
  assert.match(yaml, /^permissions:\n  contents: read$/m);
  assert.match(yaml, /^    runs-on: cpv4-finance-isolated$/m,
    "run only on the repo-scoped, private rootless finance runner");
  assert.doesNotMatch(yaml, /runs-on: (?:ubuntu-|self-hosted|v4-ci-isolated)/);
  assert.match(yaml, /^    timeout-minutes: 25$/m);
  assert.match(yaml, /^      image: node:22-bookworm$/m);
  assert.match(yaml, /^      postgres:\n        image: postgres:16-alpine$/m);
  assert.match(yaml, /^          POSTGRES_DB: profacc_synthetic$/m);
  assert.match(yaml, /^      D1_POSTGRES_ISOLATED_ONLY: 'true'$/m);
  assert.match(yaml, /^      PROFACC_SYNTHETIC_DB_DISPOSABLE: profacc_synthetic$/m);
  assert.match(yaml, /^      EXPECTED_SOURCE_SHA: \$\{\{ github.sha \}\}$/m);
  assert.match(yaml, /^      SOURCE_REPOSITORY: \$\{\{ github.repository \}\}$/m);
  assert.match(yaml, /^          persist-credentials: false$/m);
  assert.match(yaml, /^          ref: \$\{\{ env.EXPECTED_SOURCE_SHA \}\}$/m);
  assert.match(yaml, /test "\$\(git rev-parse HEAD\)" = "\$EXPECTED_SOURCE_SHA"/);
  assert.match(yaml, /test "\$SOURCE_REPOSITORY" = 'netctc\/CarePoint-V4'/);
  assert.match(yaml, /test ! -S \/var\/run\/docker\.sock/);
  assert.match(yaml, /test ! -e services\/api\/\.env/);
  assert.match(yaml, /guard\(process\.env\)/);
  assert.match(yaml, /node --test \.ci\/v4-d1-disposable-postgres-guard\.test\.mjs/);
  assert.match(yaml, /node \.ci\/v4-source-regression-suite\.mjs/);
  assert.match(yaml, /npm run build --workspace @carepoint\/api/);
  assert.match(yaml, /npm run db:deploy --workspace @carepoint\/api/);
  assert.match(yaml, /node --experimental-strip-types --test services\/api\/test\/refund-reservation\.postgres\.integration\.mjs/);
  assert.match(yaml, /git diff --exit-code -- package-lock\.json/);
  assert.doesNotMatch(yaml, /continue-on-error: true|\|\| true|--force(?:-with-lease)?/);
  assert.doesNotMatch(yaml, /^\s*ports:|^\s*volumes:/m,
    "database service must not expose ports or bind V3/V4 volumes");
}

test("D1 finance acceptance runs only after manual dispatch on an isolated runner", () => {
  assertD1ManualIsolation(workflow);
});

for (const [name, replace] of [
  ["enabled PR trigger", (s) => s.replace("  workflow_dispatch:\n", "  workflow_dispatch:\n  pull_request:\n")],
  ["shared runner", (s) => s.replace("runs-on: cpv4-finance-isolated", "runs-on: v4-ci-isolated")],
  ["production database", (s) => s.replace("POSTGRES_DB: profacc_synthetic", "POSTGRES_DB: carepoint_v4_test")],
  ["missing isolation marker", (s) => s.replace("      D1_POSTGRES_ISOLATED_ONLY: 'true'\n", "")],
  ["unpinned checkout", (s) => s.replace("ref: ${{ env.EXPECTED_SOURCE_SHA }}", "ref: main")],
  ["credential persistence", (s) => s.replace("persist-credentials: false", "persist-credentials: true")],
  ["removed docker socket restriction", (s) => s.replace("          test ! -S /var/run/docker.sock\n", "")],
  ["unverified migrations", (s) => s.replace("npm run db:deploy --workspace @carepoint/api", "echo skip-migrations")],
  ["missing real PostgreSQL tests", (s) => s.replace("node --experimental-strip-types --test services/api/test/refund-reservation.postgres.integration.mjs", "echo skip-postgres-tests")],
  ["ignored failures", (s) => s.replace("    runs-on: cpv4-finance-isolated", "    runs-on: cpv4-finance-isolated\n    continue-on-error: true")],
  ["published DB port", (s) => s.replace("        image: postgres:16-alpine", "        image: postgres:16-alpine\n        ports: [5432:5432]")],
  ["no source pin check", (s) => s.replace('          test "$(git rev-parse HEAD)" = "$EXPECTED_SOURCE_SHA"\n', "")],
  ["deleted explicit guard test", (s) => s.replace("node --test .ci/v4-d1-disposable-postgres-guard.test.mjs", "echo skipped-guard")],
]) {
  test("reject " + name + " in D1 isolated PostgreSQL CI", () => {
    const mutated = replace(workflow);
    assert.notEqual(mutated, workflow);
    assert.throws(() => assertD1ManualIsolation(mutated));
  });
}
