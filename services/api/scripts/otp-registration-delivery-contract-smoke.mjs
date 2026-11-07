import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Execute the source method body without NestJS/Prisma or a live OTP provider.
// This tests the exact policy method checked into the API, rather than a copy.
const source = readFileSync(new URL('../src/security/persistent-auth.service.ts', import.meta.url), 'utf8');
const method = source.match(
  /private registrationOtpDeliveryMode\(\): "display" \| "sms" \{([\s\S]*?)\n  \}\n\n  private registrationOtpPepper/,
);
assert.ok(method, 'Registration OTP policy method must remain identifiable');

class InternalServerErrorException extends Error {}

function resolve(nodeEnv, deliveryMode) {
  const env = {};
  if (nodeEnv !== undefined) env.NODE_ENV = nodeEnv;
  if (deliveryMode !== undefined) env.REGISTRATION_OTP_DELIVERY_MODE = deliveryMode;
  const actualMethod = new Function(
    'process',
    'InternalServerErrorException',
    `return function registrationOtpDeliveryMode() {${method[1]}\n};`,
  )({ env }, InternalServerErrorException);
  return actualMethod();
}

test('only explicit development and test environments may return a display OTP', () => {
  for (const runtime of ['development', 'test']) {
    assert.equal(resolve(runtime), 'display');
    assert.equal(resolve(runtime, ' DISPLAY '), 'display');
  }
});

test('production and unknown environments default to provider SMS, never display', () => {
  for (const runtime of ['production', 'Production', ' PRODUCTION ', 'staging', undefined, '']) {
    assert.equal(resolve(runtime), 'sms', `unexpected mode for runtime ${String(runtime)}`);
  }
});

test('explicit display is rejected in production, unexpected, or missing environments', () => {
  for (const runtime of ['production', 'Production', ' PRODUCTION ', 'staging', undefined, '']) {
    assert.throws(
      () => resolve(runtime, 'display'),
      InternalServerErrorException,
      `display must fail closed for runtime ${String(runtime)}`,
    );
  }
});

test('SMS mode remains available in all environments', () => {
  for (const runtime of ['development', 'test', 'production', undefined]) {
    assert.equal(resolve(runtime, 'sms'), 'sms');
  }
});

test('invalid OTP delivery settings are not silently accepted', () => {
  assert.throws(() => resolve('test', 'email'), /must be 'display' or 'sms'/);
});

test('OTP is only returned in the registration start response for display mode', () => {
  assert.match(source, /deliveryMode === "display" \? \{ testOtp: otp \} : \{\}/);
  assert.match(source, /if \(deliveryMode === "sms"\)\s*\{\s*await this\.sendRegistrationOtpSms/);
});
