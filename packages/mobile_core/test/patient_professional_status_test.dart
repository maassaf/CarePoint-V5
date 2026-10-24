import 'dart:convert';

import 'package:carepoint_mobile_core/care_visits.dart';
import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/carepoint_token_store.dart';
import 'package:carepoint_mobile_core/care_journeys_widgets.dart';
import 'package:carepoint_mobile_core/telehealth_room.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

class _PatientAppointmentHarness {
  _PatientAppointmentHarness({
    this.decision = 'PENDING',
    this.financiallyCleared = true,
    this.canStart = false,
    this.compensation,
    this.gateReason = 'PROFESSIONAL_NOT_ACCEPTED',
    this.modality = 'TELEMEDICINE',
  });

  final String decision, gateReason, modality;
  final bool financiallyCleared, canStart;
  final String? compensation;
  int reads = 0;
  int errorCount = 0;

  late final api = CarePointApi(
    baseUrl: 'https://carepoint.test/api/v1',
    tokenStore: MemoryCarePointTokenStore(),
    client: MockClient((request) async {
      if (request.url.path.endsWith('/bookings/me')) {
        reads++;
        if (errorCount-- > 0) {
          return http.Response(jsonEncode({'message': 'Transient error'}), 503);
        }
        return http.Response(
            jsonEncode([
              {
                'id': 'visit-1',
                'status': 'CONFIRMED',
                'modality': modality,
                'startsAt': '2031-01-06T10:00:00.000Z',
                'professionalDecisionStatus': decision,
                'financialClearance': {
                  'cleared': financiallyCleared,
                  'reason': financiallyCleared ? 'CLEARED' : 'PAYMENT_REQUIRED'
                },
                'canStartCare': canStart,
                'careStartReason': gateReason,
                'compensationStatus': compensation,
                'service': {'name': 'Care visit'},
                'provider': {'displayName': 'Dr. Test'},
              }
            ]),
            200);
      }
      return http.Response('{}', 404);
    }),
  )..accessToken = 'patient-test';

  Future<void> pump(WidgetTester tester, CarePointLocale locale) async {
    await tester.pumpWidget(MaterialApp(
        home: Directionality(
      textDirection: locale.textDirection,
      child: Scaffold(
          body: CareVisitsPage(
              session: CarePointSession(account: {'role': 'PATIENT'}, api: api),
              locale: locale)),
    )));
    await tester.pumpAndSettle();
  }
}

void main() {
  testWidgets(
      'financially cleared appointment pending professional decision cannot start care',
      (tester) async {
    final h = _PatientAppointmentHarness();
    await h.pump(tester, CarePointLocale.en);
    expect(h.reads, 1);
    expect(find.byKey(const ValueKey('patient-professional-visit-1')),
        findsOneWidget);
    expect(
        find.byKey(const ValueKey('patient-finance-visit-1')), findsOneWidget);
    expect(find.text('Awaiting professional acceptance'), findsOneWidget);
    expect(find.text('Financially cleared'), findsOneWidget);
    expect(find.byType(TelehealthActionButton), findsNothing);
    expect(find.byKey(const ValueKey('patient-start-disabled-visit-1')),
        findsOneWidget);
    expect(
        find.byKey(const ValueKey('patient-preflight-visit-1')), findsNothing);
  });

  testWidgets(
      'server-cleared and professional-accepted telemedicine exposes start button',
      (tester) async {
    final h = _PatientAppointmentHarness(
        decision: 'ACCEPTED', gateReason: 'READY', canStart: true);
    await h.pump(tester, CarePointLocale.es);
    expect(find.text('Aceptada por el profesional'), findsOneWidget);
    expect(find.text('Autorización financiera confirmada'), findsOneWidget);
    expect(find.byType(TelehealthActionButton), findsOneWidget);
    expect(find.byKey(const ValueKey('patient-start-disabled-visit-1')),
        findsNothing);
  });

  testWidgets(
      'declined visit exposes pending refund separately from financial clearance',
      (tester) async {
    final h = _PatientAppointmentHarness(
        decision: 'DECLINED',
        compensation: 'PENDING',
        gateReason: 'PROFESSIONAL_DECLINED');
    await h.pump(tester, CarePointLocale.fr);
    expect(find.text('Refusé par le professionnel'), findsOneWidget);
    expect(find.text('Compensation financière en attente'), findsOneWidget);
    expect(find.byType(TelehealthActionButton), findsNothing);
  });

  testWidgets(
      'full-insurance zero-copay clearance does not show payment CTA or infer start',
      (tester) async {
    final h = _PatientAppointmentHarness(
        decision: 'ACCEPTED', canStart: false, gateReason: 'CONSENT_REQUIRED');
    await h.pump(tester, CarePointLocale.en);
    expect(find.text('Financially cleared'), findsOneWidget);
    expect(find.byType(TelehealthActionButton), findsNothing);
    expect(find.textContaining('Pay now'), findsNothing);
    expect(find.text('Consent is required before care can start.'),
        findsOneWidget);
    expect(find.byKey(const ValueKey('patient-preflight-visit-1')),
        findsOneWidget);
  });

  testWidgets('accepted home care shows separate statuses without video entry',
      (tester) async {
    final h = _PatientAppointmentHarness(
      modality: 'HOME_VISIT',
      decision: 'ACCEPTED',
      canStart: true,
      gateReason: 'READY',
    );
    await h.pump(tester, CarePointLocale.en);
    expect(find.text('Accepted by professional'), findsOneWidget);
    expect(find.text('Financially cleared'), findsOneWidget);
    expect(find.byType(TelehealthActionButton), findsNothing);
    expect(
        find.byKey(const ValueKey('patient-preflight-visit-1')), findsNothing);
    expect(find.byKey(const ValueKey('patient-start-disabled-visit-1')),
        findsNothing);
  });

  testWidgets(
      'offline appointments display retry without enabling clinical start',
      (tester) async {
    final h = _PatientAppointmentHarness();
    h.errorCount = 1;
    await h.pump(tester, CarePointLocale.en);
    expect(find.byType(TelehealthActionButton), findsNothing);
    expect(find.byType(JourneyFailure), findsOneWidget);
    expect(h.reads, 1);
    await tester.tap(find.descendant(
      of: find.byType(JourneyFailure),
      matching: find.byType(TextButton),
    ));
    await tester.pumpAndSettle();
    expect(h.reads, 2);
    expect(find.byType(JourneyFailure), findsNothing);
    expect(find.byKey(const ValueKey('patient-professional-visit-1')),
        findsOneWidget);
  });

  testWidgets(
      'Arabic RTL narrow appointment keeps finance and professional chips separate',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final h = _PatientAppointmentHarness(
        decision: 'PENDING', financiallyCleared: false);
    await h.pump(tester, CarePointLocale.ar);
    final label = find.text('بانتظار قبول مقدم الرعاية');
    expect(label, findsOneWidget);
    expect(Directionality.of(tester.element(label)), TextDirection.rtl);
    expect(
        find.byKey(const ValueKey('patient-finance-visit-1')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
