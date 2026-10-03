import 'package:flutter/material.dart';

import 'carepoint_api.dart';
import 'carepoint_localization.dart';

class DoctorPatientSummaryButton extends StatelessWidget {
  const DoctorPatientSummaryButton({
    super.key,
    required this.session,
    required this.locale,
    required this.appointment,
  });

  final CarePointSession session;
  final CarePointLocale locale;
  final Map<String, dynamic> appointment;

  @override
  Widget build(BuildContext context) {
    if (session.role != 'DOCTOR') return const SizedBox.shrink();
    final patient = _summaryMap(appointment['patient']);
    final patientId = patient['id']?.toString() ?? '';
    if (patientId.isEmpty) return const SizedBox.shrink();
    final patientName = [
      patient['firstName']?.toString() ?? '',
      patient['lastName']?.toString() ?? '',
    ].where((value) => value.trim().isNotEmpty).join(' ');

    return OutlinedButton.icon(
      key: ValueKey('doctor-patient-summary-${appointment['id']}'),
      onPressed: () => Navigator.push<void>(
        context,
        MaterialPageRoute(
          builder: (_) => Directionality(
            textDirection: locale.textDirection,
            child: DoctorPatientSummaryPage(
              session: session,
              locale: locale,
              patientId: patientId,
              patientName: patientName,
            ),
          ),
        ),
      ),
      icon: const Icon(Icons.summarize_outlined),
      label: Text(doctorPatientSummaryText(locale, 'title')),
    );
  }
}

class DoctorPatientSummaryPage extends StatefulWidget {
  const DoctorPatientSummaryPage({
    super.key,
    required this.session,
    required this.locale,
    required this.patientId,
    required this.patientName,
  });

  final CarePointSession session;
  final CarePointLocale locale;
  final String patientId;
  final String patientName;

  @override
  State<DoctorPatientSummaryPage> createState() => _DoctorPatientSummaryPageState();
}

class _DoctorPatientSummaryPageState extends State<DoctorPatientSummaryPage> {
  bool loading = true;
  String? error;
  Map<String, dynamic> snapshot = const {};

