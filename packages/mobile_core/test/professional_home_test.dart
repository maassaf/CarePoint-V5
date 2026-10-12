import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_auth.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/carepoint_token_store.dart';
import 'package:carepoint_mobile_core/professional_home.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  test('credential restriction is actionable in four languages, other errors stay specific', () {
    const credentialError = CarePointApiException(
      'Current verified provider credentials are required for this operation.',
      statusCode: 403,
    );
    for (final locale in CarePointLocale.values) {
      final message = professionalHomeErrorText(locale, credentialError);
      expect(message, isNotEmpty);
      expect(message, isNot(credentialError.message));
      expect(message, professionalHomeText(locale, 'credentialRequired'));
    }
    const unrelatedForbidden = CarePointApiException('Authorization denied.', statusCode: 403);
    const unauthenticated = CarePointApiException('Please sign in.', statusCode: 401);
    expect(professionalHomeErrorText(CarePointLocale.en, unrelatedForbidden), 'Authorization denied.');
    expect(professionalHomeErrorText(CarePointLocale.en, unauthenticated), 'Please sign in.');
  });

  testWidgets('expired credential blocks dashboard data with Spanish remediation', (tester) async {
    final client = MockClient((request) async {
      expect(request.url.path, endsWith('/provider/finance/dashboard'));
      return http.Response(jsonEncode({
        'message': 'Current verified provider credentials are required for this operation.',
        'statusCode': 403,
      }), 403, headers: {'content-type': 'application/json'});
    });
    final api = CarePointApi(
      baseUrl: 'https://carepoint.test/api/v1',
      client: client,
      tokenStore: MemoryCarePointTokenStore(),
    )..accessToken = 'test';
    final controller = CarePointSessionUiController();
    await tester.pumpWidget(MaterialApp(home: ProfessionalHomeLanding(
      session: CarePointSession(account: {'role': 'OTHER_PROVIDER'}, api: api),
      locale: CarePointLocale.es,
      sessionUiController: controller,
      accent: Colors.blue,
      child: const SizedBox.shrink(),
    )));
    await tester.pumpAndSettle();
    expect(find.text(professionalHomeText(CarePointLocale.es, 'credentialRequired')), findsOneWidget);
    expect(find.text('Ingresos brutos cobrados'), findsNothing);
    expect(find.byKey(const ValueKey('professional-open-workspace')), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    controller.dispose();
  });

  testWidgets('doctor/provider Home loads scoped finance and switches period in Arabic RTL', (tester) async {
    final queries = <String>[];
    final client = MockClient((request) async {
      if (request.url.path.endsWith('/provider/finance/dashboard')) {
        final period = request.url.queryParameters['period'] ?? '';
        queries.add(period);
        return http.Response(jsonEncode({
          'period': period,
          'completedVisits': 3,
          'completedByModality': {'TELEMEDICINE': 2, 'CLINIC': 1},
          'upcomingVisits': {'next7Days': 1, 'next30Days': 2},
          'financialsByCurrency': {'USD': {
            'grossSettledMinor': 10000,
            'refundedMinor': 0,
            'netEarnedMinor': 9000,
            'payoutsPaidMinor': 5000,
            'platformRetentionPercent': 10,
          }},
          'availableBalanceMinorByCurrency': {'USD': 4000},
          'pendingPayoutMinorByCurrency': {'USD': 1000},
        }), 200, headers: {'content-type': 'application/json'});
      }
      return http.Response('{}', 404);
    });
    final api = CarePointApi(
      baseUrl: 'https://carepoint.test/api/v1',
      client: client,
      tokenStore: MemoryCarePointTokenStore(),
    )..accessToken = 'test';
    final session = CarePointSession(account: {'role': 'DOCTOR'}, api: api);
    final controller = CarePointSessionUiController();
    await tester.pumpWidget(MaterialApp(home: ProfessionalHomeLanding(
      session: session,
      locale: CarePointLocale.ar,
      sessionUiController: controller,
      accent: Colors.blue,
      child: const Scaffold(body: Text('Clinical workspace')),
    )));
    await tester.pumpAndSettle();

    expect(queries, ['month']);
    expect(find.text('الرئيسية · النشاط'), findsOneWidget);
    expect(find.text('USD 100.00'), findsOneWidget);
    expect(Directionality.of(tester.element(find.text('الرئيسية · النشاط'))), TextDirection.rtl);

    await tester.tap(find.byKey(const ValueKey('professional-period-week')));
    await tester.pumpAndSettle();
    expect(queries, ['month', 'week']);

    await tester.scrollUntilVisible(find.byKey(const ValueKey('professional-open-workspace')), 200, maxScrolls: 20);
    await tester.tap(find.byKey(const ValueKey('professional-open-workspace')));
    await tester.pumpAndSettle();
    expect(find.text('Clinical workspace'), findsOneWidget);

    await tester.tap(find.byTooltip('الرئيسية · النشاط'));
    await tester.pumpAndSettle();
    expect(find.text('الرئيسية · النشاط'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    controller.dispose();
  });
}
