import assert from 'node:assert/strict';

/** Read-only network gate, hardcoded to the private UAT host and exact source SHA. */
const base = 'http://carepoint-v4-uat-api-20261012:4200/api/v1';
const requiredSha = '0f97c912040a8a82536c7335afea8a587db2ac0d';
assert.equal(process.env.CAREPOINT_UAT_API_BASE, base,
  'Only the private clone API is permitted');

async function call(path, method = 'GET') {
  const r = await fetch(base + path, {
    method,
    redirect: 'manual',
    headers: method === 'POST' ? {'content-type': 'application/json'} : {},
    body: method === 'POST' ? '{}' : undefined,
    signal: AbortSignal.timeout(5000),
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function main() {
  const health = await call('/health/ready');
  assert.equal(health.status, 200, 'UAT must be healthy');
  assert.equal(health.body.release?.sha, requiredSha,
    'Cannot test the device guard against an old API');
  assert.equal(health.body.dependencies?.postgres, true);
  assert.equal(health.body.dependencies?.redis, true);
  const checks = [
    ['patient-prep', 'GET', '/patient/appointments/uat-unknown/prep'],
    ['patient-orders', 'GET', '/clinical-orders/me'],
    ['provider-queue', 'GET', '/provider/work-queue'],
    ['provider-readiness', 'GET', '/provider/appointments/uat-unknown/previsit-readiness'],
    ['prescription', 'POST', '/clinical-orders/appointments/uat-unknown/prescriptions'],
    ['laboratory', 'POST', '/clinical-orders/appointments/uat-unknown/laboratory'],
    ['provider-followup', 'POST', '/provider/encounters/uat-unknown/follow-up'],
    ['patient-followup', 'GET', '/patient/encounters/uat-unknown/follow-up'],
  ];
  let passed = 0;
  for (const [name, method, path] of checks) {
    const result = await call(path, method);
    assert.ok([401, 403].includes(result.status),
      name + ': expected authentication denial, got HTTP ' + result.status);
    ++passed;
    console.log('PASS', name, 'HTTP', result.status);
  }
  console.log('RESULT CLONE_UAT_PREFLIGHT', passed + '/8 PASS', 'SHA', requiredSha.slice(0, 8));
}
main().catch(e => {
  console.error('BLOCKED CLONE_UAT_PREFLIGHT:', e.message);
  process.exitCode = 1;
});
