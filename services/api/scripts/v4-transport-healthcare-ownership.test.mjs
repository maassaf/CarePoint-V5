import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Synthetic service-boundary proof only; Nest/Prisma/Postgres/authenticated UAT NOT_RUN.
// Execute the actual method, never a copied ownership/search implementation.
const source = readFileSync(new URL('../src/modules/transport/transport-saved-locations.module.ts', import.meta.url), 'utf8');
const start = '  async healthcareCenters(rawQuery?: string) {';
const end = '\n  async routePreviewForRequest(';
assert.equal(source.split(start).length - 1, 1, 'unique healthcare method start');
assert.equal(source.split(end).length - 1, 1, 'unique following method boundary');
const from = source.indexOf(start);
const to = source.indexOf(end, from);
assert.ok(to > from, 'ordered method boundaries');
let method = source.slice(from, to).trim();
function erase(exact, replacement, min = 1, max = 1) {
  const count = method.split(exact).length - 1;
  assert.ok(count >= min && count <= max, 'bounded syntax erasure: ' + exact);
  method = method.split(exact).join(replacement);
}
erase('rawQuery?: string', 'rawQuery');
erase('(value): value is string =>', '(value) =>');
erase('(part): part is string =>', '(part) =>');
erase('(row): row is NonNullable<typeof row> =>', '(row) =>');
// The ownership map is the sole added TypeScript generic; zero is allowed for RED.
erase('new Map<string, Set<string>>()', 'new Map()', 0, 1);
class BadRequestException extends Error {}
const healthcareCenters = vm.runInNewContext('({' + method + '}).healthcareCenters', { BadRequestException });
const plain = (value) => JSON.parse(JSON.stringify(value));

const modality = (serviceId, providerId) => ({ serviceId, service: { providerId } });
const context = (serviceId, clinicLocationId) => ({ serviceId, clinicLocationId });
function location(id, providerId, overrides = {}) {
  return {
    id, providerId, label: 'Clinic ' + id, active: true,
    addressValidatedAt: new Date('2026-01-01T00:00:00Z'),
    addressLine1: '1 Synthetic Street', addressLine2: null,
    city: 'Fixture City', region: null, postalCode: '00000', countryCode: 'ZZ',
    latitude: '12.5', longitude: '-45.25', arrivalInstructions: 'Fixture entrance',
    ...overrides,
  };
}
function project(row, select) {
  if (!select) return row;
  return Object.fromEntries(Object.entries(select).map(([key, selection]) => [
    key, selection === true ? row[key] : row[key] == null ? row[key] : project(row[key], selection.select),
  ]));
}
function harness(overrides = {}) {
  const fixtures = {
    modalities: [modality('service-a', 'provider-a'), modality('service-b', 'provider-b')],
    contexts: [context('service-a', 'location-a'), context('service-b', 'location-b')],
    locations: [location('location-a', 'provider-a'), location('location-b', 'provider-b')],
    providers: [
      { id: 'provider-a', displayName: 'Provider A', status: 'ACTIVE' },
      { id: 'provider-b', displayName: 'Provider B', status: 'ACTIVE' },
    ],
    ...overrides,
  };
  const calls = [];
  function delegate(name, rows) {
    return { async findMany(args) {
      calls.push({ name, args: plain(args) });
      return rows(args).map((row) => project(row, args.select));
    } };
  }
  // Mock only database IO. Projection honors select, so omitted ownership cannot
  // accidentally be supplied by a forgiving fixture. No ownership logic lives here.
  const prisma = {
    serviceModality: delegate('serviceModality', () => fixtures.modalities),
    serviceDeliveryContext: delegate('serviceDeliveryContext', () => fixtures.contexts),
    providerLocation: delegate('providerLocation', (args) => fixtures.locations.filter(
      (row) => args.where.id.in.includes(row.id) && row.active && row.addressValidatedAt != null,
    )),
    provider: delegate('provider', (args) => fixtures.providers.filter(
      (row) => args.where.id.in.includes(row.id) && row.status === args.where.status,
    )),
  };
  return { calls, run: async (query) => plain(await healthcareCenters.call({ prisma }, query)) };
}
const ids = (result) => result.items.map((row) => row.id);

// Break caught: dropping the location/provider pair check exposes the foreign center.
test('rejects provider A service pointing only to provider B location', async () => {
  const h = harness({
    modalities: [modality('service-a', 'provider-a')],
    contexts: [context('service-a', 'location-b')],
  });
  assert.deepEqual(await h.run(), { items: [] });
});

test('retains valid A-to-A and B-to-B centers with unchanged response fields', async () => {
  const h = harness();
  const result = await h.run();
  assert.deepEqual(ids(result), ['location-a', 'location-b']);
  assert.deepEqual(result.items[0], {
    id: 'location-a', providerId: 'provider-a', label: 'Provider A · Clinic location-a',
    kind: 'HEALTHCARE', arrivalInstructions: 'Fixture entrance',
    location: {
      address: '1 Synthetic Street, Fixture City, 00000, ZZ',
      latitude: 12.5, longitude: -45.25, placeId: null, source: 'HEALTHCARE_CENTER',
    },
  });
});

