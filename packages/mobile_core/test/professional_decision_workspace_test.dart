import 'dart:async';
import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_auth.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/professional_decision.dart';
import 'package:carepoint_mobile_core/carepoint_token_store.dart';
import 'package:carepoint_mobile_core/provider_workspace.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

class _DecisionHarness {
  _DecisionHarness(
      {this.role = 'OTHER_PROVIDER',
      this.status = 'PENDING',
      this.appointmentStatus = 'CONFIRMED'});
  final String role;
  String status;
  final String appointmentStatus;
  final posted = <http.Request>[];
  Future<http.Response> Function(http.Request)? reply;

  late final api = CarePointApi(
    baseUrl: 'https://carepoint.test/api/v1',
    tokenStore: MemoryCarePointTokenStore(),
    client: MockClient((request) async {
      if (request.method == 'GET' &&
          request.url.path.endsWith('/provider/appointments')) {
        return http.Response(
            jsonEncode([
              {
                'id': 'appointment-1',
                'modality': 'HOME_VISIT',
                'status': appointmentStatus,
                'professionalDecisionStatus': status,
                'startsAt': '2031-01-06T10:00:00.000Z',
                'service': {'name': 'Home nursing'},
                'patient': {'firstName': 'Test', 'lastName': 'Patient'},
                'financialClearance': {
                  'cleared': status == 'ACCEPTED',
                  'reason': 'CLEARED'
                },
                'compensationStatus': status == 'DECLINED' ? 'PENDING' : null,
              }
            ]),
            200);
      }
      if (request.method == 'POST' &&
          request.url.path
              .endsWith('/provider/appointments/appointment-1/decision')) {
        posted.add(request);
        if (reply != null) return reply!(request);
        status = (jsonDecode(request.body) as Map<String, dynamic>)['decision']
            as String;
        return http.Response(
            jsonEncode({'professionalDecisionStatus': status}), 200);
      }
      if (request.url.path.contains('work-queue'))
        return http.Response('{}', 200);
      return http.Response('[]', 200);
    }),
  )..accessToken = 'professional-test';
  late final controller = CarePointSessionUiController();

  Future<void> pump(WidgetTester tester, CarePointLocale locale) async {
    await tester.pumpWidget(MaterialApp(
        home: Directionality(
      textDirection: locale.textDirection,
      child: ProviderWorkspace(
        session: CarePointSession(account: {'role': role}, api: api),
        locale: locale,
        title: 'Agenda',
        accent: Colors.teal,
        onSignOut: () {},
        sessionUiController: controller,
      ),
    )));
    await tester.pumpAndSettle();
  }

  Future<void> dispose(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox.shrink());
    controller.dispose();
  }
}

