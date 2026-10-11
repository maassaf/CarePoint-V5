import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/carepoint_token_store.dart';
import 'package:carepoint_mobile_core/patient_medication_reminders.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets('manual patient medication creates patient-owned source before reminder',
      (tester) async {
    final created = <String>[];
    final client = MockClient((request) async {
      final path = request.url.path;
      dynamic value = {'items': []};
      if (request.method == 'POST' && path.endsWith('/patient/clinical-profile/entries')) {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['kind'], 'MEDICATION');
        expect(body['status'], 'ACTIVE');
        expect((body['data'] as Map)['name'], 'Test medication');
        expect((body['data'] as Map)['medicationStatus'], 'ACTIVE');
        created.add('statement');
        value = {'id': 'profile-statement-1'};
      } else if (request.method == 'POST' && path.endsWith('/patient/medication-reminders')) {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['sourceKind'], 'CLINICAL_PROFILE_ENTRY');
        expect(body['sourceId'], 'profile-statement-1');
        expect(body['localTimes'], ['08:00', '20:00']);
        created.add('reminder');
        value = {'id': 'med-reminder-1'};
      }
      return http.Response(jsonEncode(value), 200, headers: {'content-type': 'application/json'});
    });
    final api = CarePointApi(baseUrl: 'https://carepoint.test/api/v1',
        client: client, tokenStore: MemoryCarePointTokenStore())..accessToken = 'access';
    final session = CarePointSession(account: {'role':'PATIENT'}, api:api);
    await tester.pumpWidget(MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: PatientMedicationRemindersPage(session:session, locale:CarePointLocale.ar),
      ),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('patient-medication-reminder-manual-add')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('manual-medication-name')), 'Test medication');
    await tester.ensureVisible(find.byKey(const ValueKey('manual-medication-confirm')));
    await tester.tap(find.byKey(const ValueKey('manual-medication-confirm')));
    await tester.pumpAndSettle();
    expect(created, ['statement', 'reminder']);
    expect(tester.takeException(), isNull);
  });
}
