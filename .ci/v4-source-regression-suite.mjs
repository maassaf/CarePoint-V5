import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Exact versioned source gates. These exercise source-only synthetic fixtures;
// they are never a substitute for Nest/Flutter/PostgreSQL or clinical UAT.
export const sourceRegressionTests = Object.freeze([
  ".ci/v4-source-regression-workflow.test.mjs",
  ".ci/v4-adm02-workflow-wiring.test.mjs",
  ".ci/v4-adm02-unit-status-contract.test.mjs",
  ".ci/v4-adm02-unit-activation-serializable.test.mjs",
  ".ci/v4-adm02-unit-dimension-integrity.test.mjs",
  ".ci/v4-adm02-conversion-race.test.mjs",
  ".ci/v4-adm02-metric-version-allocation.test.mjs",
  ".ci/v4-adm02-metric-code-immutability.test.mjs",
  ".ci/v4-readonly-anonymous-authz-probe.test.mjs",
  ".ci/v4-uat-provenance-readonly.test.mjs",
  ".ci/v4-risk-selected-52-uat-contract.test.mjs",
  ".ci/v4-uat52-exact-sha-preflight.test.mjs",
  ".ci/v4-uat-evidence-ledger-guard.test.mjs",
  ".ci/v4-approved-policy15-runbook.test.mjs",
  ".ci/v4-negative-regression-matrix-contract.test.mjs",
  ".ci/v4-negative23-evidence-intake.test.mjs",
  ".ci/v4-negative38-unified-coverage.test.mjs",
  ".ci/v4-finance-refund-policy-workflow.test.mjs",
  ".ci/v4-npm-advisory-patch-contract.test.mjs",
  ".ci/v4-nest12-toolchain-contract.test.mjs",
  ".ci/v4-patient-context-remount-contract.test.mjs",
  ".ci/v4-patient-widget-workflow.test.mjs",
  ".ci/v4-patient-next-visit-workflow.test.mjs",
  ".ci/v4-postgres-runtime-workflow.test.mjs",
  ".ci/v4-node-build-order-workflow.test.mjs",
  ".ci/v4-api-domain-runtime-workflow.test.mjs",
  ".ci/v4-complete-api-contract-workflow.test.mjs",
  ".ci/v4-flutter-web-release-evidence.test.mjs",
  ".ci/v4-forgejo-pr-preflight.test.mjs",
  "apps/admin/scripts/v4-clinical-logout-revocation.test.mjs",
  "services/api/scripts/v4-admin-operational-category-contract.test.mjs",
  "services/api/scripts/v4-transport-discovery-privacy.test.mjs",
  "services/api/scripts/v4-transport-assignment-readiness.test.mjs",
  "services/api/scripts/v4-transport-artifact-symlink.test.mjs",
  "services/api/scripts/v2-transport-phase16-smoke.mjs",
  "services/api/scripts/v2-transport-phase19-smoke.mjs",
  "services/api/scripts/v2-transport-phase21-smoke.mjs",
  "services/api/scripts/v4-dependent-refresh-context.test.mjs",
  "services/api/scripts/v4-questionnaire-dependent-self-only.test.mjs",
  "services/api/scripts/finance-refund-reconciliation-policy-smoke.mjs",
  "services/api/scripts/v4-d1-durable-refund-reservation.test.mjs",
  "services/api/scripts/v4-d1-finance-review-workspace.test.mjs",
  "packages/identity/test/doctor-facility-policy.test.mjs",
  "ops/transport/transport_dispose_contract.test.mjs",
]);
export function validateTestInventory(tests = sourceRegressionTests) {
  if (!Array.isArray(tests) || tests.length !== sourceRegressionTests.length ||
      new Set(tests).size !== tests.length ||
      tests.some((file, index) => file !== sourceRegressionTests[index])) {
    throw new Error("V4 source regression inventory changed; review all required safety gates.");
  }
  for (const file of tests) {
    if (!/^[a-zA-Z0-9_.\/-]+\.mjs$/.test(file) || file.startsWith("/") ||
        file.includes("..") || !existsSync(new URL("../" + file, import.meta.url))) {
      throw new Error("Invalid or missing source test: " + file);
    }
  }
  return { count: tests.length, sourceOnly: true, clinicalUatExecuted: false };
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const result = validateTestInventory();
  const execution = spawnSync(process.execPath,
    ["--test", "--test-concurrency=1", ...sourceRegressionTests],
    { cwd: new URL("../", import.meta.url), stdio: "inherit",
      // Prevent nested node:test from inheriting a binary IPC test reporter.
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== "NODE_TEST_CONTEXT")),
    });
  if (execution.status !== 0) {
    console.error("V4_SOURCE_REGRESSION_FAILED sourceOnly=true clinicalUatExecuted=false");
    process.exitCode = execution.status || 1;
  } else {
    console.log("V4_SOURCE_REGRESSION_PASS files=" + result.count + " sourceOnly=true clinicalUatExecuted=false");
  }
}