test('mixed foreign A-to-B and valid B-to-B context retains B once', async () => {
  const h = harness({ contexts: [
    context('service-a', 'location-b'), context('service-b', 'location-b'),
    context('service-b', 'location-b'),
  ] });
  assert.deepEqual(ids(await h.run()), ['location-b']);
});

test('ownership is checked per location, not against a global eligible provider set', async () => {
  const h = harness({ contexts: [
    context('service-a', 'location-b'), context('service-b', 'location-a'),
  ] });
  assert.deepEqual(await h.run(), { items: [] });
});

test('all eligible owners for the same location survive context ordering', async () => {
  const h = harness({ contexts: [
    context('service-b', 'location-b'), context('service-a', 'location-b'),
  ] });
  assert.deepEqual(ids(await h.run()), ['location-b']);
});

test('missing eligible service ownership fails closed', async () => {
  const h = harness({
    modalities: [{ serviceId: 'service-a', service: null }],
    contexts: [context('service-a', 'location-a')],
  });
  assert.deepEqual(await h.run(), { items: [] });
});

test('context without eligible service identity fails closed', async () => {
  const h = harness({ contexts: [context('unknown-service', 'location-a')] });
  assert.deepEqual(await h.run(), { items: [] });
});

test('empty eligible modalities stop before downstream queries', async () => {
  const h = harness({ modalities: [] });
  assert.deepEqual(await h.run(), { items: [] });
  assert.deepEqual(h.calls.map((call) => call.name), ['serviceModality']);
});

test('empty contexts and null clinic IDs return no centers', async () => {
  for (const contexts of [[], [context('service-a', null)]]) {
    const h = harness({ contexts });
    assert.deepEqual(await h.run(), { items: [] });
    assert.deepEqual(h.calls.map((call) => call.name), ['serviceModality', 'serviceDeliveryContext']);
  }
});

test('search stays trimmed, case-insensitive, and covers provider, label and address', async () => {
  for (const query of ['  PROVIDER A  ', 'clinic LOCATION-A']) {
    assert.deepEqual(ids(await harness().run(query)), ['location-a']);
  }
  assert.deepEqual(ids(await harness().run('SYNTHETIC street')), ['location-a', 'location-b']);
  assert.deepEqual(await harness().run('no-such-fixture'), { items: [] });
});

test('oversized query rejects before database IO and 120 characters remain accepted', async () => {
  const h = harness();
  await assert.rejects(h.run('x'.repeat(121)), BadRequestException);
  assert.equal(h.calls.length, 0);
  assert.deepEqual(await h.run('x'.repeat(120)), { items: [] });
});

test('active validated locations still require an active provider', async () => {
  const h = harness({ locations: [
    location('location-a', 'provider-a', { active: false }),
    location('location-b', 'provider-b', { addressValidatedAt: null }),
  ] });
  assert.deepEqual(await h.run(), { items: [] });
  const inactiveProvider = harness({ providers: [
    { id: 'provider-a', displayName: 'Provider A', status: 'INACTIVE' },
    { id: 'provider-b', displayName: 'Provider B', status: 'ACTIVE' },
  ] });
  assert.deepEqual(ids(await inactiveProvider.run()), ['location-b']);
});

test('final response remains capped at 50 centers', async () => {
  const locations = Array.from({ length: 51 }, (_, i) => location('location-' + i, 'provider-a'));
  const h = harness({
    modalities: [modality('service-a', 'provider-a')],
    contexts: locations.map((row) => context('service-a', row.id)),
    locations,
  });
  const result = await h.run();
  assert.equal(result.items.length, 50);
  assert.equal(result.items[49].id, 'location-49');
});

test('queries select ownership identities and preserve eligibility, order and caps', async () => {
  const h = harness();
  await h.run();
  assert.deepEqual(h.calls, [
    { name: 'serviceModality', args: {
      where: { modality: 'CLINIC', active: true, service: { active: true, provider: { status: 'ACTIVE' } } },
      select: { serviceId: true, service: { select: { providerId: true } } }, take: 500,
    } },
    { name: 'serviceDeliveryContext', args: {
      where: { modality: 'CLINIC', serviceId: { in: ['service-a', 'service-b'] }, clinicLocationId: { not: null } },
      select: { serviceId: true, clinicLocationId: true }, take: 500,
    } },
    { name: 'providerLocation', args: {
      where: { id: { in: ['location-a', 'location-b'] }, active: true, addressValidatedAt: { not: null } },
      orderBy: [{ city: 'asc' }, { label: 'asc' }], take: 200,
    } },
    { name: 'provider', args: {
      where: { id: { in: ['provider-a', 'provider-b'] }, status: 'ACTIVE' },
      select: { id: true, displayName: true },
    } },
  ]);
});
