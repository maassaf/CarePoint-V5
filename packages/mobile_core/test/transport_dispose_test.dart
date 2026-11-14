import 'dart:async';
import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/transport_location.dart';
import 'package:carepoint_mobile_core/transport_workspace.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets('late tracking timeline cannot restart GPS after transport workspace disposal', (tester) async {
    final pendingTimeline = Completer<http.Response>();
    final timelineRequested = Completer<void>();
    final telemetry = _CountingTelemetryPositionProvider();
    var heartbeatCalls = 0;
    final client = MockClient((request) async {
      final path = request.url.path;
      if (path == '/api/v1/provider/emergency/ambulance') {
        return http.Response('{"message":"Forbidden"}', 403);
      }
      if (path == '/api/v1/provider/medical-transport/available') {
        return http.Response('[]', 200);
      }
      if (path == '/api/v1/provider/medical-transport') {
        return http.Response(jsonEncode([
          {
            'id': 'tr-late-timeline',
            'mode': 'GROUND',
            'status': 'EN_ROUTE',
            'pickupAddress': 'Pickup',
            'destinationAddress': 'Destination',
            'patient': {'firstName': 'CI', 'lastName': 'Patient'},
          }
        ]), 200);
      }
      if (path == '/api/v1/provider/transport/jobs/tr-late-timeline/advanced-lifecycle') {
        return http.Response(jsonEncode({
          'requestId': 'tr-late-timeline',
          'lifecycleStatus': 'EN_ROUTE',
          'requiredEquipment': [],
          'equipmentCheckRequired': false,
          'routeRevisions': [],
          'privacyBoundary': {
            'patientIdentityReturned': false,
            'pickupCoordinatesReturned': false,
            'destinationCoordinatesReturned': false,
            'addressesReturned': false,
            'callbackPhoneReturned': false,
          },
        }), 200);
      }
      if (path == '/api/v1/provider/medical-transport/tr-late-timeline/tracking') {
        return http.Response(jsonEncode({
          'requestId': 'tr-late-timeline',
          'sharingStatus': 'ACTIVE',
          'shareWithPatient': true,
          'freshness': 'FRESH',
        }), 200);
      }
      if (path == '/api/v1/provider/medical-transport/tr-late-timeline/timeline') {
        if (!timelineRequested.isCompleted) timelineRequested.complete();
        return pendingTimeline.future;
      }
      if (path == '/api/v1/provider/medical-transport/tr-late-timeline/tracking/heartbeat') {
        heartbeatCalls += 1;
        return http.Response('{"replayed":false}', 200);
      }
      return http.Response('{}', 404);
    });
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'late-timeline'
      ..refreshToken = 'late-timeline-refresh';
    final session = CarePointSession(
      account: const {'id': 'provider', 'role': 'OTHER_PROVIDER'},
      api: api,
    );

    await tester.pumpWidget(MaterialApp(home: ProviderTransportWorkspace(
      session: session,
      locale: CarePointLocale.en,
      accent: Colors.green,
      telemetryPositionProvider: telemetry,
    )));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Job operations'));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text('Vehicle tracking'), 260);
    // scrollUntilVisible can leave the widget below the 800x600 test viewport.
    // Move it into the actual hit-test region before invoking tracking.
    await tester.ensureVisible(find.text('Vehicle tracking'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Vehicle tracking'));
    await tester.pump();
    await tester.pump();
    // The HTTP mock resolves asynchronously; frame pumps alone do not
    // guarantee its callback has reached the timeline endpoint under load.
    // Fail with a bounded timeout if tracking never requests that timeline.
    await tester.runAsync(() async {
      await timelineRequested.future.timeout(const Duration(seconds: 6));
    });
    expect(timelineRequested.isCompleted, isTrue);

    // The transport State is disposed while its tracking GET is outstanding.
    await tester.pumpWidget(const MaterialApp(home: SizedBox.shrink()));
    pendingTimeline.complete(http.Response('{"items":[]}', 200));
    await tester.pump();
    await tester.pump(const Duration(seconds: 31));
    await tester.pump();

    expect(telemetry.reads, 0, reason: 'A disposed State must not start the 30-second GPS timer');
    expect(heartbeatCalls, 0, reason: 'No patient-visible heartbeat may be sent after disposal');
    expect(tester.takeException(), isNull);
  });
}

class _CountingTelemetryPositionProvider implements TransportTelemetryPositionProvider {
  int reads = 0;

  @override
  Future<TransportTelemetryPosition> currentTelemetryPosition() async {
    reads += 1;
    return TransportTelemetryPosition(
      latitude: 33.89,
      longitude: 35.50,
      capturedAt: DateTime.utc(2031, 1, 15, 10),
    );
  }
}
