import 'dart:convert';

import 'package:carepoint_mobile_core/carepoint_api.dart';
import 'package:carepoint_mobile_core/carepoint_auth.dart';
import 'package:carepoint_mobile_core/carepoint_localization.dart';
import 'package:carepoint_mobile_core/carepoint_token_store.dart';
import 'package:carepoint_mobile_core/patient_care_journeys.dart';
import 'package:carepoint_mobile_core/provider_workspace.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

CarePointApi apiFor(http.Client client) => CarePointApi(
  baseUrl: 'https://carepoint.test/api/v1',
  client: client,
  tokenStore: MemoryCarePointTokenStore(),
)..accessToken = 'synthetic-test-token';

final testService = <String,dynamic>{
  'id':'545a6dae-12d7-464b-9cff-ea3476747b60',
  'name':'Cardiology Consultation',
  'currency':'SAR',
  'provider':{'displayName':'Dr. Sara Farah'},
  'doctorSpecialties':[{'id':'s-cardio','name':'Cardiology'}],
  'modalities':[{'modality':'TELEMEDICINE','priceMinor':15500}],
};
final testAppointment = <String,dynamic>{
  'id':'3692b585-7445-4003-9bb0-e86950e40e68',
  'status':'CONFIRMED',
  'startsAt':'2026-10-20T05:00:00.000Z',
  'modality':'TELEMEDICINE',
  'patient':{'id':'patient-fixture','firstName':'Omar','lastName':'Alami'},
  'service':{'name':'Cardiology Consultation'},
};
bool hasSemanticsLabel(Widget widget, String needle) =>
 widget is Semantics && (widget.properties.label ?? '').contains(needle);

void main(){
  testWidgets('Find care service ID, name and price are exposed as a dedicated semantics container', (tester) async {
    final api=apiFor(MockClient((request) async {
      final path=request.url.path;
      if(path.endsWith('/services/discovery'))return http.Response(jsonEncode({'items':[testService]}),200);
      if(path.contains('specialt')||path.contains('categor'))return http.Response('[]',200);
      return http.Response('{}',200);
    }));
    final session=CarePointSession(account:{'role':'PATIENT'},api:api);
    await tester.pumpWidget(MaterialApp(home:Scaffold(body:CareDiscoveryPage(session:session,locale:CarePointLocale.en,onBooked:(){}))));
    await tester.pumpAndSettle();
    // The default expanded filters occupy the first viewport; Flutter's
    // lazily built ListView does not mount result cards until they scroll in.
    await tester.tap(find.text('Search filters'));
    await tester.pumpAndSettle();
    expect(find.byWidgetPredicate((w)=>hasSemanticsLabel(w,'CarePoint service | 545a6dae-12d7-464b-9cff-ea3476747b60')),findsOneWidget);
    expect(find.byWidgetPredicate((w)=>hasSemanticsLabel(w,'Cardiology Consultation | Dr. Sara Farah')),findsOneWidget);
    expect(find.byWidgetPredicate((w)=>hasSemanticsLabel(w,'155.00 SAR')),findsOneWidget);
  });

  testWidgets('Doctor agenda exposes exact appointment ID plus patient and status', (tester) async {
    final api=apiFor(MockClient((request) async {
      final path=request.url.path;
      if(path.endsWith('/provider/appointments'))return http.Response(jsonEncode([testAppointment]),200);
      if(path.endsWith('/provider/services')||path.endsWith('/provider/availability/rules'))return http.Response('[]',200);
      if(path.endsWith('/provider/work-queue'))return http.Response('{}',200);
      return http.Response('[]',200);
    }));
    final ui=CarePointSessionUiController()..bind((){});
    await tester.pumpWidget(MaterialApp(home:ProviderWorkspace(
      session:CarePointSession(account:{'role':'DOCTOR'},api:api),
      locale:CarePointLocale.en,title:'Doctor',accent:Colors.teal,onSignOut:(){},sessionUiController:ui)));
    await tester.pumpAndSettle();
    expect(find.byWidgetPredicate((w)=>hasSemanticsLabel(w,'CarePoint appointment | 3692b585-7445-4003-9bb0-e86950e40e68')),findsOneWidget);
    expect(find.byWidgetPredicate((w)=>hasSemanticsLabel(w,'Omar Alami | Cardiology Consultation | CONFIRMED')),findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    ui.dispose();
  });
}
