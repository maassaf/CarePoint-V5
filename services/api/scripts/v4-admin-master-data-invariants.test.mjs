// Node 18 source/model regression: executes actual service bodies, not Nest/Prisma runtime.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const source = readFileSync(new URL('../src/modules/admin-master-data/admin-master-data.module.ts', import.meta.url), 'utf8');
const signatures = {
  createSpecialty: 'principal, input', updateSpecialty: 'principal, id, input',
  createCategory: 'principal, input', updateCategory: 'principal, id, input',
  requireSpecialty: 'id', requireCategory: 'id', code: 'value, name', slug: 'value',
  labels: 'value', family: 'value', credentialTypes: 'values', log: 'principal, action, objectType, objectId, metadata',
};
const methods = Object.entries(signatures).map(([name, args]) => {
  const header = new RegExp(`^  (?:private )?(async )?${name}\\([^\\n]+\\{\\n`, 'm').exec(source);
  assert.ok(header, `actual method ${name} exists`);
  const start = header.index + header[0].length;
  const end = source.indexOf('\n  }', start);
  assert.ok(end > start && end - start < 16000, `bounded method ${name}`);
  const body = source.slice(start, end)
    .replace(/ as unknown as Prisma\.InputJsonValue/g, '')
    .replace(/ as Prisma\.InputJsonValue/g, '')
    .replace(/ as Record<string, unknown>/g, '')
    .replace(/let ancestorId: string \| null/g, 'let ancestorId');
  return `${header[1] || ''}${name}(${args}) {\n${body}\n}`;
}).join('\n');

function fixture(rows = [{ id: 'a', code: 'AA', slug: 'aa', parentId: null, active: true, capabilities: {} }]) {
  const state = new Map(rows.map(row => [row.id, { ...row }]));
  const writes = [], audits = [];
  let reads = 0;
  const model = {
    async findUnique({ where }) {
      assert.ok(++reads <= 20, 'ancestor traversal must terminate');
      return state.get(where.id) ?? null;
    },
    async create({ data }) { const row = { id: 'new', ...data }; writes.push(row); state.set(row.id, row); return row; },
    async update({ where, data }) { const row = { ...state.get(where.id), ...data }; writes.push({ ...data }); state.set(where.id, row); return row; },
  };
  class BadRequestException extends Error {}
  const context = vm.createContext({ BadRequestException, parseProviderCategoryCapabilities: () => ({}) });
  const service = vm.runInContext(`new (class { ${methods} })()`, context, { timeout: 1000 });
  service.prisma = { medicalSpecialty: model, providerCategory: model };
  service.audit = { async write(event) { audits.push(event); } };
  return { service, state, writes, audits, BadRequestException };
}
const principal = { accountId: 'admin' };
const labels = { en: 'Name', ar: 'اسم', fr: 'Nom', es: 'Nombre' };
for (const entity of ['Specialty', 'Category']) {
  for (const operation of ['create', 'update']) {
    for (const [label, supplied, want] of [['true', true, true], ['false', false, false], ['omitted', undefined, operation === 'create']]) {
      test(`${operation}${entity}: ${label} preserves boolean/default`, async () => {
        const f = fixture([{ id: 'a', code: 'AA', slug: 'aa', parentId: null, active: false, capabilities: {} }]);
        const input = { code: 'AA', slug: 'aa', labels, family: 'CLINIC', ...(supplied === undefined ? {} : { active: supplied }) };
        const row = await f.service[`${operation}${entity}`](principal, ...(operation === 'create' ? [input] : ['a', input]));
        assert.equal(row.active, want);
        assert.equal(f.writes.length, 1); assert.equal(f.audits.length, 1);
        if (supplied === undefined && operation === 'update') assert.equal(Object.hasOwn(f.writes[0], 'active'), false);
      });
    }
    for (const invalid of ['false', null, 0, 1]) {
      test(`${operation}${entity}: rejects active=${JSON.stringify(invalid)} before writes/audit`, async () => {
        const f = fixture();
        const input = { code: 'AA', slug: 'aa', labels, family: 'CLINIC', active: invalid };
        await assert.rejects(f.service[`${operation}${entity}`](principal, ...(operation === 'create' ? [input] : ['a', input])), f.BadRequestException);
        assert.equal(f.writes.length, 0); assert.equal(f.audits.length, 0);
      });
    }
  }
}
for (const [name, rows, parentId, rejects] of [
  ['self', [{ id: 'a', parentId: null }], 'a', true],
  ['two-node descendant', [{ id: 'a', parentId: null }, { id: 'b', parentId: 'a' }], 'b', true],
  ['three-node descendant', [{ id: 'a', parentId: null }, { id: 'b', parentId: 'a' }, { id: 'c', parentId: 'b' }], 'c', true],
  ['corrupt ancestry', [{ id: 'a', parentId: null }, { id: 'b', parentId: 'c' }, { id: 'c', parentId: 'b' }], 'b', true],
  ['missing parent', [{ id: 'a', parentId: null }], 'missing', true],
  ['unrelated', [{ id: 'a', parentId: null }, { id: 'b', parentId: null }, { id: 'c', parentId: 'b' }], 'c', false],
  ['clear root', [{ id: 'a', parentId: 'b' }, { id: 'b', parentId: null }], null, false],
  ['unchanged parent', [{ id: 'a', parentId: 'b' }, { id: 'b', parentId: null }], 'b', false],
  ['omitted parent', [{ id: 'a', parentId: 'b' }, { id: 'b', parentId: null }], undefined, false],
]) {
  test(`specialty reparent: ${name}`, async () => {
    const f = fixture(rows);
    const input = parentId === undefined ? {} : { parentId };
    if (rejects) {
      await assert.rejects(f.service.updateSpecialty(principal, 'a', input), f.BadRequestException);
      assert.equal(f.writes.length, 0); assert.equal(f.audits.length, 0);
    } else {
      const row = await f.service.updateSpecialty(principal, 'a', input);
      assert.equal(row.parentId, parentId === undefined ? 'b' : parentId);
      assert.equal(f.writes.length, 1); assert.equal(f.audits.length, 1);
    }
  });
}
