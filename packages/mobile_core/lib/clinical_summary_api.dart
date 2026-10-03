part of 'carepoint_api.dart';

extension CarePointClinicalSummaryApi on CarePointApi {
  Future<Map<String, dynamic>> patientHealthSummary() async =>
      _asMap(await _send('GET', '/patient/health-summary'));

  Future<Map<String, dynamic>> doctorPatientSnapshot(String patientId) async =>
      _asMap(await _send(
        'GET',
        '/doctor/patients/${Uri.encodeComponent(patientId)}/snapshot',
      ));

  Future<Map<String, dynamic>> otherProviderCapabilityWorkspace(
    String patientId, {
    required String contextType,
    required String contextId,
  }) async =>
      _asMap(await _send(
        'GET',
        '/provider/capability-workspace/${Uri.encodeComponent(patientId)}',
        query: {
          'contextType': contextType,
          'contextId': contextId,
        },
      ));
}
