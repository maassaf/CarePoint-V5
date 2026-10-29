/** Two-process idempotent settlement against disposable PostgreSQL, never V3/V4. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { assertDisposableProfessionalAcceptanceDatabase } from './professional-decision-disposable-db.guard.mjs';
import { reserveCapturedRefund } from '../src/modules/billing/refund-reservation.ts';

assertDisposableProfessionalAcceptanceDatabase(process.env);

const prisma = new PrismaClient();
const workerFile = fileURLToPath(new URL('./refund-settlement.postgres.worker.mjs', import.meta.url));
const unique = (kind) => `${kind}-${randomUUID()}`;
let patientId, providerId, serviceId, fixtureCount = 0;

function launchWorker(refundId, gatewayReference, mode = 'normal') {
  const child = fork(workerFile, [], {
    execArgv: [],
    env: { ...process.env, TEST_REFUND_ID: refundId, TEST_GATEWAY_REFERENCE: gatewayReference,
      TEST_WORKER_MODE: mode },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  let output = '';
  child.stderr.on('data', (data) => { output += data.toString().slice(0, 4096); });
  const timer = setTimeout(() => child.kill('SIGKILL'), 25000);
  timer.unref();
  let readyResolve, readyReject, resultResolve, resultReject, snapshotResolve, snapshotReject, exitResolve;
  const ready = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject; });
  const result = new Promise((resolve, reject) => { resultResolve = resolve; resultReject = reject; });
  const snapshot = new Promise((resolve, reject) => { snapshotResolve = resolve; snapshotReject = reject; });
  const exit = new Promise((resolve) => { exitResolve = resolve; });
  // Both can reject on early worker failure, even when the caller awaits one
  // first. Register handlers immediately to avoid an unhandled rejection.
  void ready.catch(() => {});
  void result.catch(() => {});
  void snapshot.catch(() => {});
  let readySeen = false, resultSeen = false;
  child.on('message', (msg) => {
    if (msg?.type === 'ready') { readySeen = true; readyResolve(msg); }
    if (msg?.type === 'refund-snapshot') snapshotResolve(msg);
    if (msg?.type === 'result') { resultSeen = true; resultResolve(msg); }
    if (msg?.type === 'error') {
      snapshotReject(new Error(`Worker snapshot failed: ${JSON.stringify(msg)}`));
      resultSeen = true;
      resultReject(new Error(`Worker ${child.pid}: ${JSON.stringify(msg)} ${output}`));
    }
  });
  child.on('error', (error) => {
    snapshotReject(error);
    if (!readySeen) readyReject(error);
    if (!resultSeen) { resultSeen = true; resultReject(error); }
  });
  child.on('exit', (code, signal) => {
    clearTimeout(timer);
    const summary = { pid: child.pid, code, signal, output };
    snapshotReject(new Error(`Worker exited before requested snapshot ${JSON.stringify(summary)}`));
    if (!readySeen) readyReject(new Error(`Worker exited before ready ${JSON.stringify(summary)}`));
    if (!resultSeen) {
      resultSeen = true;
      resultReject(new Error(`Worker exited without result ${JSON.stringify(summary)}`));
    }
    exitResolve(summary);
  });
  return { child, ready, result, snapshot, exit };
}

async function createPendingFullRefund() {
  const amountMinor = 10000;
  // Synthetic slots cannot overlap for the same doctor.
  const startsAt = new Date(Date.parse('2026-11-25T12:00:00Z') + fixtureCount++ * 7200000);
  const appointment = await prisma.appointment.create({ data: {
    patientId, providerId, serviceId, modality: 'CLINIC', startsAt,
    endsAt: new Date(startsAt.getTime() + 3600000), status: 'CONFIRMED',
  } });
  const snapshot = await prisma.pricingSnapshot.create({ data: {
    appointmentId: appointment.id, patientId, providerId, serviceId, modality: 'CLINIC',
    serviceName: 'Synthetic two-process settlement', currency: 'SAR',
    unitPriceMinor: amountMinor, totalMinor: amountMinor,
  } });
  const invoice = await prisma.invoice.create({ data: {
    number: unique('invoice'), appointmentId: appointment.id, pricingSnapshotId: snapshot.id,
    patientId, providerId, currency: 'SAR', totalMinor: amountMinor,
    patientResponsibilityMinor: amountMinor, insurerResponsibilityMinor: 0,
    amountPaidMinor: amountMinor, amountRefundedMinor: 0, balanceDueMinor: 0,
    status: 'PAID',
  } });
  const intent = await prisma.paymentIntent.create({ data: {
    invoiceId: invoice.id, patientId, providerId, amountMinor, currency: 'SAR',
    gateway: 'MOCK_PSP', gatewayIntentRef: unique('mock-capture'),
    idempotencyKey: unique('payment'), status: 'SUCCEEDED',
  } });
  const refundIdempotencyKey = unique('refund');
  await reserveCapturedRefund(prisma, {
    paymentIntentId: intent.id, idempotencyKey: refundIdempotencyKey,
    amountMinor, currency: 'SAR', reason: 'disposable process race',
  });
  // The reservation helper returns a decision envelope. Inspect the durable
  // row itself: the integration contract is the persisted PENDING refund.
  const refund = await prisma.paymentRefund.findFirstOrThrow({ where: {
    paymentIntentId: intent.id,
  } });
  assert.equal(refund.status, 'PENDING');
  return { invoiceId: invoice.id, refundId: refund.id };
}

async function assertSettledOnce(fixture, permittedRefs) {
  const [refund, invoice, ledger] = await Promise.all([
    prisma.paymentRefund.findUniqueOrThrow({ where: { id: fixture.refundId } }),
    prisma.invoice.findUniqueOrThrow({ where: { id: fixture.invoiceId } }),
    prisma.providerLedgerEntry.findMany({ where: { refundId: fixture.refundId, type: 'REFUND' } }),
  ]);
  assert.equal(refund.status, 'SUCCEEDED');
  assert.ok(permittedRefs.includes(refund.gatewayRefundRef), `unexpected gatewayRef ${refund.gatewayRefundRef}`);
  assert.equal(invoice.amountRefundedMinor, 10000);
  assert.equal(invoice.status, 'REFUNDED');
  assert.equal(ledger.length, 1);
  assert.equal(ledger[0].amountMinor, -10000);
  return { refund, invoice, ledger };
}

test('independent Node processes settle PENDING refunds exactly once across five races and lost acknowledgement',
  { timeout: 180000 }, async (t) => {
    t.after(async () => prisma.$disconnect());
    const doctor = await prisma.user.create({ data: {
      email: `${randomUUID()}@synthetic.profacc.invalid`, role: 'DOCTOR', passwordHash: 'not-a-password',
    } });
    const patientUser = await prisma.user.create({ data: {
      email: `${randomUUID()}@synthetic.profacc.invalid`, role: 'PATIENT', passwordHash: 'not-a-password',
    } });
    const provider = await prisma.provider.create({ data: {
      userId: doctor.id, class: 'DOCTOR', status: 'ACTIVE', displayName: 'Synthetic process-race provider',
    } });
    const patient = await prisma.patientProfile.create({ data: {
      userId: patientUser.id, firstName: 'Synthetic', lastName: 'Process Race',
    } });
    const service = await prisma.service.create({ data: {
      providerId: provider.id, name: 'Synthetic process-race test', currency: 'SAR',
    } });
    patientId = patient.id; providerId = provider.id; serviceId = service.id;

    await t.test('a real PostgreSQL P2034 is retried by BillingService without duplicating the ledger',
      async (forcedTest) => {
        // Regression caught: removing the service's P2034 retry makes this fail.
        // Unlike a simultaneous start, this schedule guarantees the first
        // transaction attempts to update a row changed after its snapshot.
        const fixture = await createPendingFullRefund();
        const gatewayReference = unique('mock-forced-p2034');
        const worker = launchWorker(fixture.refundId, gatewayReference, 'force-p2034');
        forcedTest.after(() => { if (!worker.child.killed) worker.child.kill(); });
        await worker.ready;
        worker.child.send({ type: 'go' });
        const snapshot = await worker.snapshot;
        assert.equal(snapshot.status, 'PENDING');
        assert.equal(snapshot.isolationLevel, 'serializable');

        // This is the parent process's real, independent Prisma connection.
        // A same-value UPDATE creates a new PostgreSQL tuple version without
        // settling the refund or altering any business field. Commit it before
        // allowing the service's original callback to continue.
        const writerBackendPid = await prisma.$transaction(async (tx) => {
          const [{ backend_pid: backendPid }] = await tx.$queryRaw`
            SELECT pg_backend_pid()::int AS backend_pid
          `;
          assert.notEqual(backendPid, snapshot.dbBackendPid);
          const updated = await tx.paymentRefund.updateMany({
            where: { id: fixture.refundId, status: 'PENDING' },
            data: { status: 'PENDING' },
          });
          assert.equal(updated.count, 1);
          return backendPid;
        });
        assert.notEqual(process.pid, snapshot.pid);
        worker.child.send({ type: 'resume-after-conflicting-commit' });
        const result = await worker.result;
        assert.equal(result.status, 'SUCCEEDED');
        assert.equal(result.transactionAttempts, 2, 'BillingService itself retries the aborted transaction');
        assert.deepEqual(result.transactionErrors, [{ attempt: 1, code: 'P2034',
          name: 'PrismaClientKnownRequestError' }], 'real error observed and rethrown at Prisma transaction boundary');
        assert.equal((await worker.exit).code, 0);
        const stored = await assertSettledOnce(fixture, [gatewayReference]);
        assert.equal(result.gatewayRefundRef, stored.refund.gatewayRefundRef);

        const replay = launchWorker(fixture.refundId, unique('mock-forced-p2034-replay'));
        forcedTest.after(() => { if (!replay.child.killed) replay.child.kill(); });
        await replay.ready;
        replay.child.send({ type: 'go' });
        assert.equal((await replay.result).gatewayRefundRef, gatewayReference);
        assert.equal((await replay.exit).code, 0);
        assert.deepEqual(await assertSettledOnce(fixture, [gatewayReference]), stored);
        forcedTest.diagnostic(JSON.stringify({ forcedP2034: 1, transactionAttempts: 2,
          serviceBackendPid: snapshot.dbBackendPid, writerBackendPid, ledgerEntries: 1 }));
      });

    for (let trial = 1; trial <= 5; trial++) {
      const fixture = await createPendingFullRefund();
      const refs = [unique(`mock-race-${trial}-a`), unique(`mock-race-${trial}-b`)];
      const workers = refs.map((ref) => launchWorker(fixture.refundId, ref));
      t.after(() => workers.forEach((worker) => { if (!worker.child.killed) worker.child.kill(); }));
      const ready = await Promise.all(workers.map((worker) => worker.ready));
      assert.equal(new Set(ready.map((entry) => entry.pid)).size, 2, 'two distinct OS processes');
      assert.equal(new Set(ready.map((entry) => entry.dbBackendPid)).size, 2,
        'two distinct PostgreSQL backend connections');
      workers.forEach((worker) => worker.child.send({ type: 'go' }));
      const results = await Promise.all(workers.map((worker) => worker.result));
      assert.ok(results.every((entry) => entry.status === 'SUCCEEDED'));
      const exited = await Promise.all(workers.map((worker) => worker.exit));
      assert.ok(exited.every((entry) => entry.code === 0), JSON.stringify(exited));
      const stored = await assertSettledOnce(fixture, refs);
      assert.ok(results.every((entry) => entry.gatewayRefundRef === stored.refund.gatewayRefundRef));

      const replay = launchWorker(fixture.refundId, unique(`mock-replay-${trial}`));
      await replay.ready;
      replay.child.send({ type: 'go' });
      const replayResult = await replay.result;
      assert.equal(replayResult.gatewayRefundRef, stored.refund.gatewayRefundRef);
      assert.equal((await replay.exit).code, 0);
      const afterReplay = await assertSettledOnce(fixture, refs);
      assert.deepEqual(afterReplay, stored, `replay ${trial} must not modify persisted financial state`);
    }

    const lostAckFixture = await createPendingFullRefund();
    const lostAckRef = unique('mock-lost-ack');
    const lostAck = launchWorker(lostAckFixture.refundId, lostAckRef, 'crash-after-commit');
    // Expected non-zero termination before the caller receives an acknowledgement.
    lostAck.result.catch(() => {});
    await lostAck.ready;
    lostAck.child.send({ type: 'go' });
    assert.equal((await lostAck.exit).code, 47);
    const postCrash = await assertSettledOnce(lostAckFixture, [lostAckRef]);
    const recovery = launchWorker(lostAckFixture.refundId, unique('mock-lost-ack-replay'));
    await recovery.ready;
    recovery.child.send({ type: 'go' });
    assert.equal((await recovery.result).gatewayRefundRef, lostAckRef);
    assert.equal((await recovery.exit).code, 0);
    assert.deepEqual(await assertSettledOnce(lostAckFixture, [lostAckRef]), postCrash);
  });
