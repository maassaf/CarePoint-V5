import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_auth.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/carepoint_token_store.dart';
import 'package:carepoint_mobile_core/provider_workspace.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets('doctor starts in Agenda with Home accessible in persistent menu',
      (tester) async {
    final visited = <String>[];
    final client = MockClient((request) async {
      visited.add(request.url.path);
      if (request.url.path.endsWith('/provider/finance/dashboard')) {
        return http.Response(jsonEncode({
          'completedVisits': 2,
          'upcomingVisits': {'next7Days': 1, 'next30Days': 1},
          'financialsByCurrency': {},
          'availableBalanceMinorByCurrency': {},
          'pendingPayoutMinorByCurrency': {},
        }), 200, headers: {'content-type': 'application/json'});
      }
      return http.Response(jsonEncode({'items': [], 'queue': []}), 200,
          headers: {'content-type': 'application/json'});
    });
    final api = CarePointApi(
      baseUrl: 'https://carepoint.test/api/v1',
      client: client,
      tokenStore: MemoryCarePointTokenStore(),
    )..accessToken = 'fake-token';
    final session = CarePointSession(account: {'role': 'DOCTOR'}, api: api);
    final nav = CarePointSessionUiController()..bind(() {});

    await tester.pumpWidget(MaterialApp(
      builder: (context, child) => CarePointSessionChrome(
        controller: nav,
        locale: CarePointLocale.en,
        onLocaleChanged: (_) {},
        child: child ?? const SizedBox.shrink(),
      ),
      home: ProviderWorkspace(
        session: session,
        locale: CarePointLocale.en,
        title: 'Doctor',
        accent: Colors.teal,
        onSignOut: () {},
        sessionUiController: nav,
      ),
    ));
    await tester.pumpAndSettle();

    // Agenda is the first destination, not an intercepting mandatory dashboard.
    expect(find.text('Agenda'), findsWidgets);
    expect(find.text('Services'), findsWidgets);
    expect(find.text('Availability'), findsWidgets);
    expect(find.text('Home dashboard'), findsOneWidget);
    expect(find.byKey(const ValueKey('professional-open-workspace')), findsNothing);
    expect(visited.any((x) => x.endsWith('/provider/finance/dashboard')), isFalse);

    await tester.tap(find.text('Home dashboard'));
    await tester.pumpAndSettle();
    expect(visited.any((x) => x.endsWith('/provider/finance/dashboard')), isTrue);
    expect(find.text('Completed visits'), findsWidgets);
    expect(find.byKey(const ValueKey('professional-open-workspace')), findsNothing);

    await tester.tap(find.text('Agenda'));
    await tester.pumpAndSettle();
    expect(find.text('Home dashboard'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    nav.dispose();
  });
}