  String t(String key) => doctorPatientSummaryText(widget.locale, key);

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final value = await widget.session.api.doctorPatientSnapshot(widget.patientId);
      if (mounted) setState(() => snapshot = value);
    } catch (value) {
      if (mounted) setState(() => error = value.toString());
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text(t('title')),
          actions: [
            IconButton(
              onPressed: _load,
              icon: const Icon(Icons.refresh_outlined),
              tooltip: t('refresh'),
            ),
          ],
        ),
        body: loading
            ? const Center(child: CircularProgressIndicator())
            : error != null
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(error!, textAlign: TextAlign.center),
                    ),
                  )
                : RefreshIndicator(
                    onRefresh: _load,
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(12, 12, 12, 32),
                      children: [
                        _header(),
                        const SizedBox(height: 12),
                        _security(),
                        const SizedBox(height: 12),
                        _previousConsult(),
                        const SizedBox(height: 12),
                        _changes(),
                        const SizedBox(height: 18),
                        _sectionTitle(t('currentContext')),
                        _sectionCard(t('healthProfile'), _summaryMap(snapshot['healthProfile'])),
                        _sectionCard(t('clinicalProfile'), _summaryMap(snapshot['clinicalProfile'])),
                        _clinicalSummaryCard(),
                        _sectionCard(t('questionnaires'), _summaryMap(snapshot['questionnaires'])),
                        ..._observationCards(),
                      ],
                    ),
                  ),
      );

  Widget _header() {
    final patient = _summaryMap(snapshot['patient']);
    final name = widget.patientName.trim().isNotEmpty
        ? widget.patientName
        : [
            patient['firstName']?.toString() ?? '',
            patient['lastName']?.toString() ?? '',
          ].where((value) => value.trim().isNotEmpty).join(' ');
    return Card(
      child: ListTile(
        leading: const Icon(Icons.person_outline),
        title: Text(name.isEmpty ? t('patient') : name),
        subtitle: Text('${t('patientId')}: ${patient['id'] ?? widget.patientId}'),
      ),
    );
  }

  Widget _security() {
    final security = _summaryMap(snapshot['security']);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(t('securityTitle'), style: const TextStyle(fontWeight: FontWeight.w900)),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            _flag(t('relationshipVerified'), security['treatmentRelationshipVerified'] == true),
            _flag(t('consentPreserved'), security['granularConsentPreserved'] == true),
            _flag(t('noInference'), security['automatedClinicalInference'] == false),
          ]),
        ]),
      ),
    );
  }

  Widget _flag(String label, bool ok) => Chip(
        avatar: Icon(ok ? Icons.check_circle_outline : Icons.info_outline, size: 18),
        label: Text(label),
      );

  Widget _previousConsult() {
    final previous = snapshot['previousConsult'];
    if (previous == null) {
      return Card(
        child: ListTile(
          leading: const Icon(Icons.history_toggle_off_outlined),
          title: Text(t('previousConsultation')),
          subtitle: Text(t('noPreviousConsultation')),
        ),
      );
    }
    final map = _summaryMap(previous);
    return Card(
      child: ListTile(
        leading: const Icon(Icons.history_outlined),
        title: Text(t('previousConsultation')),
        subtitle: Text(_summaryDate(map['startsAt'])),
      ),
    );
  }

  Widget _changes() {
    final value = _summaryMap(snapshot['sinceLastConsult']);
    if (value['available'] != true) {
      return Card(
        child: ListTile(
          leading: const Icon(Icons.update_disabled_outlined),
          title: Text(t('changesSince')),
          subtitle: Text(t('noPreviousConsultation')),
        ),
      );
    }
    final changes = _summaryMap(value['accessibleChanges']);
    final restricted = _summaryStrings(value['restrictedSections']);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(t('changesSince'), style: const TextStyle(fontWeight: FontWeight.w900)),
          const SizedBox(height: 8),
          Text('${t('since')}: ${_summaryDate(value['since'])}'),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            Chip(label: Text('${t('healthProfile')}: ${changes['healthProfileChanged'] == true ? t('changed') : t('unchanged')}')),
            Chip(label: Text('${t('clinicalProfile')}: ${changes['clinicalProfileChanged'] ?? 0}')),
            Chip(label: Text('${t('questionnaires')}: ${changes['questionnaireChanged'] ?? 0}')),
            Chip(label: Text('${t('observations')}: ${changes['observationCount'] ?? 0}')),
          ]),
          if (restricted.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text('${t('restricted')}: ${restricted.join(', ')}'),
          ],
        ]),
      ),
    );
  }

  Widget _sectionTitle(String text) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Text(text, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
      );

  Widget _sectionCard(String label, Map<String, dynamic> section) {
    if (section['state'] == 'RESTRICTED') return _restrictedCard(label);
    final value = section['value'];
    final count = _summaryCount(value);
    return Card(
      child: ListTile(
        leading: const Icon(Icons.check_circle_outline),
        title: Text(label),
        subtitle: Text(count == 0 ? t('authorizedEmpty') : '${t('availableItems')}: $count'),
      ),
    );
  }

  Widget _clinicalSummaryCard() {
    final section = _summaryMap(snapshot['clinicalSummary']);
    if (section['state'] == 'RESTRICTED') return _restrictedCard(t('clinicalSummary'));
    final value = _summaryMap(section['value']);
    final allergies = _summaryList(value['allergies']).length;
    final critical = _summaryList(value['criticalAllergies']).length;
    final conditions = _summaryList(value['activeConditions']).length;
    final medications = _summaryList(value['activeMedications']).length;
    return Card(
      child: ListTile(
        leading: const Icon(Icons.medical_information_outlined),
        title: Text(t('clinicalSummary')),
        subtitle: Text(
          '${t('allergies')}: $allergies · ${t('critical')}: $critical\\n'
          '${t('conditions')}: $conditions · ${t('medications')}: $medications',
        ),
        isThreeLine: true,
      ),
    );
  }

  List<Widget> _observationCards() {
    final items = _summaryList(snapshot['observations']);
    if (items.isEmpty) {
      return [Card(child: ListTile(title: Text(t('observations')), subtitle: Text(t('authorizedEmpty'))))];
    }
    return items.map((item) {
      final code = item['code']?.toString() ?? '—';
      final section = _summaryMap(item['section']);
      final label = _summaryLocalized(item['labels'], widget.locale, code);
      if (section['state'] == 'RESTRICTED') return _restrictedCard(label);
      return Card(
        child: ListTile(
          leading: const Icon(Icons.monitor_heart_outlined),
          title: Text(label),
          subtitle: Text('${t('availableItems')}: ${_summaryCount(section['value'])}'),
        ),
      );
    }).toList(growable: false);
  }

  Widget _restrictedCard(String label) => Card(
        child: ListTile(
          leading: const Icon(Icons.lock_outline),
          title: Text(label),
          subtitle: Text(t('restricted')),
        ),
      );
}

