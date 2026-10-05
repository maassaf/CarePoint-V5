import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/patient_health_overview.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  CarePointSession sessionFor(MockClient client) {
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'patient-access'
      ..refreshToken = 'patient-refresh';
    return CarePointSession(account: const {'id': 'patient-user', 'role': 'PATIENT'}, api: api);
  }

  testWidgets('health overview prioritizes action required and keeps empty distinct', (tester) async {
    final client = MockClient((request) async {
      expect(request.method, 'GET');
      expect(request.url.path, '/api/v1/patient/health-summary');
      expect(request.url.queryParameters, isEmpty);
      expect(request.body, isEmpty);
      return http.Response(jsonEncode({
        'patientId': 'dependent-1',
        'contextMode': 'DEPENDENT',
        'automatedDiagnosis': false,
        'sections': {
          'alerts': {'state': 'ACTION_REQUIRED', 'items': [{'id': 'alert-1', 'severity': 'HIGH'}]},
          'questionnaire': {'state': 'ACTION_REQUIRED', 'item': {'code': 'PHQ9', 'due': true}},
          'medications': {'state': 'READY', 'items': [], 'openRefillCount': 2},
          'observations': {'state': 'EMPTY', 'items': []},
          'glucose': {'state': 'EMPTY', 'item': null},
          'carePlan': {'state': 'EMPTY', 'item': null},
          'devices': {'state': 'EMPTY', 'items': []}
        }
      }), 200, headers: {'content-type': 'application/json'});
    });

    await tester.pumpWidget(MaterialApp(home: PatientHealthOverviewPage(
      session: sessionFor(client),
      locale: CarePointLocale.en,
      onOpenTimeline: () {},
      onOpenObservations: () {},
      onOpenMedications: () {},
      onOpenRefills: () {},
      onOpenQuestionnaires: () {},
      onOpenCarePlans: () {},
      onOpenAlerts: () {},
      onOpenDevices: () {},
    )));
    await tester.pumpAndSettle();

    expect(find.text('Dependent patient context'), findsOneWidget);
    expect(find.textContaining('2 open refill requests'), findsOneWidget);
    expect(find.text('No measurements recorded.'), findsOneWidget);
    expect(find.text('No automated diagnosis'), findsOneWidget);
    final alertY = tester.getTopLeft(find.text('Clinical alerts')).dy;
    final medicationY = tester.getTopLeft(find.text('Medications')).dy;
    expect(alertY, lessThan(medicationY));
  });

  testWidgets('health overview distinguishes restricted from empty and disables restricted navigation', (tester) async {
    var observations = 0;
    final client = MockClient((request) async => http.Response(jsonEncode({
      'patientId': 'dependent-1',
      'contextMode': 'DEPENDENT',
      'automatedDiagnosis': false,
      'sections': {
        'alerts': {'state': 'EMPTY', 'items': []},
        'questionnaire': {'state': 'EMPTY', 'item': null},
        'medications': {'state': 'EMPTY', 'items': [], 'openRefillCount': 0},
        'observations': {'state': 'RESTRICTED', 'items': []},
        'glucose': {'state': 'EMPTY', 'item': null},
        'carePlan': {'state': 'EMPTY', 'item': null},
        'devices': {'state': 'EMPTY', 'items': []}
      }
    }), 200, headers: {'content-type': 'application/json'}));

    await tester.pumpWidget(MaterialApp(home: PatientHealthOverviewPage(
      session: sessionFor(client),
      locale: CarePointLocale.en,
      onOpenTimeline: () {},
      onOpenObservations: () => observations++,
      onOpenMedications: () {},
      onOpenRefills: () {},
      onOpenQuestionnaires: () {},
      onOpenCarePlans: () {},
      onOpenAlerts: () {},
      onOpenDevices: () {},
    )));
    await tester.pumpAndSettle();

    expect(find.text('Restricted in this patient context.'), findsOneWidget);
    expect(find.text('No blood glucose measurement recorded.'), findsOneWidget);

    final restrictedTile = tester.widget<ListTile>(find.byKey(const ValueKey('patient-health-overview-observations')));
    expect(restrictedTile.onTap, isNull);
    expect(restrictedTile.trailing, isA<Icon>());
    await tester.tap(find.byKey(const ValueKey('patient-health-overview-observations')));
    expect(observations, 0);
  });

  testWidgets('health overview detail cards call existing navigation callbacks', (tester) async {
    var timeline = 0;
    var alerts = 0;
    final client = MockClient((request) async => http.Response(jsonEncode({
      'patientId': 'patient-1',
      'contextMode': 'SELF',
      'automatedDiagnosis': false,
      'sections': {
        'alerts': {'state': 'ACTION_REQUIRED', 'items': [{'id': 'a'}]},
        'questionnaire': {'state': 'EMPTY', 'item': null},
        'medications': {'state': 'EMPTY', 'items': [], 'openRefillCount': 0},
        'observations': {'state': 'EMPTY', 'items': []},
        'glucose': {'state': 'EMPTY', 'item': null},
        'carePlan': {'state': 'EMPTY', 'item': null},
        'devices': {'state': 'EMPTY', 'items': []}
      }
    }), 200, headers: {'content-type': 'application/json'}));

    await tester.pumpWidget(MaterialApp(home: PatientHealthOverviewPage(
      session: sessionFor(client),
      locale: CarePointLocale.en,
      onOpenTimeline: () => timeline++,
      onOpenObservations: () {},
      onOpenMedications: () {},
      onOpenRefills: () {},
      onOpenQuestionnaires: () {},
      onOpenCarePlans: () {},
      onOpenAlerts: () => alerts++,
      onOpenDevices: () {},
    )));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Clinical alerts'));
    expect(alerts, 1);
    await tester.scrollUntilVisible(find.text('Clinical timeline'), 200);
    await tester.tap(find.text('Clinical timeline'));
    expect(timeline, 1);
  });
}
