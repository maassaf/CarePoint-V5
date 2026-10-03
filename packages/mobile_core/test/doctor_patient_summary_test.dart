import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/doctor_patient_summary.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  CarePointSession sessionFor(MockClient client) {
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'doctor-access'
      ..refreshToken = 'doctor-refresh';
    return CarePointSession(account: const {'id': 'doctor-user', 'role': 'DOCTOR'}, api: api);
  }

  testWidgets('doctor summary renders available and restricted sections safely', (tester) async {
    final client = MockClient((request) async {
      expect(request.url.path, '/api/v1/doctor/patients/patient-1/snapshot');
      return http.Response(jsonEncode({
        'patient': {'id': 'patient-1', 'firstName': 'CI', 'lastName': 'Patient'},
        'previousConsult': {'appointmentId': 'a-old', 'startsAt': '2031-01-01T10:00:00Z'},
        'healthProfile': {'state': 'AVAILABLE', 'value': {'version': 3}},
        'clinicalProfile': {'state': 'RESTRICTED'},
        'clinicalSummary': {'state': 'RESTRICTED'},
        'questionnaires': {'state': 'AVAILABLE', 'value': {'items': []}},
        'observations': [
          {'code': 'BLOOD_PRESSURE', 'labels': {'en': 'Blood pressure'}, 'section': {'state': 'RESTRICTED'}}
        ],
        'sinceLastConsult': {'state': 'AVAILABLE', 'changes': []},
        'security': {
          'treatmentRelationshipVerified': true,
          'granularConsentPreserved': true,
          'restrictedSectionCount': 2,
          'automatedClinicalInference': false
        }
      }), 200, headers: {'content-type': 'application/json'});
    });

    await tester.pumpWidget(MaterialApp(home: DoctorPatientSummaryPage(
      session: sessionFor(client),
      locale: CarePointLocale.en,
      patientId: 'patient-1',
      patientName: 'CI Patient',
    )));
    await tester.pumpAndSettle();

    expect(find.text('Patient summary'), findsOneWidget);
    expect(find.text('No automated clinical inference'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Clinical profile'), 220);
    expect(find.text('Restricted'), findsWidgets);
    expect(find.textContaining('Previous consultation'), findsOneWidget);
  });

  testWidgets('doctor summary keeps treatment-relationship denial visible', (tester) async {
    final client = MockClient((request) async => http.Response(
      jsonEncode({'message': 'A current treatment relationship is required.'}),
      403,
      headers: {'content-type': 'application/json'},
    ));

    await tester.pumpWidget(MaterialApp(home: DoctorPatientSummaryPage(
      session: sessionFor(client),
      locale: CarePointLocale.en,
      patientId: 'patient-2',
      patientName: 'Patient',
    )));
    await tester.pumpAndSettle();

    expect(find.textContaining('current treatment relationship'), findsOneWidget);
  });
}
