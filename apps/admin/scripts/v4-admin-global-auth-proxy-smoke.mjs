import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const proxy = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");

assert.match(
  proxy,
  /\/\(\(\?!api\|_next\/static\|_next\/image\|favicon\.ico\|login\)\.\*\)/,
  "Admin proxy must protect every page route except API/login/Next assets.",
);
assert.match(proxy, /request\.nextUrl\.pathname === "\/clinical\/login"/);
assert.match(proxy, /return adminProxy\(request\)/);

for (const legacyPath of [
  "/patients",
  "/finance",
  "/master-data",
  "/governance",
  "/transport-providers",
  "/audit/exports",
]) {
  assert.ok(!proxy.includes(`"${legacyPath}/:path*"`), "Matcher must not regress to an incomplete page allowlist.");
}

console.log("V4 admin global auth-proxy coverage smoke passed.");
