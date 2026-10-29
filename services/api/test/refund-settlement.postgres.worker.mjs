/** One real BillingService instance and Prisma connection per OS process. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Prisma, PrismaClient } from '@prisma/client';
import { assertDisposableProfessionalAcceptanceDatabase } from './professional-decision-disposable-db.guard.mjs';

assertDisposableProfessionalAcceptanceDatabase(process.env);

const require = createRequire(import.meta.url);
const Module = require('node:module');
const ts = require('typescript');
const billingPath = fileURLToPath(new URL('../src/modules/billing/billing.service.ts', import.meta.url));

// The settlement calls only Prisma. Keep the actual BillingService and Prisma
// imports; isolate unrelated DI dependencies to avoid booting the entire API.
const nonSettlementImports = new Set([
  '@carepoint/identity',
  '../../infrastructure/prisma/prisma.module',
  '../../infrastructure/audit/audit.service',
  './payment-gateway.service',
  './insurance-gateway.service',
  './professional-dashboard.engine',
  './appointment-financial-confirmation',
  './refund-reservation',
  '../scheduling/provisional-booking-expiry.policy',
  '../questionnaire-triggers/questionnaire-trigger.service',
]);
const previousLoad = Module._load;
const previousTsLoader = require.extensions['.ts'];
Module._load = function (request, parent, isMain) {
  if (parent?.filename === billingPath && nonSettlementImports.has(request)) return {};
  return previousLoad.call(this, request, parent, isMain);
};
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
      esModuleInterop: true,
    },
  });
  module._compile(outputText, filename);
};

let BillingService;
try {
  ({ BillingService } = require(billingPath));
} finally {
  Module._load = previousLoad;
  if (previousTsLoader) require.extensions['.ts'] = previousTsLoader;
  else delete require.extensions['.ts'];
}

const prisma = new PrismaClient();
let started = false;
let transactionAttempts = 0;
const transactionErrors = [];

if (process.env.TEST_WORKER_MODE === 'force-p2034') {
  // Observe the real transaction boundary, never synthesize an error or retry
  // here. The service must receive Prisma's original PostgreSQL conflict and
  // perform its own retry. Every business query is forwarded unchanged.
  const realTransaction = prisma.$transaction.bind(prisma);
  prisma.$transaction = async (callback, options) => {
    const attempt = ++transactionAttempts;
    if (typeof callback !== 'function' || options?.isolationLevel !== 'Serializable') {
      throw new Error('Forced-conflict test requires a real Serializable interactive transaction');
    }
    try {
      return await realTransaction(async (tx) => {
        if (attempt !== 1) return callback(tx);
        let paused = false;
        const refundDelegate = tx.paymentRefund;
        const observedRefundDelegate = new Proxy(refundDelegate, {
          get(target, property) {
            if (property !== 'findUnique') return Reflect.get(target, property);
            return async (...args) => {
              const refund = await target.findUnique(...args);
              if (!paused && args[0]?.where?.id === process.env.TEST_REFUND_ID) {
                paused = true;
                // The service's own findUnique has now established its stale
                // Serializable snapshot. The competing transaction must commit
                // before its actual updateMany is allowed to run.
                const [{ backend_pid: dbBackendPid, isolation_level: isolationLevel }] = await tx.$queryRaw`
                  SELECT pg_backend_pid()::int AS backend_pid,
                    current_setting('transaction_isolation') AS isolation_level
                `;
                await new Promise((resolve, reject) => {
                  const timer = setTimeout(() => {
                    process.off('message', onMessage);
                    reject(new Error('Timed out waiting for competing transaction commit'));
                  }, 4000);
                  function onMessage(message) {
                    if (message?.type !== 'resume-after-conflicting-commit') return;
                    clearTimeout(timer);
                    process.off('message', onMessage);
                    resolve();
                  }
                  process.on('message', onMessage);
                  process.send({ type: 'refund-snapshot', pid: process.pid,
                    dbBackendPid, isolationLevel, status: refund?.status });
                });
              }
              return refund;
            };
          },
        });
        return callback(new Proxy(tx, {
          get(target, property) {
            if (property === 'paymentRefund') return observedRefundDelegate;
            const value = Reflect.get(target, property);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        }));
      }, options);
    } catch (error) {
      // instanceof rejects fabricated code-shaped errors; rethrow the exact
      // original object so only BillingService can recover from the failure.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        transactionErrors.push({ attempt, code: error.code, name: error.name });
      }
      throw error;
    }
  };
}

process.on('message', async (message) => {
  if (message?.type !== 'go' || started) return;
  started = true;
  try {
    const service = new BillingService(prisma, undefined, undefined, undefined, undefined);
    const result = await service.settleSuccessfulRefund(process.env.TEST_REFUND_ID, process.env.TEST_GATEWAY_REFERENCE);
    if (process.env.TEST_WORKER_MODE === 'crash-after-commit') {
      // A lost acknowledgement after a durable commit: the parent must replay.
      process.exit(47);
      return;
    }
    await prisma.$disconnect();
    process.send({ type: 'result', pid: process.pid, refundId: result.id, status: result.status,
      gatewayRefundRef: result.gatewayRefundRef, transactionAttempts,
      transactionErrors }, () => process.disconnect());
  } catch (error) {
    await prisma.$disconnect().catch(() => {});
    process.send({ type: 'error', pid: process.pid, name: error?.name,
      code: error?.code, message: error?.message }, () => process.exit(1));
  }
});

try {
  const [{ backend_pid: dbBackendPid }] = await prisma.$queryRaw`
    SELECT pg_backend_pid()::int AS backend_pid
  `;
  process.send({ type: 'ready', pid: process.pid, dbBackendPid });
} catch (error) {
  await prisma.$disconnect().catch(() => {});
  process.send({ type: 'error', pid: process.pid, name: error?.name,
    code: error?.code, message: error?.message }, () => process.exit(1));
}
