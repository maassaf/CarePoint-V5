import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';

// Exercise the production service method bodies with synthetic persistence
// and presentation boundaries: no Nest, Prisma client, DB or network needed.
const sourcePath = resolve(dirname(fileURLToPath(import.meta.url)), '../src/modules/orders/orders.service.ts');
const source = readFileSync(sourcePath, 'utf8');

function findClosingBrace(input, openIndex, methodName) {
  let depth = 0;
  let quote = null;
  for (let index = openIndex; index < input.length; index += 1) {
    const current = input[index];
    const next = input[index + 1];
    if (quote) {
      if (current === '\\') index += 1;
      else if (current === quote) quote = null;
      continue;
    }
    if (current === '"' || current === "'") {
      quote = current;
      continue;
    }
    if (current === '`') throw new Error(`${methodName}: unsupported template literal in extracted method`);
    if (current === '/' && next === '/') {
      while (index < input.length && input[index] !== '\n') index += 1;
      continue;
    }
    if (current === '/' && next === '*') {
      const end = input.indexOf('*/', index + 2);
      if (end < 0) throw new Error(`${methodName}: unterminated comment`);
      index = end + 1;
      continue;
    }
    if (current === '{') depth += 1;
    if (current === '}') {
      depth -= 1;
      if (depth === 0) return index;
      if (depth < 0) throw new Error(`${methodName}: unexpected brace`);
    }
  }
  throw new Error(`${methodName}: missing closing brace`);
}

function realMethod(name, untypedSignature) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = source.match(new RegExp(`^  (?:private )?async ${escapedName}\\([^\\n]*$`, 'm'));
  assert.ok(match, `production method ${name} must exist`);
  const declarations = source.match(new RegExp(`^  (?:private )?async ${escapedName}\\(`, 'gm'));
  assert.equal(declarations.length, 1, `method ${name} must be unambiguous`);
  assert.ok(match[0].endsWith(' {'), `${name}: expected single-line typed signature`);
  const openIndex = match.index + match[0].lastIndexOf('{');
  const closeIndex = findClosingBrace(source, openIndex, name);
  return `${untypedSignature} ${source.slice(openIndex, closeIndex + 1)}`;
}

class ForbiddenException extends Error {}
const methodMap = {
  getOrder: 'async getOrder(principal, orderId)',
  orderAccessBasis: 'async orderAccessBasis(principal, order)',
  providerPatientAccessBasis: 'async providerPatientAccessBasis(providerId, patientId)',
  providerPatientOrders: 'async providerPatientOrders(principal, patientId)',
};
const methods = vm.runInNewContext(`({${Object.entries(methodMap).map(([name, signature]) => realMethod(name, signature)).join(',\n')}})`, {
  ForbiddenException,
  ORDER_CONSENT_SCOPE: 'CLINICAL_ORDER_READ',
  ORDER_CONSENT_VERSION: 'clinical-orders-v1',
  TREATMENT_LOOKBACK_DAYS: 365,
  TREATMENT_LOOKAHEAD_DAYS: 30,
  Date,
  Promise,
});

const patientId = 'patient-7';
const ownOrder = Object.freeze({ id: 'order-a', patientId, providerId: 'provider-a', type: 'LABORATORY', status: 'SIGNED' });
const foreignOrder = Object.freeze({ id: 'order-b', patientId, providerId: 'provider-b', type: 'LABORATORY', status: 'SIGNED' });

function makeService({
  target = foreignOrder,
  accountRole = 'DOCTOR',
  providerId = 'provider-a',
  principalPatientId = patientId,
  historicalOwnOrder = false,
  treatment = false,
  consentVersion = null,
} = {}) {
  const events = [];
  const presented = [];
  const lookups = [];
  const principal = { accountId: accountRole === 'PATIENT' ? 'account-p' : 'account-a', role: accountRole };
  const service = {
    ...methods,
    prisma: {
      appointment: {
        findFirst: async ({ where }) => {
          lookups.push({ type: 'appointment', where });
          return treatment ? { id: 'appointment-valid' } : null;
        },
      },
      consent: {
        findFirst: async ({ where }) => {
          lookups.push({ type: 'consent', where });
          return consentVersion ? { version: consentVersion } : null;
        },
      },
      clinicalOrder: {
        findFirst: async ({ where }) => {
          lookups.push({ type: 'own-order', where });
          return historicalOwnOrder ? ownOrder : null;
        },
        findMany: async ({ where }) => {
          lookups.push({ type: 'list', where });
          return [ownOrder];
        },
      },
      patientProfile: {
        findUnique: async ({ where }) => {
          lookups.push({ type: 'patient', where });
          return { id: patientId };
        },
      },
    },
    audit: { write: async (event) => { events.push(event); } },
    requireOrder: async (id) => {
      assert.equal(id, target.id);
      return target;
    },
    requireActiveProvider: async (actualPrincipal) => {
      assert.equal(actualPrincipal, principal);
      return { id: providerId, status: 'ACTIVE', class: accountRole };
    },
    requirePatient: async (actualPrincipal) => {
      assert.equal(actualPrincipal, principal);
      return { id: principalPatientId };
    },
    presentOrder: async (order, basis, patientView) => {
      presented.push({ id: order.id, basis, patientView });
      return { id: order.id, accessBasis: basis, patientView };
    },
  };
  return { service, principal, events, presented, lookups };
}

