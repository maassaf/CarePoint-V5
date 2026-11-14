import 'dart:async';
import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_auth.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/patient_health_overview.dart';
import 'package:carepoint_patient/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

// CarePoint patient APIs are Dart *extension methods* on CarePointApi.
// An override on a subclass cannot intercept an extension method: the
// real HTTP transport must be mocked to test the actual API routes.
class _ContextState {
  bool dependent = false;
  String selfPatientId = 'self-test';
  Completer<void>? holdNextContextRead;
  String? returnPatientIdOverride;
  String? returnModeOverride;

  Map<String, dynamic> get effectiveContext => {
        'mode': returnModeOverride ?? (dependent ? 'DEPENDENT' : 'SELF'),
        'patientId': returnPatientIdOverride ??
            (dependent ? 'dependent-test' : selfPatientId),
        'patientName': dependent ? 'Test Dependent' : 'Test Self',
      };

  Future<http.Response> respond(http.Request request) async {
    final path = request.url.path;
    Map<String, dynamic> body;
    if (request.method == 'GET' && path.endsWith('/patient/context')) {
      final hold = holdNextContextRead;
      if (hold != null) {
        holdNextContextRead = null;
        await hold.future;
      }
      body = effectiveContext;
    } else if (request.method == 'GET' &&
        path.endsWith('/patient/dependents')) {
      body = {
        'activeContext': effectiveContext,
        'items': [
          {
            'id': 'relation-test',
            'dependentPatientId': 'dependent-test',
            'dependent': {'displayName': 'Test Dependent'},
            'relationshipType': 'PARENT',
            'status': 'ACTIVE',
            'effective': true,
            'clinicalAccessEnabled': true,
            'scopes': ['PROFILE_READ', 'CLINICAL_READ'],
          },
        ],
      };
    } else if (request.method == 'POST' &&
        path.endsWith('/patient/context/switch')) {
      final requestBody = jsonDecode(request.body) as Map<String, dynamic>;
      dependent = requestBody['mode'] == 'DEPENDENT';
      body = {
        'mode': dependent ? 'DEPENDENT' : 'SELF',
        'patientId': dependent ? 'dependent-test' : selfPatientId,
      };
    } else {
      // Clinical fixtures may fetch independent cards: no real network or PHI.
      body = {'items': [], 'sections': {}};
    }
    return http.Response(
      jsonEncode(body),
      200,
      headers: {'content-type': 'application/json'},
    );
  }
}

class _ContextApi extends CarePointApi {
  _ContextApi._(this._state)
      : super(
          baseUrl: 'https://carepoint.test/api/v1',
          client: MockClient(_state.respond),
        );

  factory _ContextApi() => _ContextApi._(_ContextState());

  final _ContextState _state;

  bool get dependent => _state.dependent;
  set dependent(bool value) => _state.dependent = value;

  String get selfPatientId => _state.selfPatientId;
  set selfPatientId(String value) => _state.selfPatientId = value;

  Completer<void>? get holdNextContextRead => _state.holdNextContextRead;
  set holdNextContextRead(Completer<void>? value) =>
      _state.holdNextContextRead = value;

  String? get returnPatientIdOverride => _state.returnPatientIdOverride;
  set returnPatientIdOverride(String? value) =>
      _state.returnPatientIdOverride = value;

  String? get returnModeOverride => _state.returnModeOverride;
  set returnModeOverride(String? value) => _state.returnModeOverride = value;
}

