import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  CarePointApi apiFor(MockClient client) =>
      CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
        ..accessToken = 'summary-access'
        ..refreshToken = 'summary-refresh';

  test('patient health summary uses server-side effective patient context', () async {
    final client = MockClient((request) async {
      expect(request.method, 'GET');
      expect(request.url.path, '/api/v1/patient/health-summary');
      expect(request.url.queryParameters, isEmpty);
      expect(request.body, isEmpty);
      expect(request.headers['authorization'], 'Bearer summary-access');
      return http.Response(
        jsonEncode({
          'patientId': 'patient-effective',
          'contextMode': 'DEPENDENT',
          'automatedDiagnosis': false,
          'sections': const {},
        }),
        200,
        headers: {'content-type': 'application/json'},
      );
    });

    final value = await apiFor(client).patientHealthSummary();
    expect(value['contextMode'], 'DEPENDENT');
    expect(value['automatedDiagnosis'], false);
  });

  test('doctor patient snapshot uses the verified aggregate route', () async {
    final client = MockClient((request) async {
      expect(request.method, 'GET');
      expect(
        request.url.path,
        '/api/v1/doctor/patients/patient%201/snapshot',
      );
      expect(request.url.queryParameters, isEmpty);
      return http.Response(
        jsonEncode({
          'patient': {'id': 'patient 1'},
          'security': {'automatedClinicalInference': false},
        }),
        200,
        headers: {'content-type': 'application/json'},
      );
    });

    final value = await apiFor(client).doctorPatientSnapshot('patient 1');
    expect((value['patient'] as Map)['id'], 'patient 1');
  });

  test('other provider capability workspace forwards appointment context', () async {
    final client = MockClient((request) async {
      expect(request.method, 'GET');
      expect(
        request.url.path,
        '/api/v1/provider/capability-workspace/patient-1',
      );
      expect(request.url.queryParameters['contextType'], 'APPOINTMENT');
      expect(request.url.queryParameters['contextId'], 'appointment-1');
      expect(request.url.queryParameters.length, 2);
      return http.Response(
        jsonEncode({
          'patient': {'id': 'patient-1'},
          'context': {
            'type': 'APPOINTMENT',
            'id': 'appointment-1',
          },
          'security': {'automatedClinicalInference': false},
        }),
        200,
        headers: {'content-type': 'application/json'},
      );
    });

    final value = await apiFor(client).otherProviderCapabilityWorkspace(
      'patient-1',
      contextType: 'APPOINTMENT',
      contextId: 'appointment-1',
    );
    expect((value['context'] as Map)['id'], 'appointment-1');
  });
}
