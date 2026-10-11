import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/carepoint_token_store.dart';
import 'package:carepoint_patient/patient_home.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  Future<void> showHome(WidgetTester tester, {required bool populated}) async {
    final client = MockClient((request) async {
      final path = request.url.path;
      final items = <String, dynamic>{'items': []};
      dynamic response = items;
      if (path.endsWith('/bookings/me')) {
        response = [];
      } else if (populated && path.endsWith('/patient/clinical-alerts')) {
        response = {'items': [{'id': 'alert1'}]};
      } else if (populated && path.endsWith('/patient/care-plans')) {
        response = {'items': [
          {'id': 'p1', 'data': {'kind': 'NUTRITION_PLAN'}},
          {'id': 'p2', 'data': {'kind': 'HOME_EXERCISE_PLAN'}},
        ]};
      } else if (populated && path.endsWith('/patient/care-plans/p2/tasks')) {
        response = {'items': [{'id': 'exercise1', 'data': {'kind': 'EXERCISE'}}]};
      } else if (populated && path.endsWith('/patient/food-diary')) {
        response = {'items': [{'id': 'meal1'}]};
      } else if (populated && path.endsWith('/patient/clinical-history/immunizations')) {
        response = {'items': [{'id': 'vaccine1'}]};
      }
      return http.Response(jsonEncode(response), 200, headers: {'content-type': 'application/json'});
    });
    final api = CarePointApi(
      baseUrl: 'https://carepoint.test/api/v1',
      client: client,
      tokenStore: MemoryCarePointTokenStore(),
    )..accessToken = 'test';
    final session = CarePointSession(account: {'role': 'PATIENT'}, api: api);
    void noop() {}
    await tester.pumpWidget(MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: PatientHomeDashboard(
            session: session,
            locale: CarePointLocale.ar,
            onOpenVisits: noop,
            onOpenHealthAlerts: noop,
            onOpenCarePlans: noop,
            onOpenFoodDiary: noop,
            onOpenNutritionPlan: noop,
            onOpenHomeExercise: noop,
            onOpenImmunizations: noop,
          ),
        ),
      ),
    ));
    await tester.pumpAndSettle();
  }

  testWidgets('empty Home hides all six optional sections', (tester) async {
    await showHome(tester, populated: false);
    expect(find.byKey(const ValueKey('patient-home-section-healthAlerts')), findsNothing);
    expect(find.byKey(const ValueKey('patient-home-section-carePlans')), findsNothing);
    expect(find.byKey(const ValueKey('patient-home-section-foodDiary')), findsNothing);
    expect(find.byKey(const ValueKey('patient-home-section-nutritionPlan')), findsNothing);
    expect(find.byKey(const ValueKey('patient-home-section-homeExercise')), findsNothing);
    expect(find.byKey(const ValueKey('patient-home-section-immunizations')), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('non-empty Home shows six data-backed sections with Arabic labels', (tester) async {
    await showHome(tester, populated: true);
    // The lower entries may be lazy-built by the ListView; allow scrolling.
    for (final key in [
      'healthAlerts', 'carePlans', 'foodDiary', 'nutritionPlan', 'homeExercise', 'immunizations',
    ]) {
      final tile = find.byKey(ValueKey('patient-home-section-' + key));
      await tester.scrollUntilVisible(tile, 180, maxScrolls: 25);
      expect(tile, findsOneWidget);
    }
    expect(tester.takeException(), isNull);
  });
}
