import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/professional_decision.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets(
      'Other Provider mobile uses RTL and cancel never submits a decline',
      (tester) async {
    final submissions = <List<String?>>[];
    await tester.pumpWidget(MaterialApp(
        home: Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
          body: ProfessionalDecisionPanel(
        appointment: const {
          'id': 'provider-visit-1',
          'status': 'CONFIRMED',
          'professionalDecisionStatus': 'PENDING'
        },
        locale: CarePointLocale.ar,
        onSubmit: (id, decision, reason, key) async =>
            submissions.add([id, decision, reason, key]),
      )),
    )));
    expect(
        Directionality.of(
            tester.element(find.text('بانتظار قرار مقدم الرعاية'))),
        TextDirection.rtl);
    await tester.tap(
        find.byKey(const ValueKey('professional-decline-provider-visit-1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('professional-cancel-decline')));
    await tester.pumpAndSettle();
    expect(submissions, isEmpty);
    await tester.tap(
        find.byKey(const ValueKey('professional-decline-provider-visit-1')));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byKey(const ValueKey('professional-decision-reason')),
        'سبب تجريبي');
    await tester
        .tap(find.byKey(const ValueKey('professional-confirm-decline')));
    await tester.pumpAndSettle();
    expect(submissions, hasLength(1));
    expect(submissions.single[0], 'provider-visit-1');
    expect(submissions.single[1], 'DECLINED');
    expect(submissions.single[2], 'سبب تجريبي');
  });
}
