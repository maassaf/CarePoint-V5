import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const baseUrl = process.env.CAREPOINT_ADMIN_URL ?? "http://127.0.0.1:3000";
const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
const appRoot = path.resolve("apps/admin/app");

if (!email || !password) {
  throw new Error("BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD are required.");
}

function walkPages(directory, output = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) walkPages(target, output);
    if (entry.isFile() && (entry.name === "page.tsx" || entry.name === "page.ts")) {
      output.push(target);
    }
  }
  return output;
}

function routeForPage(file) {
  const relative = path.relative(appRoot, path.dirname(file));
  const parts = relative
    .split(path.sep)
    .filter(Boolean)
    .filter((part) => !(part.startsWith("(") && part.endsWith(")")));
  return "/" + parts.join("/");
}

function isStaticAdminRoute(route) {
  if (route === "/login") return false;
  if (route.startsWith("/api/")) return false;
  if (route.startsWith("/clinical")) return false;
  return !route
    .split("/")
    .some((part) => part.startsWith("[") && part.endsWith("]"));
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

const globalErrors = [];
page.on("pageerror", (error) => {
  globalErrors.push({ type: "pageerror", text: String(error) });
});
page.on("console", (message) => {
  if (message.type() === "error") {
    globalErrors.push({ type: "console", text: message.text() });
  }
});
page.on("requestfailed", (request) => {
  const failure = request.failure()?.errorText ?? "";
  const url = request.url();
  const benignRscAbort =
    failure === "net::ERR_ABORTED" &&
    (() => {
      try {
        return new URL(url).searchParams.has("_rsc");
      } catch {
        return false;
      }
    })();
  if (benignRscAbort) return;
  globalErrors.push({
    type: "requestfailed",
    text: `${request.method()} ${url} ${failure}`,
  });
});

try {
  await page.goto(`${baseUrl}/login`, {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });

  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(1_500);

  if (await page.locator(".admin-mfa-code").count()) {
    throw new Error("Unexpected MFA challenge for the CI bootstrap administrator.");
  }

  const session = await page.request.get(`${baseUrl}/api/admin/auth/session`);
  const sessionBody = await session.json().catch(() => ({}));
  if (session.status() !== 200 || sessionBody.authenticated !== true) {
    throw new Error(
      `Admin browser login failed: session status=${session.status()} authenticated=${String(sessionBody.authenticated)}`,
    );
  }

  console.log(
    JSON.stringify({
      phase: "login",
      status: session.status(),
      authenticated: true,
      result: "PASS",
    }),
  );

  const routes = [...new Set(walkPages(appRoot).map(routeForPage))]
    .filter(isStaticAdminRoute)
    .sort();

  let passed = 0;
  let failed = 0;

  for (const route of routes) {
    const errorOffset = globalErrors.length;
    const serverErrors = [];
    const onResponse = (response) => {
      if (response.status() >= 500) {
        serverErrors.push({ status: response.status(), url: response.url() });
      }
    };
    page.on("response", onResponse);

    let status = 0;
    let finalUrl = "";
    let title = "";
    let bodySnippet = "";
    let navigationError = null;

    try {
      const response = await page.goto(`${baseUrl}${route}`, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      await page.waitForTimeout(300);
      status = response?.status() ?? 0;
      finalUrl = page.url();
      title = await page.title();
      bodySnippet = (await page.locator("body").innerText())
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 180);
    } catch (error) {
      navigationError = String(error);
    } finally {
      page.off("response", onResponse);
    }

    const routeErrors = globalErrors.slice(errorOffset);
    const redirectedToLogin =
      finalUrl !== "" && new URL(finalUrl).pathname === "/login";
    const ok =
      navigationError === null &&
      status >= 200 &&
      status < 400 &&
      status !== 404 &&
      !redirectedToLogin &&
      routeErrors.length === 0 &&
      serverErrors.length === 0;

    if (ok) passed += 1;
    else failed += 1;

    console.log(
      JSON.stringify({
        phase: "page",
        route,
        status,
        finalUrl,
        title,
        bodySnippet,
        result: ok ? "PASS" : "FAIL",
        navigationError,
        errors: routeErrors.slice(0, 3),
        serverErrors: serverErrors.slice(0, 3),
      }),
    );
  }

  console.log(
    JSON.stringify({
      phase: "summary",
      total: routes.length,
      pass: passed,
      fail: failed,
      result: failed === 0 ? "PASS" : "FAIL",
    }),
  );

  if (failed > 0) process.exitCode = 1;
} finally {
  await browser.close();
}
