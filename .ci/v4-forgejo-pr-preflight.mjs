import { readFileSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

// Read-only, conservative upper bound. Never triggers CI or creates a PR.
const require = createRequire(import.meta.url);
const yaml = require("js-yaml");
const { minimatch } = require("minimatch");

function branchEligible(config, branch) {
  if (!config || typeof config !== "object" || Array.isArray(config)) return true;
  if (Array.isArray(config.branches)) {
    const patterns = config.branches;
    let allowed = patterns.every((p) => typeof p === "string" && p.startsWith("!"));
    for (const raw of patterns) {
      if (typeof raw !== "string" || !raw.trim()) throw new Error("Invalid branch pattern");
      const exclude = raw.startsWith("!");
      if (minimatch(branch, exclude ? raw.slice(1) : raw, { dot: true })) allowed = !exclude;
    }
    return allowed;
  }
  if (Array.isArray(config["branches-ignore"])) {
    return !config["branches-ignore"].some((pattern) => {
      if (typeof pattern !== "string") throw new Error("Invalid branches-ignore pattern");
      return minimatch(branch, pattern, { dot: true });
    });
  }
  return true;
}

export function auditPrFanout(files, targetBranch = "main") {
  if (!Array.isArray(files) || typeof targetBranch !== "string" || !targetBranch) {
    throw new Error("Workflow files and target branch are mandatory");
  }
  const matches = [];
  const runnerJobs = [];
  const releaseWriteSignals = [];
  for (const { name, source } of files) {
    if (typeof name !== "string" || typeof source !== "string") throw new Error("Invalid workflow input");
    let document;
    try {
      document = yaml.load(source, { filename: name });
    } catch (error) {
      throw new Error("Invalid YAML " + name + ": " + error.message);
    }
    if (!document || typeof document !== "object" || Array.isArray(document)) {
      throw new Error("Invalid workflow document: " + name);
    }
    if (Array.isArray(document.on) || typeof document.on === "string") {
      throw new Error("Unsupported workflow trigger syntax: " + name);
    }
    if (!document.on || typeof document.on !== "object") continue;
    for (const event of ["pull_request", "pull_request_target"]) {
      if (!Object.hasOwn(document.on, event)) continue; // null is valid.
      const configuration = document.on[event];
      if (!branchEligible(configuration, targetBranch)) continue;
      const pathFiltered = !!configuration && typeof configuration === "object" &&
        (Object.hasOwn(configuration, "paths") || Object.hasOwn(configuration, "paths-ignore"));
      const jobs = document.jobs && typeof document.jobs === "object" && !Array.isArray(document.jobs)
        ? Object.entries(document.jobs) : [];
      for (const [jobName, details] of jobs) {
        const label = details && typeof details === "object" ? details["runs-on"] : null;
        const rendered = typeof label === "string" ? label : JSON.stringify(label ?? null);
        // Expressions are reported as declared, not assumed to evaluate safely.
        runnerJobs.push({ workflow: basename(name), job: jobName, declaredRunner: rendered,
          isolatedLabelDeclared: rendered.includes("v4-ci-isolated"),
          requiresMacOS: /macos(?:-|\b)/i.test(rendered) });
      }
      const writePermissions = (permissions) => permissions && typeof permissions === "object" &&
        !Array.isArray(permissions) &&
        ["contents", "packages", "id-token", "attestations", "deployments", "actions"].some(
          (permission) => permissions[permission] === "write");
      if (writePermissions(document.permissions) || jobs.some(([, d]) => writePermissions(d?.permissions)) ||
          /(?:docker\s+push|build-push-action|oras\s+push)/i.test(source)) {
        releaseWriteSignals.push(basename(name));
      }
      matches.push({
        name: basename(name),
        event,
        pathFiltered,
        jobs: jobs.length,
      });
    }
  }
  matches.sort((a, b) => a.name.localeCompare(b.name) || a.event.localeCompare(b.event));
  return {
    targetBranch,
    possibleWorkflows: matches.length,
    unfilteredWorkflows: matches.filter((entry) => !entry.pathFiltered).length,
    possibleJobsUpperBound: matches.reduce((sum, entry) => sum + entry.jobs, 0),
    otherThanV4: matches.filter((entry) => entry.name !== "v4-test.yml").length,
    pullRequestTargetWorkflows: matches.filter((entry) => entry.event === "pull_request_target").length,
    runnerCpuMemoryLimitsAttested: false,
    safeToOpenAutomatically: false,
    jobRunnerLabels: runnerJobs,
    sharedOrUnverifiedJobCount: runnerJobs.filter((job) => !job.isolatedLabelDeclared).length,
    macOSJobCount: runnerJobs.filter((job) => job.requiresMacOS).length,
    potentialExternalWriteWorkflows: [...new Set(releaseWriteSignals)].sort(),
    // Only a static source signal. A matching job may be conditional, path-filtered or disabled.
    // Never infer a confirmed publishing action from these preflight source patterns.
    workflows: matches,
  };
}

export function scanRepository(directory, branch = "main") {
  return auditPrFanout(readdirSync(directory)
    .filter((name) => /\.ya?ml$/i.test(name))
    .map((name) => ({ name, source: readFileSync(join(directory, name), "utf8") })), branch);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = scanRepository(new URL("../.github/workflows/", import.meta.url).pathname, process.argv[2] || "main");
    console.log(JSON.stringify({ status: "PR_PREFLIGHT_BLOCKED", ...result,
      note: "Path filters are only upper bounds. No runner resource limits or PR actions have been attested." }, null, 2));
    process.exitCode = 2; // Never authorize opening a PR without separate administrative runner checks.
  } catch (error) {
    console.error("PR_PREFLIGHT_ERROR: " + error.message);
    process.exitCode = 2;
  }
}