String doctorPatientSummaryText(CarePointLocale locale, String key) {
  const copy = <CarePointLocale, Map<String, String>>{
    CarePointLocale.en: {
      'title': 'Patient summary', 'refresh': 'Refresh', 'patient': 'Patient', 'patientId': 'Patient reference',
      'securityTitle': 'Authorized clinical context', 'relationshipVerified': 'Treatment relationship verified',
      'consentPreserved': 'Granular consent preserved', 'noInference': 'No automated clinical inference',
      'previousConsultation': 'Previous consultation', 'noPreviousConsultation': 'No previous completed consultation',
      'changesSince': 'Changes since last consultation', 'since': 'Since', 'changed': 'Changed', 'unchanged': 'No change',
      'currentContext': 'Current clinical context', 'healthProfile': 'Health profile', 'clinicalProfile': 'Clinical profile',
      'clinicalSummary': 'Clinical summary', 'questionnaires': 'Questionnaires', 'observations': 'Measurements',
      'allergies': 'Allergies', 'critical': 'Critical', 'conditions': 'Conditions', 'medications': 'Medications',
      'availableItems': 'Available items', 'authorizedEmpty': 'Authorized section. No data recorded.',
      'restricted': 'Restricted',
    },
    CarePointLocale.ar: {
      'title': 'ملخص المريض', 'refresh': 'تحديث', 'patient': 'المريض', 'patientId': 'مرجع المريض',
      'securityTitle': 'السياق السريري المصرح', 'relationshipVerified': 'تم التحقق من علاقة العلاج',
      'consentPreserved': 'تم الحفاظ على الموافقة التفصيلية', 'noInference': 'لا يوجد استنتاج سريري آلي',
      'previousConsultation': 'الاستشارة السابقة', 'noPreviousConsultation': 'لا توجد استشارة مكتملة سابقة',
      'changesSince': 'التغييرات منذ آخر استشارة', 'since': 'منذ', 'changed': 'تغير', 'unchanged': 'لا تغيير',
      'currentContext': 'السياق السريري الحالي', 'healthProfile': 'الملف الصحي', 'clinicalProfile': 'الملف السريري',
      'clinicalSummary': 'الملخص السريري', 'questionnaires': 'الاستبيانات', 'observations': 'القياسات',
      'allergies': 'الحساسيات', 'critical': 'حرجة', 'conditions': 'الحالات', 'medications': 'الأدوية',
      'availableItems': 'العناصر المتاحة', 'authorizedEmpty': 'القسم مسموح ولا توجد بيانات مسجلة.', 'restricted': 'مقيّد',
    },
    CarePointLocale.fr: {
      'title': 'Résumé patient', 'refresh': 'Actualiser', 'patient': 'Patient', 'patientId': 'Référence patient',
      'securityTitle': 'Contexte clinique autorisé', 'relationshipVerified': 'Relation thérapeutique vérifiée',
      'consentPreserved': 'Consentement granulaire préservé', 'noInference': 'Aucune inférence clinique automatisée',
      'previousConsultation': 'Consultation précédente', 'noPreviousConsultation': 'Aucune consultation terminée précédente',
      'changesSince': 'Changements depuis la dernière consultation', 'since': 'Depuis', 'changed': 'Modifié', 'unchanged': 'Aucun changement',
      'currentContext': 'Contexte clinique actuel', 'healthProfile': 'Profil de santé', 'clinicalProfile': 'Profil clinique',
      'clinicalSummary': 'Résumé clinique', 'questionnaires': 'Questionnaires', 'observations': 'Mesures',
      'allergies': 'Allergies', 'critical': 'Critiques', 'conditions': 'Affections', 'medications': 'Médicaments',
      'availableItems': 'Éléments disponibles', 'authorizedEmpty': 'Section autorisée. Aucune donnée enregistrée.', 'restricted': 'Restreint',
    },
    CarePointLocale.es: {
      'title': 'Resumen del paciente', 'refresh': 'Actualizar', 'patient': 'Paciente', 'patientId': 'Referencia del paciente',
      'securityTitle': 'Contexto clínico autorizado', 'relationshipVerified': 'Relación asistencial verificada',
      'consentPreserved': 'Consentimiento granular preservado', 'noInference': 'Sin inferencia clínica automatizada',
      'previousConsultation': 'Consulta anterior', 'noPreviousConsultation': 'No existe una consulta completada anterior',
      'changesSince': 'Cambios desde la última consulta', 'since': 'Desde', 'changed': 'Cambiado', 'unchanged': 'Sin cambios',
      'currentContext': 'Contexto clínico actual', 'healthProfile': 'Perfil de salud', 'clinicalProfile': 'Perfil clínico',
      'clinicalSummary': 'Resumen clínico', 'questionnaires': 'Cuestionarios', 'observations': 'Mediciones',
      'allergies': 'Alergias', 'critical': 'Críticas', 'conditions': 'Condiciones', 'medications': 'Medicamentos',
      'availableItems': 'Elementos disponibles', 'authorizedEmpty': 'Sección autorizada. No hay datos registrados.', 'restricted': 'Restringido',
    },
  };
  return copy[locale]?[key] ?? copy[CarePointLocale.en]![key] ?? key;
}

