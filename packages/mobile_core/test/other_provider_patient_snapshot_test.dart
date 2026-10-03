import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/other_provider_patient_snapshot.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  CarePointSession sessionFor(MockClient client) {
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1', client: client)
      ..accessToken = 'provider-access'
      ..refreshToken = 'provider-refresh';
    return CarePointSession(account: const {'id': 'provider-1', 'role': 'OTHER_PROVIDER'}, api: api);
  }

  testWidgets('snapshot loads capability workspace first with appointment context', (tester) async {
    var detailCalls = 0;
    final client = MockClient((request) async {
      if (request.url.path.endsWith('/provider/capability-workspace/patient-1')) {
        expect(request.url.queryParameters['contextType'], 'APPOINTMENT');
        expect(request.url.queryParameters['contextId'], 'appointment-1');
        return http.Response(jsonEncode({
          'patient': {'id': 'patient-1', 'firstName': 'CI', 'lastName': 'Patient'},
          'viewer': {'categorySlug': 'nursing', 'family': 'NURSING'},
          'context': {'type': 'APPOINTMENT', 'id': 'appointment-1', 'status': 'CONFIRMED'},
          'capabilityMatrix': {
            'clinicalSummarySections': ['HEALTH_PROFILE'],
            'observationCodes': [],
            'questionnaireCodes': [],
            'workflowCapabilities': ['MED_ADMIN']
          },
          'sections': {
            'HEALTH_PROFILE': {'state': 'AVAILABLE', 'items': [], 'accessBasis': 'TREATMENT_RELATIONSHIP'},
            'ALLERGIES': {'state': 'RESTRICTED', 'reason': 'CAPABILITY_NOT_GRANTED'},
            'CONDITIONS': {'state': 'RESTRICTED', 'reason': 'CAPABILITY_NOT_GRANTED'},
            'MEDICATIONS': {'state': 'RESTRICTED', 'reason': 'CAPABILITY_NOT_GRANTED'}
          },
          'observations': [],
          'security': {
            'providerCategoryCapabilityEnforced': true,
            'patientContextVerified': true,
            'granularConsentEnforced': true,
            'restrictedSectionCount': 3,
            'automatedClinicalInference': false
          }
        }), 200, headers: {'content-type': 'application/json'});
      }
      detailCalls++;
      return http.Response('{}', 500, headers: {'content-type': 'application/json'});
    });

    await tester.pumpWidget(MaterialApp(home: OtherProviderPatientSnapshotPage(
      session: sessionFor(client),
      locale: CarePointLocale.en,
      accent: Colors.green,
      patientId: 'patient-1',
      appointmentId: 'appointment-1',
      patientName: 'CI Patient',
    )));
    await tester.pumpAndSettle();

    expect(find.text('Capability-bounded snapshot'), findsOneWidget);
    expect(find.textContaining('Not available for this provider category'), findsWidgets);
    expect(detailCalls, 0);
  });

  testWidgets('questionnaire detail reports consent restriction explicitly', (tester) async {
    final client = MockClient((request) async {
      if (request.url.path.endsWith('/provider/capability-workspace/patient-1')) {
        return http.Response(jsonEncode({
          'patient': {'id': 'patient-1'},
          'viewer': {'categorySlug': 'psychology', 'family': 'BEHAVIORAL_HEALTH'},
          'context': {'type': 'APPOINTMENT', 'id': 'appointment-1', 'status': 'CONFIRMED'},
          'capabilityMatrix': {
            'clinicalSummarySections': [],
            'observationCodes': [],
            'questionnaireCodes': ['PHQ9'],
            'workflowCapabilities': []
          },
          'sections': {
            'HEALTH_PROFILE': {'state': 'RESTRICTED', 'reason': 'CAPABILITY_NOT_GRANTED'},
            'ALLERGIES': {'state': 'RESTRICTED', 'reason': 'CAPABILITY_NOT_GRANTED'},
            'CONDITIONS': {'state': 'RESTRICTED', 'reason': 'CAPABILITY_NOT_GRANTED'},
            'MEDICATIONS': {'state': 'RESTRICTED', 'reason': 'CAPABILITY_NOT_GRANTED'}
          },
          'observations': [],
          'security': {
            'providerCategoryCapabilityEnforced': true,
            'patientContextVerified': true,
            'granularConsentEnforced': true,
            'restrictedSectionCount': 4,
            'automatedClinicalInference': false
          }
        }), 200, headers: {'content-type': 'application/json'});
      }
      if (request.url.path.endsWith('/questionnaire-summary')) {
        return http.Response(jsonEncode({
          'state': 'RESTRICTED',
          'reason': 'CONSENT_REQUIRED',
          'items': [],
          'security': {'rawAnswersIncluded': false}
        }), 200, headers: {'content-type': 'application/json'});
      }
      return http.Response('{}', 404, headers: {'content-type': 'application/json'});
    });

    await tester.pumpWidget(MaterialApp(home: OtherProviderPatientSnapshotPage(
      session: sessionFor(client),
      locale: CarePointLocale.en,
      accent: Colors.green,
      patientId: 'patient-1',
      appointmentId: 'appointment-1',
      patientName: 'Patient',
    )));
    await tester.pumpAndSettle();

    final detailButton = find.text('Load questionnaire details');
    await tester.scrollUntilVisible(detailButton, 260);
    await tester.ensureVisible(detailButton);
    await tester.pumpAndSettle();
    await tester.tap(detailButton);
    await tester.pumpAndSettle();
    expect(find.text('Patient consent is required for this section.'), findsOneWidget);
  });
}
