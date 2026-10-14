import assert from 'node:assert/strict';
export function assertClinicalCI(e){
 assert.equal(e.CI,'true');assert.equal(e.GITHUB_ACTIONS,'true');assert.equal(e.GITHUB_REPOSITORY,'netctc/CarePoint-V4');
 assert.ok(['refs/heads/ci/v4-clinical-release-gate-20261014','refs/heads/v4/development'].includes(e.GITHUB_REF));
 assert.equal(e.NODE_ENV,'test');assert.equal(e.CAREPOINT_CLINICAL_CI_CONFIRM,'CI_DISPOSABLE_CLINICAL_GATE');
 assert.match(e.CAREPOINT_EXPECTED_SOURCE_SHA||'',/^[a-f0-9]{40}$/);assert.equal(e.CAREPOINT_RELEASE_SHA,e.CAREPOINT_EXPECTED_SOURCE_SHA);assert.match(e.CAREPOINT_RELEASE_VERSION||'',/^0\.9\./);
 assert.equal(e.CAREPOINT_API_URL,'http://127.0.0.1:4000/api/v1');
 assert.equal(e.DATABASE_URL,'postgresql://carepoint_ci:ci-disposable-only@postgres:5432/carepoint_v4_clinical_ci?schema=public');assert.equal(e.REDIS_URL,'redis://redis:6379/0');
 assert.equal(e.CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED,'true');
 for(const k of ['PAYMENT_GATEWAY_PROVIDER','INSURANCE_GATEWAY_PROVIDER','CLAIMS_GATEWAY_PROVIDER','NOTIFICATION_GATEWAY_PROVIDER','TELEHEALTH_PROVIDER','DOCUMENT_SCAN_PROVIDER','DICOMWEB_PROVIDER'])assert.equal(e[k],'mock');
 for(const k of ['STRIPE_SECRET_KEY','TWILIO_AUTH_TOKEN','SMTP_PASSWORD','SENDGRID_API_KEY'])assert.ok(!e[k]);
}
