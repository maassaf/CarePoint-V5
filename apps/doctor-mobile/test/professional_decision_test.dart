import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/professional_decision.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets(
      'Doctor mobile exposes explicit pending acceptance with an idempotency key',
      (tester) async {
    final submissions = <List<String?>>[];
    await tester.pumpWidget(MaterialApp(
        home: Scaffold(
            body: ProfessionalDecisionPanel(
      appointment: const {
        'id': 'doctor-visit-1',
        'status': 'CONFIRMED',
        'professionalDecisionStatus': 'PENDING'
      },
      locale: CarePointLocale.es,
      onSubmit: (id, decision, reason, key) async =>
          submissions.add([id, decision, reason, key]),
    ))));

    expect(find.text('Pendiente de decisión profesional'), findsOneWidget);
    await tester
        .tap(find.byKey(const ValueKey('professional-accept-doctor-visit-1')));
    await tester.pumpAndSettle();
    expect(submissions, hasLength(1));
    expect(submissions.single[0], 'doctor-visit-1');
    expect(submissions.single[1], 'ACCEPTED');
    expect(submissions.single[2], isNull);
    expect(submissions.single[3]!.length, inInclusiveRange(8, 128));
  });
}
