#!/usr/bin/env node
/**
 * Development build/watch runner without the Nest CLI toolchain.
 *
 * The release build uses the same TypeScript compiler and tsconfig.json.
 * This runner first compiles once, then starts a TypeScript watcher and
 * Node's built-in runtime watcher, with coordinated shutdown.
 *
 * Requires Node.js 22+ and the workspace's TypeScript dev dependency.
 */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const workspaceRequire = createRequire(import.meta.url);
const compiler = workspaceRequire.resolve("typescript/bin/tsc");
const entrypoint = resolve(apiRoot, "dist/main.js");
const nodeMajor = Number(process.versions.node.split(".")[0]);

if (nodeMajor < 22) {
  console.error("API development watcher requires Node.js 22 or later.");
  process.exit(1);
}
if (!existsSync(compiler)) {
  console.error("TypeScript is unavailable. Install workspace dependencies first.");
  process.exit(1);
}
if (process.argv.includes("--selftest")) {
  console.log("DEV_WATCH_SELFTEST_PASS");
  process.exit(0);
}

const env = {
  ...process.env,
  NODE_OPTIONS: process.env.NODE_OPTIONS || "--max-old-space-size=2100",
};
const first = spawnSync(process.execPath, [compiler, "--project", "tsconfig.json"], {
  cwd: apiRoot,
  env,
  stdio: "inherit",
  timeout: 900_000,
});
if (first.error || first.status !== 0 || !existsSync(entrypoint)) {
  console.error("Initial API compile failed; development runtime not started.");
  process.exit(first.status || 1);
}

const subprocesses = [];
let shuttingDown = false;
function terminate(subprocess) {
  if (!subprocess?.pid || subprocess.exitCode !== null) return;
  if (process.platform !== "win32") {
    try {
      process.kill(-subprocess.pid, "SIGTERM");
      return;
    } catch {
      // Fall back to terminating the immediate child.
    }
  }
  try { subprocess.kill("SIGTERM"); } catch { /* already stopped */ }
}
function stop(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  process.exitCode = exitCode;
  for (const child of subprocesses) terminate(child);
  setTimeout(() => process.exit(exitCode), 5_000).unref();
}
function launch(label, args) {
  const child = spawn(process.execPath, args, {
    cwd: apiRoot,
    env,
    stdio: "inherit",
    detached: process.platform !== "win32",
  });
  subprocesses.push(child);
  child.once("error", (error) => {
    console.error(label + " failed to start:", error.message);
    stop(1);
  });
  child.once("exit", (code, signal) => {
    if (shuttingDown) return;
    console.error(label + " stopped unexpectedly:", code ?? signal);
    stop(code && code > 0 ? code : 1);
  });
  return child;
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
launch("TypeScript source watcher", [
  compiler, "--project", "tsconfig.json", "--watch", "--preserveWatchOutput",
]);
launch("Node API runtime watcher", ["--watch", "dist/main.js"]);
