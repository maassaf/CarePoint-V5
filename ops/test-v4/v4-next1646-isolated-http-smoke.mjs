import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const port=Number(process.env.CPV4_ADMIN_TEST_PORT || 3000);
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535);
const base="http://127.0.0.1:"+port;

async function request(path){
  const response=await fetch(base+path,{redirect:"manual",signal:AbortSignal.timeout(6000)});
  const raw=Buffer.from(await response.arrayBuffer());
  assert.ok(raw.length<4_000_000);
  return {status:response.status,raw};
}

const root=await request("/");
assert.ok([200,301,302,303,307,308].includes(root.status));

const login=await request("/login");
assert.equal(login.status,200);
const html=login.raw.toString("utf8");
assert.match(html,/<html/i);
assert.ok(login.raw.length>500);

const refs=[...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(x=>x[1]);
assert.ok(refs.length>=1,"Generated login does not reference Next.js static assets");
const asset=await request(refs[0]);
assert.equal(asset.status,200);
assert.ok(asset.raw.length>20);

const buildId=readFileSync("apps/admin/.next/BUILD_ID","utf8").trim();
assert.ok(/^[A-Za-z0-9_-]{4,100}$/.test(buildId));

console.log(JSON.stringify({
  result:"ISOLATED_ADMIN_NEXT1646_HTTP_SMOKE_PASS",
  loginHttpStatus:login.status,
  rootHttpStatus:root.status,
  firstStaticAssetHttpStatus:asset.status,
  firstStaticAssetSha256:createHash("sha256").update(asset.raw).digest("hex"),
  buildId,
  externalNetworkUsed:false,
  authenticatedClinicalUatPassed:0,
  productionDeploymentAuthorized:false,
}));
