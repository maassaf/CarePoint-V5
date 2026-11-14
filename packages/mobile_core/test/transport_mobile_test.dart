import 'dart:async';
import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/transport_workspace.dart';
import 'package:carepoint_mobile_core/transport_job_operations.dart';
import 'package:carepoint_mobile_core/transport_location.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  test('phase 5 transport location wire values preserve saved and healthcare sources', () {
    final saved = const TransportLocation(
      address: 'Saved home',
      source: TransportLocationSource.savedLocation,
    );
    final healthcare = const TransportLocation(
      address: 'Clinic entrance',
      source: TransportLocationSource.healthcareCenter,
    );

    expect(saved.toJson()['source'], 'SAVED_LOCATION');
    expect(healthcare.toJson()['source'], 'HEALTHCARE_CENTER');
    expect(
      TransportLocation.fromJson(saved.toJson()).source,
      TransportLocationSource.savedLocation,
    );
    expect(
      TransportLocation.fromJson(healthcare.toJson()).source,
      TransportLocationSource.healthcareCenter,
    );
  });

  test('phase 5 route preview supports address-only pickup and destination', () async {
    late Map<String, dynamic> body;
    final client = MockClient((request) async {
      expect(request.headers['authorization'], 'Bearer phase5-route');
      expect(request.method, 'POST');
      expect(request.url.path, '/api/v1/transport/location/route-preview');
      body = jsonDecode(request.body) as Map<String, dynamic>;
      return http.Response(
        jsonEncode({
          'available': true,
          'mode': 'GROUND',
          'distanceMeters': 4200,
          'durationSeconds': 720,
          'etaMinutes': 12,
        }),
        200,
        headers: {'content-type': 'application/json'},
      );
    });
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'phase5-route'
      ..refreshToken = 'phase5-route-refresh';

    final response = await api.previewTransportRoute(
      mode: 'GROUND',
      pickup: const {'address': 'Patient home'},
      destination: const {'address': 'CarePoint clinic'},
      languageCode: 'en',
    );

    expect(response['etaMinutes'], 12);
    expect((body['pickup'] as Map)['address'], 'Patient home');
    expect((body['destination'] as Map)['address'], 'CarePoint clinic');
    expect((body['pickup'] as Map).containsKey('latitude'), false);
    expect((body['pickup'] as Map).containsKey('longitude'), false);
    expect((body['destination'] as Map).containsKey('latitude'), false);
    expect((body['destination'] as Map).containsKey('longitude'), false);
  });

  test('phase 6 provider ETA recalculation sends only the idempotency key', () async {
    late Map<String, dynamic> body;
    final client = MockClient((request) async {
      expect(request.headers['authorization'], 'Bearer phase6-route');
      expect(request.method, 'POST');
      expect(
        request.url.path,
        '/api/v1/provider/medical-transport/tr-phase6/recalculate-eta',
      );
      body = jsonDecode(request.body) as Map<String, dynamic>;
      expect(body.length, 1);
      expect(body['idempotencyKey'], 'provider-eta-tr-phase6-test-0001');
      return http.Response(
        jsonEncode({
          'requestId': 'tr-phase6',
          'persisted': true,
          'replayed': false,
          'etaMinutes': 14,
          'preview': {
            'available': true,
            'mode': 'GROUND',
            'etaMinutes': 14,
          },
        }),
        200,
        headers: {'content-type': 'application/json'},
      );
    });
    final api = CarePointApi(
      baseUrl: 'https://carepoint.test/api/v1',
      client: client,
    )
      ..accessToken = 'phase6-route'
      ..refreshToken = 'phase6-route-refresh';

    final response = await api.recalculateProviderMedicalTransportEta(
      'tr-phase6',
      idempotencyKey: 'provider-eta-tr-phase6-test-0001',
    );

    expect(response['persisted'], true);
    expect(response['etaMinutes'], 14);
  });

  test('patient emergency and transport requests never send authoritative patient identity', () async {
    final requests = <http.Request>[];
    final client = MockClient((request) async {
      requests.add(request);
      expect(request.headers['authorization'], 'Bearer transport-access');
      final body = request.body.isEmpty ? <String, dynamic>{} : jsonDecode(request.body) as Map<String, dynamic>;
      expect(body.containsKey('patientId'), false);
      expect(body.containsKey('providerId'), false);
      if (request.url.path.endsWith('/emergency/ambulance')) {
        expect(body['clientRequestId'], 'mobile-emergency-test-0001');
        expect(body['latitude'], 33.89);
        expect(body['longitude'], 35.50);
        return http.Response(jsonEncode({'emergencyFlow': true, 'request': {'id': 'em1', 'status': 'REQUESTED'}}), 201, headers: {'content-type': 'application/json'});
      }
      if (request.url.path.endsWith('/medical-transport')) {
        expect(body['mode'], 'GROUND');
        expect(body['assistance'], 'WHEELCHAIR');
        expect(body['companionCount'], 2);
        expect(body['equipment'], ['OXYGEN', 'MONITORING']);
        return http.Response(jsonEncode({'request': {'id': 'tr1', 'status': 'REQUESTED', 'companionCount': 2, 'equipment': ['OXYGEN', 'MONITORING']}}), 201, headers: {'content-type': 'application/json'});
      }
      return http.Response('{}', 404, headers: {'content-type': 'application/json'});
    });
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'transport-access'
      ..refreshToken = 'transport-refresh';

    final emergency = await api.requestEmergencyAmbulance(clientRequestId: 'mobile-emergency-test-0001', latitude: 33.89, longitude: 35.50);
    expect(emergency['emergencyFlow'], true);
    final transport = await api.createMedicalTransport(
      clientRequestId: 'mobile-transport-test-0001',
      mode: 'GROUND',
      scheduledFor: DateTime.utc(2031, 1, 15, 10),
      pickupLatitude: 33.89,
      pickupLongitude: 35.50,
      destinationLatitude: 33.88,
      destinationLongitude: 35.52,
      assistance: 'WHEELCHAIR',
      companionCount: 2,
      equipment: const ['OXYGEN', 'MONITORING'],
    );
    expect((transport['request'] as Map)['id'], 'tr1');
    expect(requests.length, 2);
  });

  test('provider transport acceptance and status derive provider identity server-side', () async {
    final client = MockClient((request) async {
      expect(request.headers['authorization'], 'Bearer provider-transport-access');
      final body = request.body.isEmpty ? <String, dynamic>{} : jsonDecode(request.body) as Map<String, dynamic>;
      expect(body.containsKey('providerId'), false);
      if (request.url.path.endsWith('/provider/medical-transport/tr1/accept')) {
        expect(body, isEmpty);
        return http.Response(jsonEncode({'id': 'tr1', 'status': 'ASSIGNED', 'assignedProviderId': 'server-derived'}), 200, headers: {'content-type': 'application/json'});
      }
      if (request.url.path.endsWith('/provider/medical-transport/tr1/status')) {
        expect(body['status'], 'EN_ROUTE');
        return http.Response(jsonEncode({'id': 'tr1', 'status': 'EN_ROUTE'}), 200, headers: {'content-type': 'application/json'});
      }
      return http.Response('{}', 404, headers: {'content-type': 'application/json'});
    });
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'provider-transport-access'
      ..refreshToken = 'provider-transport-refresh';

    expect((await api.acceptMedicalTransport('tr1'))['assignedProviderId'], 'server-derived');
    expect((await api.updateProviderMedicalTransportStatus('tr1', status: 'EN_ROUTE'))['status'], 'EN_ROUTE');
  });

  testWidgets('Other Provider transport workspace renders eligible scheduled transport queue and logistics', (tester) async {
    final client = MockClient((request) async {
      expect(request.headers['authorization'], 'Bearer workspace-transport-access');
      final path = request.url.path;
      if (path.endsWith('/provider/emergency/ambulance')) {
        return http.Response(jsonEncode({'message': 'Forbidden'}), 403, headers: {'content-type': 'application/json'});
      }
      if (path.endsWith('/provider/medical-transport/available')) {
        return http.Response(jsonEncode([
          {
            'id': 'tr1',
            'mode': 'GROUND',
            'status': 'REQUESTED',
            'scheduledFor': '2031-01-15T10:00:00Z',
            'pickupArea': 'AREA-61-107',
            'destinationArea': 'AREA-61-107',
            'assistance': 'STRETCHER',
            'companionCount': 2,
            'equipment': ['OXYGEN', 'MONITORING']
          }
        ]), 200, headers: {'content-type': 'application/json'});
      }
      if (path.endsWith('/provider/medical-transport')) {
        return http.Response('[]', 200, headers: {'content-type': 'application/json'});
      }
      return http.Response('{}', 404, headers: {'content-type': 'application/json'});
    });
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'workspace-transport-access'
      ..refreshToken = 'workspace-transport-refresh';
    final session = CarePointSession(account: const {'id': 'provider1', 'role': 'OTHER_PROVIDER'}, api: api);

    await tester.pumpWidget(MaterialApp(home: ProviderTransportWorkspace(session: session, locale: CarePointLocale.en, accent: Colors.green)));
    await tester.pumpAndSettle();
    expect(find.text('Transport operations'), findsOneWidget);
    expect(find.text('Available requests'), findsOneWidget);
    expect(find.text('CI Patient'), findsNothing);
    expect(find.text('GROUND'), findsOneWidget);
    expect(find.text('Pickup: AREA-61-107'), findsOneWidget);
    expect(find.text('Destination: AREA-61-107'), findsOneWidget);
    expect(find.text('Assistance: Stretcher'), findsOneWidget);
    expect(find.text('Companions: 2'), findsOneWidget);
    expect(find.text('Requested equipment: Oxygen, Monitoring'), findsOneWidget);
    expect(find.text('Accept job'), findsOneWidget);
  });

  test('phase 8 telemetry client keeps vehicle position and ETA separate', () async {
    final seen = <String>[];
    final client = MockClient((request) async {
      expect(request.headers['authorization'], 'Bearer phase8-telemetry');
      seen.add(request.url.path);
      if (request.url.path.endsWith('/tracking/start')) {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body, {'shareWithPatient': true});
        expect(body.containsKey('providerId'), false);
        return http.Response(
          jsonEncode({'sharingStatus': 'ACTIVE', 'shareWithPatient': true}),
          200,
          headers: {'content-type': 'application/json'},
        );
      }
      if (request.url.path.endsWith('/tracking/heartbeat')) {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['clientEventId'], 'phase8-heartbeat-0001');
        expect(body['latitude'], 33.89);
        expect(body['longitude'], 35.50);
        expect(body['accuracyMeters'], 8.5);
        expect(body.containsKey('etaMinutes'), false);
        expect(body.containsKey('patientId'), false);
        return http.Response(
          jsonEncode({
            'replayed': false,
            'telemetry': {
              'latitude': 33.89,
              'longitude': 35.50,
              'capturedAt': '2031-01-15T10:00:00Z'
            },
            'tracking': {
              'routeEtaMinutes': 12,
              'trackingPositionIsRouteEta': false
            }
          }),
          200,
          headers: {'content-type': 'application/json'},
        );
      }
      if (request.url.path.endsWith('/tracking/stop')) {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['reason'], 'PRIVACY_STOP');
        return http.Response(
          jsonEncode({'sharingStatus': 'STOPPED', 'shareWithPatient': false}),
          200,
          headers: {'content-type': 'application/json'},
        );
      }
      return http.Response('{}', 404, headers: {'content-type': 'application/json'});
    });
    final api = CarePointApi(
      baseUrl: 'https://carepoint.test/api/v1',
      client: client,
    )
      ..accessToken = 'phase8-telemetry'
      ..refreshToken = 'phase8-telemetry-refresh';

    expect(
      (await api.startProviderMedicalTransportTracking(
        'tr-phase8',
        shareWithPatient: true,
      ))['sharingStatus'],
      'ACTIVE',
    );

    final heartbeat = await api.sendProviderMedicalTransportHeartbeat(
      'tr-phase8',
      clientEventId: 'phase8-heartbeat-0001',
      latitude: 33.89,
      longitude: 35.50,
      accuracyMeters: 8.5,
      capturedAt: DateTime.utc(2031, 1, 15, 10),
    );
    expect((heartbeat['tracking'] as Map)['trackingPositionIsRouteEta'], false);

    expect(
      (await api.stopProviderMedicalTransportTracking(
        'tr-phase8',
        reason: 'PRIVACY_STOP',
      ))['sharingStatus'],
      'STOPPED',
    );
    expect(seen.length, 3);
  });

  test('phase 8 patient tracking is read-only and request scoped', () async {
    final client = MockClient((request) async {
      expect(request.method, 'GET');
      expect(request.url.path, '/api/v1/medical-transport/tr-phase8/tracking');
      return http.Response(
        jsonEncode({
          'requestId': 'tr-phase8',
          'visible': true,
          'freshness': 'FRESH',
          'routeEtaMinutes': 12,
          'trackingPositionIsRouteEta': false,
          'location': {'latitude': 33.89, 'longitude': 35.50}
        }),
        200,
        headers: {'content-type': 'application/json'},
      );
    });
    final api = CarePointApi(
      baseUrl: 'https://carepoint.test/api/v1',
      client: client,
    )
      ..accessToken = 'phase8-patient'
      ..refreshToken = 'phase8-patient-refresh';

    final value = await api.medicalTransportTracking('tr-phase8');
    expect(value['visible'], true);
    expect(value['trackingPositionIsRouteEta'], false);
    expect((value['location'] as Map)['latitude'], 33.89);
  });


  test('phase 9 transport timeline remains distinct from lifecycle authority', () async {
    final seen = <String>[];
    final client = MockClient((request) async {
      seen.add(request.url.path);
      expect(request.headers['authorization'], 'Bearer phase9-timeline');
      if (request.url.path == '/api/v1/medical-transport/tr-phase9/timeline') {
        return http.Response(
          jsonEncode({
            'requestId': 'tr-phase9',
            'lifecycleStatus': 'EN_ROUTE',
            'automaticLifecycleMutation': false,
            'items': [
              {
                'kind': 'LIFECYCLE',
                'authority': 'AUTHORITATIVE_LIFECYCLE',
                'code': 'EN_ROUTE',
                'occurredAt': '2031-01-15T10:00:00Z'
              },
              {
                'kind': 'MILESTONE',
                'authority': 'AUTOMATED_DETECTION',
                'code': 'NEAR_PICKUP',
                'distanceMeters': 320,
                'occurredAt': '2031-01-15T10:01:00Z'
              }
            ]
          }),
          200,
          headers: {'content-type': 'application/json'},
        );
      }
      if (request.url.path == '/api/v1/provider/medical-transport/tr-phase9/timeline') {
        return http.Response(
          jsonEncode({
            'requestId': 'tr-phase9',
            'automaticLifecycleMutation': false,
            'items': []
          }),
          200,
          headers: {'content-type': 'application/json'},
        );
      }
      return http.Response('{}', 404, headers: {'content-type': 'application/json'});
    });
    final api = CarePointApi(
      baseUrl: 'https://carepoint.test/api/v1',
      client: client,
    )
      ..accessToken = 'phase9-timeline'
      ..refreshToken = 'phase9-timeline-refresh';

    final patient = await api.medicalTransportTimeline('tr-phase9');
    expect(patient['automaticLifecycleMutation'], false);
    expect(((patient['items'] as List)[1] as Map)['authority'], 'AUTOMATED_DETECTION');

    final provider = await api.providerMedicalTransportTimeline('tr-phase9');
    expect(provider['automaticLifecycleMutation'], false);
    expect(seen, [
      '/api/v1/medical-transport/tr-phase9/timeline',
      '/api/v1/provider/medical-transport/tr-phase9/timeline',
    ]);
  });

  test('phase 9 realtime stream is request scoped and carries structural events only', () async {
    final client = MockClient((request) async {
      expect(request.method, 'GET');
      expect(request.url.path, '/api/v1/realtime/stream');
      expect(request.url.queryParameters['topic'], 'TRANSPORT_TRACKING');
      expect(request.url.queryParameters['transportRequestId'], 'tr-phase9');
      expect(request.url.queryParameters['after'], isNotEmpty);
      expect(request.headers['authorization'], 'Bearer phase9-realtime');
      expect(request.headers['accept'], 'text/event-stream');
      return http.Response(
        'id: telemetry-event-1\n'
        'event: TELEMETRY_UPDATED\n'
        'data: {"topic":"TRANSPORT_TRACKING","eventType":"TELEMETRY_UPDATED","entityType":"TRANSPORT_TELEMETRY","entityId":"telemetry-event-1","occurredAt":"2031-01-15T10:02:00Z"}\n\n',
        200,
        headers: {'content-type': 'text/event-stream'},
      );
    });
    final api = CarePointApi(
      baseUrl: 'https://carepoint.test/api/v1',
      client: client,
    )
      ..accessToken = 'phase9-realtime'
      ..refreshToken = 'phase9-realtime-refresh';

    final event = await api
        .transportRealtimeEvents(
          'tr-phase9',
          topic: 'TRANSPORT_TRACKING',
          after: DateTime.utc(2031, 1, 15, 10),
        )
        .first;
    expect(event['eventType'], 'TELEMETRY_UPDATED');
    expect(event.containsKey('latitude'), false);
    expect(event.containsKey('longitude'), false);
  });

  test('v4 advanced lifecycle client keeps identity server-side', () async {
    final client = MockClient((request) async {
      expect(request.method, 'GET');
      expect(request.url.path, '/api/v1/provider/transport/jobs/tr-v4/advanced-lifecycle');
      expect(request.body, isEmpty);
      return http.Response(
        jsonEncode({
          'requestId': 'tr-v4',
          'lifecycleStatus': 'ASSIGNED',
          'requiredEquipment': ['OXYGEN'],
          'equipmentCheckRequired': true,
          'equipmentChecks': [],
          'routeRevisions': [],
          'privacyBoundary': {
            'patientIdentityReturned': false,
            'pickupCoordinatesReturned': false,
            'destinationCoordinatesReturned': false,
            'addressesReturned': false,
            'callbackPhoneReturned': false
          }
        }),
        200,
        headers: {'content-type': 'application/json'},
      );
    });
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'v4-transport'
      ..refreshToken = 'v4-transport-refresh';

    final value = await api.providerTransportAdvancedLifecycle('tr-v4');
    expect(value['lifecycleStatus'], 'ASSIGNED');
    expect((value['privacyBoundary'] as Map)['patientIdentityReturned'], false);
  });

  test('v4 equipment check sends only readiness evidence', () async {
    late Map<String, dynamic> body;
    final client = MockClient((request) async {
      expect(request.method, 'POST');
      expect(request.url.path, '/api/v1/provider/transport/jobs/tr-v4/equipment-checks');
      body = jsonDecode(request.body) as Map<String, dynamic>;
      expect(body.containsKey('providerId'), false);
      expect(body.containsKey('patientId'), false);
      return http.Response(
        jsonEncode({'requestId': 'tr-v4', 'equipmentChecks': []}),
        200,
        headers: {'content-type': 'application/json'},
      );
    });
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'v4-transport'
      ..refreshToken = 'v4-transport-refresh';

    await api.recordProviderTransportEquipmentCheck(
      'tr-v4',
      confirmedEquipment: const ['OXYGEN'],
      idempotencyKey: 'equipment-tr-v4-0001',
    );
    expect(body, {
      'confirmedEquipment': ['OXYGEN'],
      'idempotencyKey': 'equipment-tr-v4-0001',
    });
  });

  test('v4 route revision sends governed reason source and ETA', () async {
    late Map<String, dynamic> body;
    final client = MockClient((request) async {
      expect(request.method, 'POST');
      expect(request.url.path, '/api/v1/provider/transport/jobs/tr-v4/route-revisions');
      body = jsonDecode(request.body) as Map<String, dynamic>;
      return http.Response(
        jsonEncode({'requestId': 'tr-v4', 'routeRevisions': []}),
        200,
        headers: {'content-type': 'application/json'},
      );
    });
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'v4-transport'
      ..refreshToken = 'v4-transport-refresh';

    await api.recordProviderTransportRouteRevision(
      'tr-v4',
      etaMinutes: 18,
      reasonCode: 'TRAFFIC',
      idempotencyKey: 'route-tr-v4-0001',
    );
    expect(body, {
      'etaMinutes': 18,
      'reasonCode': 'TRAFFIC',
      'source': 'PROVIDER_MANUAL',
      'idempotencyKey': 'route-tr-v4-0001',
    });
  });

  testWidgets('v4 job operations exposes only the exact next scheduled lifecycle action', (tester) async {
    final client = MockClient((request) async {
      expect(request.url.path, '/api/v1/provider/transport/jobs/tr-ops/advanced-lifecycle');
      return http.Response(
        jsonEncode({
          'requestId': 'tr-ops',
          'lifecycleStatus': 'ARRIVED',
          'etaMinutes': 11,
          'requiredEquipment': ['OXYGEN'],
          'equipmentCheckRequired': true,
          'equipmentChecks': [
            {
              'revision': 1,
              'status': 'PASS',
              'requiredEquipment': ['OXYGEN'],
              'confirmedEquipment': ['OXYGEN'],
              'missingEquipment': []
            }
          ],
          'routeRevisions': [],
          'privacyBoundary': {
            'patientIdentityReturned': false,
            'pickupCoordinatesReturned': false,
            'destinationCoordinatesReturned': false,
            'addressesReturned': false,
            'callbackPhoneReturned': false
          }
        }),
        200,
        headers: {'content-type': 'application/json'},
      );
    });
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'transport-ops'
      ..refreshToken = 'transport-ops-refresh';
    final session = CarePointSession(account: const {'id': 'provider', 'role': 'OTHER_PROVIDER'}, api: api);
    String? advanced;

    await tester.pumpWidget(MaterialApp(home: TransportJobOperationsPage(
      session: session,
      locale: CarePointLocale.en,
      accent: Colors.green,
      request: const {'id': 'tr-ops', 'status': 'ARRIVED', 'mode': 'GROUND'},
      onOpenResources: () async {},
      onOpenTracking: () async {},
      onRecalculateEta: () async {},
      onChangeDestination: () async {},
      onIncidents: () async {},
      onHandoff: (_) async {},
      onAdvance: (next) async => advanced = next,
    )));
    await tester.pumpAndSettle();

    expect(find.text('Equipment readiness: PASS'), findsOneWidget);
    expect(find.textContaining('TRANSPORTING'), findsWidgets);
    expect(find.textContaining('COMPLETED'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('transport-job-primary-action')),
      260,
    );
    await tester.tap(find.byKey(const ValueKey('transport-job-primary-action')));
    await tester.pump();
    expect(advanced, 'TRANSPORTING');
  });

  testWidgets('provider does not enable patient tracking when GPS permission is unavailable', (tester) async {
    var startCalls = 0;
    final timelineRequested = Completer<void>();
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
            'id': 'tr-no-gps',
            'mode': 'GROUND',
            'status': 'EN_ROUTE',
            'pickupAddress': 'Pickup',
            'destinationAddress': 'Destination',
            'patient': {'firstName': 'CI', 'lastName': 'Patient'},
          }
        ]), 200);
      }
      if (path == '/api/v1/provider/transport/jobs/tr-no-gps/advanced-lifecycle') {
        return http.Response(jsonEncode({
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
      if (path == '/api/v1/provider/medical-transport/tr-no-gps/tracking') {
        return http.Response('{"sharingStatus":"STOPPED","shareWithPatient":false}', 200);
      }
      if (path == '/api/v1/provider/medical-transport/tr-no-gps/timeline') {
        if (!timelineRequested.isCompleted) timelineRequested.complete();
        return http.Response('{"items":[]}', 200);
      }
      if (path.endsWith('/tracking/start')) {
        startCalls += 1;
        return http.Response('{"sharingStatus":"ACTIVE","shareWithPatient":true}', 200);
      }
      return http.Response('{}', 404);
    });
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'no-gps'
      ..refreshToken = 'no-gps-refresh';
    final session = CarePointSession(account: const {'id': 'provider', 'role': 'OTHER_PROVIDER'}, api: api);

    await tester.pumpWidget(MaterialApp(home: ProviderTransportWorkspace(
      session: session,
      locale: CarePointLocale.en,
      accent: Colors.green,
      telemetryPositionProvider: const _UnavailableTelemetryPositionProvider(),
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
    await tester.pumpAndSettle();
    // Wait for the mocked tracking/timeline request before asserting that
    // the location-sharing dialog exists. Two UI frames are not an I/O barrier.
    await tester.runAsync(() async {
      await timelineRequested.future.timeout(const Duration(seconds: 6));
    });
    await tester.pumpAndSettle();
    expect(find.text('Start location sharing'), findsOneWidget);
    await tester.tap(find.text('Start location sharing'));
    await tester.pumpAndSettle();

    expect(startCalls, 0);
    expect(find.text('Location permission or service is unavailable.'), findsOneWidget);
  });
}

class _UnavailableTelemetryPositionProvider implements TransportTelemetryPositionProvider {
  const _UnavailableTelemetryPositionProvider();

  @override
  Future<TransportTelemetryPosition> currentTelemetryPosition() async {
    throw const TransportLocationUnavailableException('PERMISSION_DENIED');
  }
}
