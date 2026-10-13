import assert from 'node:assert/strict';

/** Only for private CarePoint V4 clone, with independently provisioned UAT accounts. */
const base = 'http://carepoint-v4-uat-api-20261012:4200/api/v1';
const expectedSha = '0f97c912040a8a82536c7335afea8a587db2ac0d';
const env = process.env;
assert.equal(env.CAREPOINT_UAT_API_BASE, base, 'Refuse non-isolated API');
assert.equal(env.CAREPOINT_UAT_EXPECTED_SHA, expectedSha, 'Refuse old source SHA');
assert.equal(env.CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN, 'uat.carepoint.test');
assert.match(env.CAREPOINT_UAT_TELE_APPOINTMENT_ID || '', /^[a-zA-Z0-9_-]{8,128}$/);
assert.ok(env.CAREPOINT_PILOT_FIXTURE_PASSWORD, 'Private test password not provided');

async function call(path, options = {}) {
  const r = await fetch(base + path, {
    method: options.method || 'GET',
    redirect: 'manual',
    headers: {
      ...(options.token ? {authorization: 'Bearer ' + options.token} : {}),
      ...(options.body ? {'content-type': 'application/json'} : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  return {status: r.status, body: await r.json().catch(() => ({}))};
}
async function patientToken(letter) {
  const result = await call('/iam/login', {
    method: 'POST',
    body: {
      email: 'pilot.patient.' + letter + '@uat.carepoint.test',
      password: env.CAREPOINT_PILOT_FIXTURE_PASSWORD,
    },
  });
  assert.equal(result.status, 201, 'UAT patient login failed');
  assert.ok(typeof result.body.accessToken === 'string');
  return result.body.accessToken;
}
async function main() {
  const ready = await call('/health/ready');
  assert.equal(ready.status, 200);
  assert.equal(ready.body.release?.sha, expectedSha, 'Release identity mismatch');
  assert.equal(ready.body.dependencies?.postgres, true);
  assert.equal(ready.body.dependencies?.redis, true);
  const path = '/patient/appointments/' + env.CAREPOINT_UAT_TELE_APPOINTMENT_ID + '/prep';
  assert.equal((await call(path)).status, 401, 'Anonymous access must fail');
  const [a,b] = await Promise.all([patientToken('a'),patientToken('b')]);
  const before = await call(path, {token:a});
  assert.equal(before.status, 200);
  assert.equal(before.body.tasks?.length, 4);
  const device = before.body.tasks.find(task => task.code === 'DEVICE_CHECK');
  assert.ok(device?.required);
  assert.equal(device.status, 'PENDING');
  assert.equal(before.body.readiness?.ready, false);
  assert.ok([403,404].includes((await call(path,{token:b})).status),
    'Different patient must not read preparation');
  console.log('PASS EXACT_SHA_PRIVATE_PATIENT_PREP_READ');

  if (env.CAREPOINT_UAT_TEST_CONFIRM !== 'CHECK_MANDATORY_DEVICE_WAIVER') {
    console.log('RESULT READ_ONLY_PASS; rejection PATCH deliberately disabled');
    return;
  }
  const rejected = await call(path + '/DEVICE_CHECK', {
    token: a, method: 'PATCH', body: {status: 'NOT_APPLICABLE'},
  });
  assert.equal(rejected.status, 400,
    'Mandatory DEVICE_CHECK must reject NOT_APPLICABLE');
  const after = await call(path, {token:a});
  assert.equal(after.status, 200);
  assert.equal(after.body.tasks.length, before.body.tasks.length);
  assert.equal(after.body.tasks.find(task => task.code === 'DEVICE_CHECK')?.status, 'PENDING');
  assert.equal(after.body.readiness?.ready, false);
  console.log('RESULT AUTHENTICATED_MANDATORY_DEVICE_WAIVER_HTTP_PASS');
}
main().catch(error => {
  console.error('FAIL AUTHENTICATED_DEVICE_CHECK:', error.message);
  process.exitCode = 1;
});