Map<String, dynamic> _summaryMap(dynamic value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return value.map((key, item) => MapEntry(key.toString(), item));
  return const {};
}

List<Map<String, dynamic>> _summaryList(dynamic value) {
  if (value is! List) return const [];
  return value.map(_summaryMap).toList(growable: false);
}

List<String> _summaryStrings(dynamic value) {
  if (value is! List) return const [];
  return value.map((item) => item.toString()).toList(growable: false);
}

int _summaryCount(dynamic value) {
  if (value is List) return value.length;
  if (value is Map) {
    final items = value['items'];
    if (items is List) return items.length;
    return value.isEmpty ? 0 : 1;
  }
  return value == null ? 0 : 1;
}

String _summaryLocalized(dynamic value, CarePointLocale locale, String fallback) {
  final map = _summaryMap(value);
  final key = switch (locale) {
    CarePointLocale.ar => 'ar',
    CarePointLocale.fr => 'fr',
    CarePointLocale.es => 'es',
    _ => 'en',
  };
  return map[key]?.toString().trim().isNotEmpty == true
      ? map[key].toString()
      : map['en']?.toString().trim().isNotEmpty == true
          ? map['en'].toString()
          : fallback;
}

String _summaryDate(dynamic value) {
  final parsed = DateTime.tryParse(value?.toString() ?? '')?.toLocal();
  if (parsed == null) return '—';
  final text = parsed.toString();
  return text.length >= 16 ? text.substring(0, 16) : text;
}
