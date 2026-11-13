// Exact-SHA evidence for compiled, synthetic-staging Flutter JS bundles.
// This is a build artifact integrity gate, not a clinical or visual UAT.
import assert from "node:assert/strict";
import { lstatSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const apps = new Set([
  "patient-mobile", "doctor-mobile", "provider-mobile", "transport-provider-mobile",
]);
function verifiedRegularFile(path) {
  const stat = lstatSync(path);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size > 0,
    "web release artifact is missing, empty or symlinked: " + path);
  return readFileSync(path, "utf8");
}
function verifiedBundledAsset(path) {
  const stat = lstatSync(path);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size > 0,
    "local Flutter engine/font asset missing, empty or symlinked: " + path);
}
function verifyOfflineRendererAndRoboto(base, loader) {
  const metadata = loader.match(/_flutter\.buildConfig\s*=\s*(\{[^;]+\});/);
  assert.ok(metadata, "Flutter build-config missing from loader");
  const buildConfig = JSON.parse(metadata[1]);
  assert.equal(buildConfig.useLocalCanvasKit, true,
    "V4 release must embed its CanvasKit engine instead of fetching CDN resources");
  const manifest = JSON.parse(verifiedRegularFile(resolve(base, "assets", "FontManifest.json")));
  assert.ok(Array.isArray(manifest) && manifest.some(font =>
    font.family === "Roboto" && Array.isArray(font.fonts) &&
    font.fonts.some(item => item.asset === "fonts/fallback/Roboto-Regular.ttf")),
    "offline Roboto fallback font is not declared");
  for (const file of [
    ["assets", "fonts", "fallback", "Roboto-Regular.ttf"],
    ["canvaskit", "chromium", "canvaskit.js"],
    ["canvaskit", "chromium", "canvaskit.wasm"],
  ]) verifiedBundledAsset(resolve(base, ...file));
}
export function verifyStagingFlutterBundle({app, sourceSha, apiBase, root = repositoryRoot}) {
  assert.ok(apps.has(app), "unknown Flutter app for staging release");
  assert.match(sourceSha ?? "", /^[a-f0-9]{40}$/, "an exact 40-character Git SHA is required");
  assert.ok(typeof apiBase === "string" && apiBase.length > 0, "explicit staging API base is required");
  const endpoint = new URL(apiBase);
  assert.equal(endpoint.protocol, "https:", "staging API must use HTTPS");
  assert.ok(endpoint.hostname !== "localhost" && endpoint.hostname !== "127.0.0.1",
    "localhost API may not be embedded in remote staging release");
  const base = resolve(root, "apps", app, "build", "web");
  const index = verifiedRegularFile(resolve(base, "index.html"));
  const loader = verifiedRegularFile(resolve(base, "flutter_bootstrap.js"));
  const javascript = verifiedRegularFile(resolve(base, "main.dart.js"));
  assert.match(index, /flutter_bootstrap\.js/, "HTML entrypoint does not load Flutter bundle");
  assert.match(index, /noindex,nofollow/, "staging release must prevent search indexing");
  assert.match(loader, /_flutter|FlutterLoader|flutter/, "Flutter loader metadata missing");
  assert.ok(javascript.includes(apiBase), "compiled bundle has the wrong API endpoint");
  assert.ok(javascript.includes(sourceSha), "compiled bundle has the wrong source commit");
  verifyOfflineRendererAndRoboto(base, loader);
  return Object.freeze({app, sourceSha, apiBase, sourceOnly: false, clinicalUatExecuted: false});
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const evidence = verifyStagingFlutterBundle({
    app: process.argv[2],
    sourceSha: process.env.CAREPOINT_V4_SOURCE_SHA,
    apiBase: process.env.CAREPOINT_V4_API_BASE,
  });
  console.log("V4_FLUTTER_STAGING_BUNDLE_PASS app=" + evidence.app
    + " exactSourceSha=" + evidence.sourceSha + " clinicalUatExecuted=false");
}