test('provider can read exactly their own order without consent or active relationship', async () => {
  const context = makeService({ target: ownOrder });
  const result = await context.service.getOrder(context.principal, ownOrder.id);
  assert.deepEqual({ ...result }, { id: 'order-a', accessBasis: 'OWN_AUTHORSHIP', patientView: false });
  assert.equal(context.presented.length, 1);
  assert.deepEqual(context.events.map((event) => event.action), ['CLINICAL_ORDER_READ']);
  assert.equal(context.lookups.length, 0, 'own-order read should not require a patient-wide basis');
});

for (const accountRole of ['DOCTOR', 'OTHER_PROVIDER']) {
  test(`${accountRole} cannot read another provider's order solely from different same-patient authorship`, async () => {
    const context = makeService({ historicalOwnOrder: true, accountRole });
    await assert.rejects(() => context.service.getOrder(context.principal, foreignOrder.id), ForbiddenException);
    assert.deepEqual(context.presented, [], 'deny before presenting or decrypting the foreign order');
    assert.deepEqual(context.events.map((event) => [event.action, event.result]), [['CLINICAL_ORDER_READ_DENIED', 'DENIED']]);
    assert.equal(context.lookups.find((entry) => entry.type === 'own-order')?.where.providerId, 'provider-a');
    assert.equal(context.lookups.find((entry) => entry.type === 'own-order')?.where.patientId, patientId);
  });
}

test('target foreign order remains readable with valid treatment relationship', async () => {
  const context = makeService({ treatment: true });
  const result = await context.service.getOrder(context.principal, foreignOrder.id);
  assert.deepEqual({ ...result }, { id: 'order-b', accessBasis: 'TREATMENT_RELATIONSHIP', patientView: false });
  assert.deepEqual(context.events.map((event) => [event.action, event.result]), [['CLINICAL_ORDER_READ', 'SUCCESS']]);
});

test('target foreign order remains readable with valid versioned consent', async () => {
  const context = makeService({ consentVersion: 'clinical-orders-v1' });
  const result = await context.service.getOrder(context.principal, foreignOrder.id);
  assert.deepEqual({ ...result }, { id: 'order-b', accessBasis: 'PATIENT_CONSENT', patientView: false });
  assert.deepEqual(context.events.map((event) => [event.action, event.result]), [['CLINICAL_ORDER_READ', 'SUCCESS']]);
});

test('patient can read own target order but not another patient target', async () => {
  const own = makeService({ accountRole: 'PATIENT' });
  const result = await own.service.getOrder(own.principal, foreignOrder.id);
  assert.deepEqual({ ...result }, { id: 'order-b', accessBasis: 'PATIENT_SELF', patientView: true });
  assert.deepEqual(own.events.map((event) => event.purpose), ['PATIENT_ACCESS']);

  const alien = makeService({ accountRole: 'PATIENT', principalPatientId: 'patient-elsewhere' });
  await assert.rejects(() => alien.service.getOrder(alien.principal, foreignOrder.id), ForbiddenException);
  assert.deepEqual(alien.presented, []);
  assert.deepEqual(alien.events.map((event) => event.action), ['CLINICAL_ORDER_READ_DENIED']);
});

test('patient-level provider list still restricts own-authorship fallback to caller orders', async () => {
  const context = makeService({ historicalOwnOrder: true });
  const result = await context.service.providerPatientOrders(context.principal, patientId);
  assert.equal(result.accessBasis, 'OWN_AUTHORSHIP');
  assert.deepEqual({ ...context.lookups.find((entry) => entry.type === 'list')?.where }, {
    patientId,
    providerId: 'provider-a',
  });
  assert.deepEqual(context.presented.map((entry) => entry.id), ['order-a']);
});
