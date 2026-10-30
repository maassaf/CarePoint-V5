import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDisposableProfessionalAcceptanceDatabase } from './professional-decision-disposable-db.guard.mjs';

const optIn = { PROFACC_SYNTHETIC_DB_DISPOSABLE: 'profacc_synthetic' };

test('accepts only an explicit opt-in and the exact disposable PostgreSQL database', () => {
  assert.doesNotThrow(() => assertDisposableProfessionalAcceptanceDatabase({
    ...optIn,
    DATABASE_URL: 'postgresql://synthetic:pass@127.0.0.1:5432/profacc_synthetic?schema=public',
  }));
});

test('permits only the isolated Forgejo service or local loopback hosts', () => {
  assert.doesNotThrow(() => assertDisposableProfessionalAcceptanceDatabase({
    ...optIn,
    DATABASE_URL: 'postgresql://profacc:synthetic@postgres:5432/profacc_synthetic?schema=public',
  }));
  for (const databaseUrl of [
    'postgresql://synthetic:pass@production.internal:5432/profacc_synthetic',
    'postgresql://synthetic:pass@192.0.2.44:5432/profacc_synthetic',
    'postgresql://synthetic:pass@postgres.production.internal:5432/profacc_synthetic',
    'postgresql://synthetic:pass@postgres:6432/profacc_synthetic',
  ]) {
    assert.throws(() => assertDisposableProfessionalAcceptanceDatabase({
      ...optIn, DATABASE_URL: databaseUrl,
    }), /disposable/i, databaseUrl);
  }
});

test('refuses an active database even when the synthetic name appears in the query string', () => {
  assert.throws(() => assertDisposableProfessionalAcceptanceDatabase({
    ...optIn,
    DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/production?marker=/profacc_synthetic',
  }), /disposable/i);
});

test('refuses substring matches, alternate schemes, malformed URLs and missing explicit opt-in', () => {
  for (const databaseUrl of [
    'postgresql://user:pass@127.0.0.1:5432/profacc_synthetic_extra',
    'postgresql://user:pass@127.0.0.1:5432/prod_profacc_synthetic',
    'sqlite:///profacc_synthetic',
    'not-a-valid-url/profacc_synthetic',
    '',
  ]) {
    assert.throws(() => assertDisposableProfessionalAcceptanceDatabase({
      ...optIn, DATABASE_URL: databaseUrl,
    }), /disposable/i, databaseUrl);
  }
  assert.throws(() => assertDisposableProfessionalAcceptanceDatabase({
    DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/profacc_synthetic',
  }), /disposable/i);
});
