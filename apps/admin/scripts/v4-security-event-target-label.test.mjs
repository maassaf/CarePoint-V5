import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const helperUrl = new URL("../lib/security-event-target-label.mjs", import.meta.url);
const deniedRoute = {
  objectType: "API_ROUTE", action: "AUTHORIZATION_DENIED", result: "DENIED", targetRef: null,
};

test("denied API route target labels use the real safe label helper", async () => {
  assert.ok(existsSync(helperUrl), "safe label helper must exist");
  const { securityEventTargetLabel } = await import(helperUrl.href);
  for (const [method, want] of [
    ["GET", "GET · API_ROUTE"], ["POST", "POST · API_ROUTE"],
    ["PUT", "PUT · API_ROUTE"], ["PATCH", "PATCH · API_ROUTE"],
    ["DELETE", "DELETE · API_ROUTE"],
  ]) {
    assert.equal(securityEventTargetLabel({ ...deniedRoute, indicators: { method } }), want);
  }
});

test("unsafe or malformed methods fail closed without reading raw audit fields", async () => {
  assert.ok(existsSync(helperUrl), "safe label helper must exist");
  const { securityEventTargetLabel } = await import(helperUrl.href);
  for (const method of [undefined, null, "", "get", "Get", " GET", "GET ", "HEAD", "OPTIONS", "TRACE", "GET /patients/private-id?token=secret", "https://example.invalid/patient?id=secret", 7, true, ["GET"], { toString: () => "GET" }]) {
    assert.equal(securityEventTargetLabel({
      ...deniedRoute, indicators: { method, url: "/patients/private-id?token=secret" },
      objectId: "private-id", requiredPermissions: ["secret-permission"],
      metadata: { method: "GET", token: "secret-token" },
    }), "API_ROUTE");
  }
  for (const indicators of [undefined, null, {}, "GET", ["GET"]]) {
    assert.equal(securityEventTargetLabel({ ...deniedRoute, indicators }), "API_ROUTE");
  }
});

test("only the exact denied authorization API route shape gains method context", async () => {
  assert.ok(existsSync(helperUrl), "safe label helper must exist");
  const { securityEventTargetLabel } = await import(helperUrl.href);
  for (const [change, want] of [
    [{ objectType: "ACCOUNT", targetRef: "ACCOUNT-abc" }, "ACCOUNT-abc"],
    [{ objectType: "SESSION", targetRef: "SESSION-xyz" }, "SESSION-xyz"],
    [{ action: "LOGIN_FAILED" }, "API_ROUTE"],
    [{ action: "authorization_denied" }, "API_ROUTE"],
    [{ result: "SUCCESS" }, "API_ROUTE"],
    [{ result: "denied" }, "API_ROUTE"],
    [{ objectType: "api_route" }, "api_route"],
    [{ objectType: "ACCOUNT", targetRef: null }, "ACCOUNT"],
    [{ objectType: "SESSION", targetRef: "" }, ""],
    [{ objectType: "SESSION", targetRef: undefined }, "SESSION"],
    [{ action: "OTHER", targetRef: "ROUTE-pseudonym" }, "ROUTE-pseudonym"],
  ]) {
    assert.equal(securityEventTargetLabel({ ...deniedRoute, indicators: { method: "GET" }, ...change }), want);
  }
});

test("denied API route labels never substitute other target or metadata fields", async () => {
  assert.ok(existsSync(helperUrl), "safe label helper must exist");
  const { securityEventTargetLabel } = await import(helperUrl.href);
  assert.equal(securityEventTargetLabel({ ...deniedRoute, targetRef: "/patients/private-id?token=secret", indicators: { method: "POST" }, objectId: "private-id" }), "POST · API_ROUTE");
  assert.equal(securityEventTargetLabel({ ...deniedRoute, targetRef: "/patients/private-id?token=secret", indicators: { method: "HEAD" }, metadata: { method: "GET" } }), "API_ROUTE");
});

test("Security Operations target text is wired to the safe helper", () => {
  const component = readFileSync(new URL("../components/SecurityOperations.tsx", import.meta.url), "utf8");
  assert.match(component, /import\s*\{\s*securityEventTargetLabel\s*\}\s*from\s*["']@\/lib\/security-event-target-label\.mjs["']/);
  assert.match(component, /<small>\{c\.target\}:\s*\{securityEventTargetLabel\(event\)\}<\/small>/);
});