void main() {
  testWidgets('switching family patient remounts retained health-tab state',
      (tester) async {
    final api = _ContextApi();
    final controller = CarePointSessionUiController();
    addTearDown(() async {
      await tester.pumpWidget(const SizedBox.shrink());
      controller.dispose();
    });
    await tester.pumpWidget(MaterialApp(
      home: PatientShell(
        session: CarePointSession(account: const {'role': 'PATIENT'}, api: api),
        locale: CarePointLocale.en,
        onSignOut: () {},
        sessionUiController: controller,
      ),
    ));
    await tester.pumpAndSettle();

    final healthFinder =
        find.byType(PatientHealthOverviewPage, skipOffstage: false);
    final before = tester.state(healthFinder);
    expect(find.byKey(const ValueKey('patient-context-0')), findsOneWidget);

    await tester
        .tap(find.byKey(const ValueKey('patient-active-context-banner')).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Test Dependent').first);
    await tester.pumpAndSettle();

    expect(api.dependent, isTrue);
    expect(find.byKey(const ValueKey('patient-context-1')), findsOneWidget);
    expect(identical(before, tester.state(healthFinder)), isFalse);
  });
  testWidgets('old clinical tab is hidden during dependent context refresh',
      (tester) async {
    final api = _ContextApi();
    final controller = CarePointSessionUiController();
    addTearDown(() async {
      await tester.pumpWidget(const SizedBox.shrink());
      controller.dispose();
    });
    await tester.pumpWidget(MaterialApp(
      home: PatientShell(
        session: CarePointSession(account: const {'role': 'PATIENT'}, api: api),
        locale: CarePointLocale.en,
        onSignOut: () {},
        sessionUiController: controller,
      ),
    ));
    await tester.pumpAndSettle();
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsOneWidget);

    await tester
        .tap(find.byKey(const ValueKey('patient-active-context-banner')).first);
    await tester.pumpAndSettle();
    final pending = Completer<void>();
    api.holdNextContextRead = pending;
    await tester.tap(find.text('Test Dependent').first);
    // A pending CircularProgressIndicator animates indefinitely: bounded pump.
    await tester.pump(const Duration(milliseconds: 400));

    expect(api.dependent, isTrue);
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsNothing);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    pending.complete();
    await tester.pumpAndSettle();
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsOneWidget);
  });

  testWidgets(
      'wrong-patient GET after dependent selection fails closed until matching patient',
      (tester) async {
    final api = _ContextApi();
    final controller = CarePointSessionUiController();
    addTearDown(() async {
      await tester.pumpWidget(const SizedBox.shrink());
      controller.dispose();
    });
    await tester.pumpWidget(MaterialApp(
      home: PatientShell(
        session: CarePointSession(account: const {'role': 'PATIENT'}, api: api),
        locale: CarePointLocale.en,
        onSignOut: () {},
        sessionUiController: controller,
      ),
    ));
    await tester.pumpAndSettle();
    await tester
        .tap(find.byKey(const ValueKey('patient-active-context-banner')).first);
    await tester.pumpAndSettle();

    api.returnPatientIdOverride = 'self-test';
    api.returnModeOverride = 'SELF';
    await tester.tap(find.text('Test Dependent').first);
    await tester.pumpAndSettle();

    expect(api.dependent, isTrue);
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsNothing);
    expect(find.textContaining('Unable to confirm the selected patient'),
        findsOneWidget);

    api.returnPatientIdOverride = null;
    api.returnModeOverride = null;
    await tester.tap(find.text('Refresh').first);
    await tester.pumpAndSettle();
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsOneWidget);
  });

  testWidgets(
      'clinical tabs stay hidden until initial patient identity is verified',
      (tester) async {
    final api = _ContextApi();
    final pending = Completer<void>();
    api.holdNextContextRead = pending;
    final controller = CarePointSessionUiController();
    addTearDown(() async {
      await tester.pumpWidget(const SizedBox.shrink());
      controller.dispose();
    });
    await tester.pumpWidget(MaterialApp(
      home: PatientShell(
        session: CarePointSession(account: const {'role': 'PATIENT'}, api: api),
        locale: CarePointLocale.en,
        onSignOut: () {},
        sessionUiController: controller,
      ),
    ));
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsNothing);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    pending.complete();
    await tester.pumpAndSettle();
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsOneWidget);
  });

  testWidgets(
      'replacing signed-in session clears prior clinical tabs before next account is verified',
      (tester) async {
    final firstApi = _ContextApi();
    final secondApi = _ContextApi()
      ..selfPatientId = 'different-account-patient';
    final pending = Completer<void>();
    secondApi.holdNextContextRead = pending;
    final controller = CarePointSessionUiController();
    addTearDown(() async {
      await tester.pumpWidget(const SizedBox.shrink());
      controller.dispose();
    });

    Widget shell(CarePointApi api) => MaterialApp(
          home: PatientShell(
            session:
                CarePointSession(account: const {'role': 'PATIENT'}, api: api),
            locale: CarePointLocale.en,
            onSignOut: () {},
            sessionUiController: controller,
          ),
        );
    await tester.pumpWidget(shell(firstApi));
    await tester.pumpAndSettle();
    final firstClinicalState = tester
        .state(find.byType(PatientHealthOverviewPage, skipOffstage: false));

    await tester.pumpWidget(shell(secondApi));
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsNothing);

    pending.complete();
    await tester.pumpAndSettle();
    final secondClinicalState = tester
        .state(find.byType(PatientHealthOverviewPage, skipOffstage: false));
    expect(identical(firstClinicalState, secondClinicalState), isFalse);
  });

  testWidgets(
      'revoked dependent can explicitly return to SELF without unmasking a mismatched context',
      (tester) async {
    final api = _ContextApi();
    final controller = CarePointSessionUiController();
    addTearDown(() async {
      await tester.pumpWidget(const SizedBox.shrink());
      controller.dispose();
    });
    await tester.pumpWidget(MaterialApp(
      home: PatientShell(
        session: CarePointSession(account: const {'role': 'PATIENT'}, api: api),
        locale: CarePointLocale.en,
        onSignOut: () {},
        sessionUiController: controller,
      ),
    ));
    await tester.pumpAndSettle();
    await tester
        .tap(find.byKey(const ValueKey('patient-active-context-banner')).first);
    await tester.pumpAndSettle();

    // The dependent was selected, but authority expired and GET reset to SELF.
    api.returnPatientIdOverride = 'self-test';
    api.returnModeOverride = 'SELF';
    await tester.tap(find.text('Test Dependent').first);
    await tester.pumpAndSettle();
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsNothing);

    // A deliberate POST switch to SELF is required; mismatched GET is never auto-accepted.
    api.returnPatientIdOverride = null;
    api.returnModeOverride = null;
    await tester.tap(find.text('Switch back to myself'));
    await tester.pumpAndSettle();
    expect(api.dependent, isFalse);
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsOneWidget);
  });
  testWidgets('B1 token rotation clears dependent clinical tabs until explicit context selection',
      (tester) async {
    final api = _ContextApi();
    final controller = CarePointSessionUiController();
    addTearDown(() async {
      await tester.pumpWidget(const SizedBox.shrink());
      controller.dispose();
    });
    await tester.pumpWidget(MaterialApp(
      home: PatientShell(
        session: CarePointSession(account: const {'role': 'PATIENT'}, api: api),
        locale: CarePointLocale.en,
        onSignOut: () {},
        sessionUiController: controller,
      ),
    ));
    await tester.pumpAndSettle();
    await tester
        .tap(find.byKey(const ValueKey('patient-active-context-banner')).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Test Dependent').first);
    await tester.pumpAndSettle();
    expect(api.dependent, isTrue);
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsOneWidget);

    api.onSessionRotated?.call();
    await tester.pumpAndSettle();
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsNothing);
    expect(find.textContaining('Unable to confirm the selected patient'),
        findsOneWidget);
    expect(api.dependent, isTrue, reason: 'no silent SELF fallback');

    await tester.tap(find.text('Switch back to myself'));
    await tester.pumpAndSettle();
    expect(api.dependent, isFalse);
    expect(find.byType(PatientHealthOverviewPage, skipOffstage: false),
        findsOneWidget);
  });

  testWidgets('C1 Account questionnaire stays disabled for selected dependent',
      (tester) async {
    final api = _ContextApi();
    final controller = CarePointSessionUiController();
    addTearDown(() async {
      await tester.pumpWidget(const SizedBox.shrink());
      controller.dispose();
    });
    await tester.pumpWidget(MaterialApp(
      home: PatientShell(
        session: CarePointSession(account: const {'role': 'PATIENT'}, api: api),
        locale: CarePointLocale.en,
        onSignOut: () {},
        sessionUiController: controller,
      ),
    ));
    await tester.pumpAndSettle();
    final button = find.byKey(
      const ValueKey('patient-profile-questionnaire-entry'),
      skipOffstage: false,
    );
    expect(button, findsOneWidget);
    expect(tester.widget<OutlinedButton>(button).onPressed, isNotNull);
    await tester
        .tap(find.byKey(const ValueKey('patient-active-context-banner')).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Test Dependent').first);
    await tester.pumpAndSettle();
    expect(api.dependent, isTrue);
    expect(button, findsOneWidget);
    expect(tester.widget<OutlinedButton>(button).onPressed, isNull);
  });
}
