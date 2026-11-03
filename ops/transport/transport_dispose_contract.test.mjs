import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const workspaceSource = readFileSync(
  fileURLToPath(new URL('../../packages/mobile_core/lib/transport_workspace.dart', import.meta.url)),
  'utf8',
);

function methodBetween(start, end) {
  const beginning = workspaceSource.indexOf(start);
  const ending = workspaceSource.indexOf(end, beginning + start.length);
  assert.ok(beginning >= 0 && ending > beginning, 'Expected transport method boundaries');
  return workspaceSource.slice(beginning, ending);
}

function expectMountedGuardAfter(body, lastAwait, nextEffect) {
  const awaitedAt = body.indexOf(lastAwait);
  const effectAt = body.indexOf(nextEffect, awaitedAt + lastAwait.length);
  const guardAt = body.indexOf('if (!mounted) return;', awaitedAt + lastAwait.length);
  assert.ok(awaitedAt >= 0 && effectAt > awaitedAt, 'Expected async continuation and effect');
  assert.ok(
    guardAt > awaitedAt && guardAt < effectAt,
    'A disposed transport workspace must return before the async continuation changes telemetry state',
  );
}

test('delayed tracking timeline cannot revive telemetry after widget disposal', () => {
  const body = methodBetween('Future<void> _tracking(String requestId)', 'Future<void> _startTracking(String requestId)');
  expectMountedGuardAfter(
    body,
    'await api.providerMedicalTransportTimeline(requestId)',
    'activeTrackingRequestId = requestId;',
  );
});

test('start-tracking continuations and timer creation require a mounted workspace', () => {
  const body = methodBetween('Future<void> _startTracking(String requestId)', 'Future<void> _sendHeartbeat(String requestId,');
  expectMountedGuardAfter(
    body,
    'await api.startProviderMedicalTransportTracking(',
    'activeTrackingRequestId = requestId;',
  );
  expectMountedGuardAfter(body, 'await _sendHeartbeat(', '_ensureTelemetryTimer(requestId);');

  const timer = methodBetween('void _ensureTelemetryTimer(String requestId)', 'Future<void> _sendHeartbeat(String requestId,');
  const guardAt = timer.indexOf('if (!mounted) return;');
  const timerAt = timer.indexOf('Timer.periodic(');
  assert.ok(guardAt >= 0 && guardAt < timerAt, 'Timer creation must reject disposed workspaces');
});

test('a pending GPS acquisition cannot POST a heartbeat after widget disposal', () => {
  const body = methodBetween('Future<void> _sendHeartbeat(String requestId,', 'Future<void> _stopTracking(String requestId)');
  expectMountedGuardAfter(
    body,
    'await provider.currentTelemetryPosition()',
    'await api.sendProviderMedicalTransportHeartbeat(',
  );
});
