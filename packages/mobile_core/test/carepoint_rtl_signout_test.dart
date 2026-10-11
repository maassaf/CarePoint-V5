import 'package:carepoint_mobile_core/carepoint_auth.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('session chrome mirrors the sign-out control for Arabic RTL',
      (tester) async {
    tester.view.physicalSize = const Size(1100, 800);
    tester.view.devicePixelRatio = 1;
    final controller = CarePointSessionUiController()..bind(() {});
    Future<double> render(CarePointLocale locale) async {
      await tester.pumpWidget(MaterialApp(
        builder: (context, child) => CarePointSessionChrome(
          controller: controller,
          locale: locale,
          onLocaleChanged: (_) {},
          child: child ?? const SizedBox.shrink(),
        ),
        home: const Scaffold(body: Center(child: Text('Content'))),
      ));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final button = find.byIcon(Icons.logout_rounded);
      expect(button, findsOneWidget);
      return tester.getCenter(button).dx;
    }

    final englishX = await render(CarePointLocale.en);
    final arabicX = await render(CarePointLocale.ar);
    expect(arabicX, lessThan(englishX));
    expect(arabicX, lessThan(300));
    await tester.pumpWidget(const SizedBox.shrink());
    controller.dispose();
    tester.view.resetPhysicalSize();
    tester.view.resetDevicePixelRatio();
  });
}
