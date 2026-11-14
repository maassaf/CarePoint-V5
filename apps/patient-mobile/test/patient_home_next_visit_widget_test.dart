import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_patient/patient_home.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets('Home reminder displays earliest appointment across UTC offsets',
      (tester) async {
    final requestedPaths = <String>[];
    final client = MockClient((request) async {
      expect(request.method, 'GET');
      requestedPaths.add(request.url.path);
      if (request.url.path.endsWith('/bookings/me')) {
        return http.Response(
          jsonEncode([
            {
              'id': 'later',
              'status': 'CONFIRMED',
              'startsAt': '2099-04-10T08:30:00Z',
              'service': {'name': 'Later medical visit'},
              'provider': {'displayName': 'Dr Later'},
            },
            {
              'id': 'earlier',
              'status': 'CONFIRMED',
              'startsAt': '2099-04-10T10:00:00+03:00',
              'service': {'name': 'Earlier medical visit'},
              'provider': {'displayName': 'Dr Earlier'},
            },
          ]),
          200,
          headers: {'content-type': 'application/json'},
        );
      }
      return http.Response(
        jsonEncode({'items': []}),
        200,
        headers: {'content-type': 'application/json'},
      );
    });
    addTearDown(client.close);

    final api = CarePointApi(
      baseUrl: 'https://carepoint.test/api/v1',
      client: client,
    );
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: PatientHomeDashboard(
          session: CarePointSession(
            account: const {'role': 'PATIENT'},
            api: api,
          ),
          locale: CarePointLocale.en,
          onOpenVisits: () {},
        ),
      ),
    ));
    await tester.pumpAndSettle();

    expect(
        find.byKey(const ValueKey('patient-home-next-visit')), findsOneWidget);
    expect(find.text('Earlier medical visit'), findsOneWidget);
    expect(find.text('Later medical visit'), findsNothing);
    expect(requestedPaths.where((path) => path.endsWith('/bookings/me')),
        hasLength(1));
  });
}