void main() {
  testWidgets('pending provider appointment offers accept and decline actions',
      (tester) async {
    final client = MockClient((request) async {
      if (request.url.path.endsWith('/provider/appointments')) {
        return http.Response(
            jsonEncode([
              {
                'id': 'appointment-1',
                'modality': 'HOME_VISIT',
                'status': 'CONFIRMED',
                'professionalDecisionStatus': 'PENDING',
                'startsAt': '2031-01-06T10:00:00.000Z',
                'service': {'name': 'Home nursing'},
                'patient': {'firstName': 'Test', 'lastName': 'Patient'},
              }
            ]),
            200);
      }
      if (request.url.path.endsWith('/provider/services') ||
          request.url.path.endsWith('/provider/availability/rules')) {
        return http.Response('[]', 200);
      }
      return http.Response('[]', 200);
    });
    final api = CarePointApi(
      baseUrl: 'https://carepoint.test/api/v1',
      client: client,
      tokenStore: MemoryCarePointTokenStore(),
    )..accessToken = 'provider-test';
    final controller = CarePointSessionUiController();
    await tester.pumpWidget(MaterialApp(
        home: ProviderWorkspace(
      session: CarePointSession(account: {'role': 'OTHER_PROVIDER'}, api: api),
      locale: CarePointLocale.en,
      title: 'Provider agenda',
      accent: Colors.teal,
      onSignOut: () {},
      sessionUiController: controller,
    )));
    await tester.pumpAndSettle();

    expect(find.text('Test Patient'), findsOneWidget);
    expect(find.byKey(const ValueKey('professional-accept-appointment-1')),
        findsOneWidget);
    expect(find.byKey(const ValueKey('professional-decline-appointment-1')),
        findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    controller.dispose();
  });

  testWidgets(
      'accept uses authenticated API contract and transitions to read-only',
      (tester) async {
    final h = _DecisionHarness(role: 'DOCTOR');
    await h.pump(tester, CarePointLocale.en);
    await tester
        .tap(find.byKey(const ValueKey('professional-accept-appointment-1')));
    await tester.pumpAndSettle();

    expect(h.posted, hasLength(1));
    final request = h.posted.single;
    expect(request.url.path,
        '/api/v1/provider/appointments/appointment-1/decision');
    expect(request.headers['authorization'], 'Bearer professional-test');
    final payload = jsonDecode(request.body) as Map<String, dynamic>;
    expect(payload['decision'], 'ACCEPTED');
    expect(payload.containsKey('reason'), isFalse);
    expect(
        (payload['idempotencyKey'] as String).length, inInclusiveRange(8, 128));
    expect(find.text(professionalDecisionText(CarePointLocale.en, 'accepted')),
        findsOneWidget);
    expect(find.byKey(const ValueKey('professional-accept-appointment-1')),
        findsNothing);
    expect(find.byKey(const ValueKey('professional-decline-appointment-1')),
        findsNothing);
    await h.dispose(tester);
  });

  testWidgets(
      'decline cancel and empty reason make no API call; trimmed reason submits once',
      (tester) async {
    final h = _DecisionHarness();
    await h.pump(tester, CarePointLocale.es);
    await tester
        .tap(find.byKey(const ValueKey('professional-decline-appointment-1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('professional-cancel-decline')));
    await tester.pumpAndSettle();
    expect(h.posted, isEmpty);

    await tester
        .tap(find.byKey(const ValueKey('professional-decline-appointment-1')));
    await tester.pumpAndSettle();
    await tester
        .tap(find.byKey(const ValueKey('professional-confirm-decline')));
    await tester.pumpAndSettle();
    expect(h.posted, isEmpty);
    expect(
        find.text(
            professionalDecisionText(CarePointLocale.es, 'reasonRequired')),
        findsOneWidget);

    await tester.enterText(
        find.byKey(const ValueKey('professional-decision-reason')),
        '  Horario no disponible  ');
    await tester
        .tap(find.byKey(const ValueKey('professional-confirm-decline')));
    await tester.pumpAndSettle();
    expect(h.posted, hasLength(1));
    expect(jsonDecode(h.posted.single.body),
        containsPair('reason', 'Horario no disponible'));
    expect(
        jsonDecode(h.posted.single.body), containsPair('decision', 'DECLINED'));
    expect(find.text(professionalDecisionText(CarePointLocale.es, 'declined')),
        findsOneWidget);
    expect(find.byKey(const ValueKey('professional-decline-appointment-1')),
        findsNothing);
    await h.dispose(tester);
  });

  testWidgets(
      'in-flight decision disables both actions and prevents duplicate POST',
      (tester) async {
    final h = _DecisionHarness();
    final pending = Completer<http.Response>();
    h.reply = (_) => pending.future;
    await h.pump(tester, CarePointLocale.en);
    await tester
        .tap(find.byKey(const ValueKey('professional-accept-appointment-1')));
    await tester.pump();
    expect(h.posted, hasLength(1));
    final button = tester.widget<OutlinedButton>(
        find.byKey(const ValueKey('professional-accept-appointment-1')));
    expect(button.onPressed, isNull);
    expect(
        tester
            .widget<OutlinedButton>(find
                .byKey(const ValueKey('professional-decline-appointment-1')))
            .onPressed,
        isNull);

    h.status = 'ACCEPTED';
    pending.complete(http.Response(
        jsonEncode({'professionalDecisionStatus': 'ACCEPTED'}), 200));
    await tester.pumpAndSettle();
    expect(h.posted, hasLength(1));
    await h.dispose(tester);
  });

  for (final code in [401, 403, 409]) {
    testWidgets(
        'HTTP $code shows a localized recovery hint and unlocks the controls',
        (tester) async {
      final h = _DecisionHarness();
      h.reply = (_) async => http.Response(
          jsonEncode({'message': 'INTERNAL_DECISION_DENIED'}), code);
      await h.pump(tester, CarePointLocale.fr);
      await tester
          .tap(find.byKey(const ValueKey('professional-accept-appointment-1')));
      await tester.pumpAndSettle();
      expect(h.posted, hasLength(1));
      expect(
          find.text(professionalDecisionText(CarePointLocale.fr, 'error$code')),
          findsOneWidget);
      expect(
          tester
              .widget<OutlinedButton>(find
                  .byKey(const ValueKey('professional-accept-appointment-1')))
              .onPressed,
          isNotNull);
      expect(find.textContaining('INTERNAL_DECISION_DENIED'), findsNothing);
      await h.dispose(tester);
    });
  }

  testWidgets(
      'retry after transient failure reuses byte-identical idempotency request',
      (tester) async {
    final h = _DecisionHarness();
    var count = 0;
    h.reply = (_) async {
      count++;
      if (count == 1)
        return http.Response(jsonEncode({'message': 'Temporary outage'}), 503);
      h.status = 'ACCEPTED';
      return http.Response(
          jsonEncode({'professionalDecisionStatus': 'ACCEPTED'}), 200);
    };
    await h.pump(tester, CarePointLocale.en);
    await tester
        .tap(find.byKey(const ValueKey('professional-accept-appointment-1')));
    await tester.pumpAndSettle();
    await tester
        .tap(find.byKey(const ValueKey('professional-accept-appointment-1')));
    await tester.pumpAndSettle();
    expect(h.posted, hasLength(2));
    expect(h.posted.first.body, h.posted.last.body);
    await h.dispose(tester);
  });

  testWidgets(
      'cancelled appointment with stale pending decision never exposes actions',
      (tester) async {
    final h = _DecisionHarness(appointmentStatus: 'CANCELLED');
    await h.pump(tester, CarePointLocale.en);
    expect(find.text(professionalDecisionText(CarePointLocale.en, 'pending')),
        findsOneWidget);
    expect(find.byKey(const ValueKey('professional-accept-appointment-1')),
        findsNothing);
    expect(find.byKey(const ValueKey('professional-decline-appointment-1')),
        findsNothing);
    expect(h.posted, isEmpty);
    await h.dispose(tester);
  });

  testWidgets(
      'terminal states display in all four languages, narrow Arabic direction stays RTL',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    for (final locale in CarePointLocale.values) {
      final h = _DecisionHarness(status: 'DECLINED');
      await h.pump(tester, locale);
      final label = professionalDecisionText(locale, 'declined');
      expect(find.text(label), findsOneWidget);
      expect(Directionality.of(tester.element(find.text(label))),
          locale.textDirection);
      expect(find.byKey(const ValueKey('professional-accept-appointment-1')),
          findsNothing);
      expect(find.byKey(const ValueKey('professional-decline-appointment-1')),
          findsNothing);
      expect(find.text(professionalDecisionText(locale, 'compensationPending')),
          findsOneWidget);
      expect(tester.takeException(), isNull);
      await h.dispose(tester);
    }
  });
}
