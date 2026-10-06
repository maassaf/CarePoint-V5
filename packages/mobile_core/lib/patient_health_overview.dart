import 'package:flutter/material.dart';

import 'carepoint_api.dart';
import 'carepoint_localization.dart';

class PatientHealthOverviewPage extends StatefulWidget {
  const PatientHealthOverviewPage({
    super.key,
    required this.session,
    required this.locale,
    required this.onOpenTimeline,
    required this.onOpenObservations,
    required this.onOpenMedications,
    required this.onOpenRefills,
    required this.onOpenQuestionnaires,
    required this.onOpenCarePlans,
    required this.onOpenAlerts,
    required this.onOpenDevices,
    this.additionalTools,
  });

  final CarePointSession session;
  final CarePointLocale locale;
  final VoidCallback onOpenTimeline;
  final VoidCallback onOpenObservations;
  final VoidCallback onOpenMedications;
  final VoidCallback onOpenRefills;
  final VoidCallback onOpenQuestionnaires;
  final VoidCallback onOpenCarePlans;
  final VoidCallback onOpenAlerts;
  final VoidCallback onOpenDevices;
  final Widget? additionalTools;

  @override
  State<PatientHealthOverviewPage> createState() => _PatientHealthOverviewPageState();
}

class _PatientHealthOverviewPageState extends State<PatientHealthOverviewPage> {
  bool loading = true;
  String? error;
  Map<String, dynamic> summary = const {};

  String t(String key) => patientHealthOverviewText(widget.locale, key);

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
      final value = await widget.session.api.patientHealthSummary();
      if (mounted) setState(() => summary = value);
    } catch (value) {
      if (mounted) setState(() => error = value.toString());
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (loading) return const Center(child: CircularProgressIndicator());
    if (error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(error!, textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: _load,
              icon: const Icon(Icons.refresh_outlined),
              label: Text(t('retry')),
            ),
          ]),
        ),
      );
    }

    final sections = _healthMap(summary['sections']);
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 32),
        children: [
          _contextCard(),
          const SizedBox(height: 12),
          _safetyCard(),
          const SizedBox(height: 16),
          _sectionHeading(t('actionRequired')),
          _alertsCard(_healthMap(sections['alerts'])),
          _questionnaireCard(_healthMap(sections['questionnaire'])),
          const SizedBox(height: 16),
          _sectionHeading(t('currentHealth')),
          _medicationCard(_healthMap(sections['medications'])),
          _observationCard(_healthMap(sections['observations'])),
          _glucoseCard(_healthMap(sections['glucose'])),
          _carePlanCard(_healthMap(sections['carePlan'])),
          _deviceCard(_healthMap(sections['devices'])),
          const SizedBox(height: 16),
          Card(
            child: ListTile(
              key: const ValueKey('patient-health-overview-timeline'),
              leading: const Icon(Icons.timeline_outlined),
              title: Text(t('clinicalTimeline')),
              subtitle: Text(t('clinicalTimelineBody')),
              trailing: const Icon(Icons.chevron_right),
              onTap: widget.onOpenTimeline,
            ),
          ),
          if (widget.additionalTools != null) ...[
            const SizedBox(height: 18),
            _sectionHeading(t('moreHealthTools')),
            widget.additionalTools!,
          ],
        ],
      ),
    );
  }

  Widget _sectionHeading(String label) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
        child: Text(label, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
      );

  Widget _contextCard() {
    final dependent = summary['contextMode'] == 'DEPENDENT';
    return Card(
      child: ListTile(
        leading: Icon(dependent ? Icons.family_restroom_outlined : Icons.person_outline),
        title: Text(t(dependent ? 'dependentContext' : 'selfContext')),
        subtitle: Text('${t('patientReference')}: ${summary['patientId'] ?? '—'}'),
      ),
    );
  }

  Widget _safetyCard() => Card(
        child: ListTile(
          leading: const Icon(Icons.verified_user_outlined),
          title: Text(t('safety')),
          subtitle: Text(
            summary['automatedDiagnosis'] == false ? t('noAutomatedDiagnosis') : t('safetyFallback'),
          ),
        ),
      );

  Widget _alertsCard(Map<String, dynamic> section) {
    final items = _healthList(section['items']);
    final restricted = section['state'] == 'RESTRICTED';
    final required = section['state'] == 'ACTION_REQUIRED';
    return _card(
      key: const ValueKey('patient-health-overview-alerts'),
      icon: required ? Icons.notification_important_outlined : Icons.notifications_none,
      title: t('alerts'),
      subtitle: restricted
          ? t('restricted')
          : required
              ? '${items.length} ${t(items.length == 1 ? 'activeAlert' : 'activeAlerts')}'
              : t('noAlerts'),
      actionRequired: required,
      restricted: restricted,
      onTap: widget.onOpenAlerts,
    );
  }

  Widget _questionnaireCard(Map<String, dynamic> section) {
    final item = _healthMap(section['item']);
    final restricted = section['state'] == 'RESTRICTED';
    final required = section['state'] == 'ACTION_REQUIRED';
    final code = item['code']?.toString();
    return _card(
      key: const ValueKey('patient-health-overview-questionnaire'),
      icon: Icons.fact_check_outlined,
      title: t('questionnaire'),
      subtitle: restricted
          ? t('restricted')
          : required
              ? '${t('questionnaireDue')}${code?.isNotEmpty == true ? ': $code' : ''}'
              : section['state'] == 'READY'
                  ? t('questionnaireCurrent')
                  : t('noQuestionnaire'),
      actionRequired: required,
      restricted: restricted,
      onTap: widget.onOpenQuestionnaires,
    );
  }

  Widget _medicationCard(Map<String, dynamic> section) {
    if (section['state'] == 'RESTRICTED') {
      return _card(
        key: const ValueKey('patient-health-overview-medications'),
        icon: Icons.medication_outlined,
        title: t('medications'),
        subtitle: t('restricted'),
        restricted: true,
        onTap: widget.onOpenMedications,
      );
    }
    final items = _healthList(section['items']);
    final refillCount = (section['openRefillCount'] as num?)?.toInt() ?? 0;
    final lines = <String>[
      items.isEmpty ? t('noActiveMedications') : '${items.length} ${t(items.length == 1 ? 'activeMedication' : 'activeMedications')}',
      if (refillCount > 0) '$refillCount ${t(refillCount == 1 ? 'openRefill' : 'openRefills')}',
    ];
    return Card(
      child: ListTile(
        key: const ValueKey('patient-health-overview-medications'),
        leading: const Icon(Icons.medication_outlined),
        title: Text(t('medications')),
        subtitle: Text(lines.join('\\n')),
        isThreeLine: lines.length > 1,
        onTap: widget.onOpenMedications,
        trailing: refillCount > 0
            ? TextButton(onPressed: widget.onOpenRefills, child: Text(t('refills')))
            : const Icon(Icons.chevron_right),
      ),
    );
  }

  Widget _observationCard(Map<String, dynamic> section) {
    final restricted = section['state'] == 'RESTRICTED';
    final items = _healthList(section['items']);
    return _card(
      key: const ValueKey('patient-health-overview-observations'),
      icon: Icons.monitor_heart_outlined,
      title: t('measurements'),
      subtitle: restricted ? t('restricted') : items.isEmpty ? t('noMeasurements') : '${items.length} ${t('latestMeasurements')}',
      restricted: restricted,
      onTap: widget.onOpenObservations,
    );
  }

  Widget _glucoseCard(Map<String, dynamic> section) {
    final restricted = section['state'] == 'RESTRICTED';
    final item = _healthMap(section['item']);
    final hasValue = item.isNotEmpty;
    final value = item['value'];
    final unit = item['unitCode']?.toString() ?? '';
    return _card(
      key: const ValueKey('patient-health-overview-glucose'),
      icon: Icons.water_drop_outlined,
      title: t('glucose'),
      subtitle: restricted ? t('restricted') : hasValue ? '$value $unit' : t('noGlucose'),
      restricted: restricted,
      onTap: widget.onOpenObservations,
    );
  }

  Widget _carePlanCard(Map<String, dynamic> section) {
    final restricted = section['state'] == 'RESTRICTED';
    final item = _healthMap(section['item']);
    final title = item['title']?.toString();
    final task = _healthMap(item['nextTask']);
    return _card(
      key: const ValueKey('patient-health-overview-care-plan'),
      icon: Icons.assignment_turned_in_outlined,
      title: t('carePlan'),
      subtitle: restricted
          ? t('restricted')
          : item.isEmpty
              ? t('noCarePlan')
              : [
              if (title?.isNotEmpty == true) title!,
              if (task['label']?.toString().isNotEmpty == true) '${t('nextTask')}: ${task['label']}',
              if (task.isEmpty) t('noPendingTask'),
                ].join('\\n'),
      restricted: restricted,
      onTap: widget.onOpenCarePlans,
    );
  }

  Widget _deviceCard(Map<String, dynamic> section) {
    final restricted = section['state'] == 'RESTRICTED';
    final items = _healthList(section['items']);
    return _card(
      key: const ValueKey('patient-health-overview-devices'),
      icon: Icons.memory_outlined,
      title: t('devices'),
      subtitle: restricted ? t('restricted') : items.isEmpty ? t('noDevices') : '${items.length} ${t(items.length == 1 ? 'activeDevice' : 'activeDevices')}',
      restricted: restricted,
      onTap: widget.onOpenDevices,
    );
  }

  Widget _card({
    required Key key,
    required IconData icon,
    required String title,
    required String subtitle,
    required VoidCallback onTap,
    bool actionRequired = false,
    bool restricted = false,
  }) =>
      Card(
        child: ListTile(
          key: key,
          leading: Icon(restricted ? Icons.lock_outline : icon, color: actionRequired ? Colors.deepOrange : null),
          title: Text(title, style: TextStyle(fontWeight: actionRequired ? FontWeight.w900 : FontWeight.w700)),
          subtitle: Text(subtitle),
          trailing: restricted ? const Icon(Icons.lock_outline) : const Icon(Icons.chevron_right),
          onTap: restricted ? null : onTap,
        ),
      );
}

String patientHealthOverviewText(CarePointLocale locale, String key) {
  const copy = <CarePointLocale, Map<String, String>>{
    CarePointLocale.en: {
      'retry': 'Retry', 'selfContext': 'Your health record', 'dependentContext': 'Dependent patient context',
      'patientReference': 'Patient reference', 'safety': 'Clinical summary safety',
      'noAutomatedDiagnosis': 'No automated diagnosis', 'safetyFallback': 'Clinical information requires professional interpretation.',
      'actionRequired': 'Action required', 'currentHealth': 'Current health', 'alerts': 'Clinical alerts',
      'activeAlert': 'active alert', 'activeAlerts': 'active alerts', 'noAlerts': 'No unresolved clinical alerts.',
      'questionnaire': 'Questionnaire', 'questionnaireDue': 'Questionnaire requires action',
      'questionnaireCurrent': 'Questionnaire is current.', 'noQuestionnaire': 'No questionnaire is currently due.',
      'medications': 'Medications', 'noActiveMedications': 'No active medications recorded.',
      'activeMedication': 'active medication', 'activeMedications': 'active medications',
      'openRefill': 'open refill request', 'openRefills': 'open refill requests', 'refills': 'Refills',
      'measurements': 'Measurements', 'noMeasurements': 'No measurements recorded.', 'latestMeasurements': 'latest measurements',
      'glucose': 'Blood glucose', 'noGlucose': 'No blood glucose measurement recorded.',
      'carePlan': 'Care plan', 'noCarePlan': 'No active care plan.', 'nextTask': 'Next task', 'noPendingTask': 'No pending patient task.',
      'devices': 'Implanted devices', 'noDevices': 'No active implanted devices recorded.', 'activeDevice': 'active device', 'activeDevices': 'active devices',
      'clinicalTimeline': 'Clinical timeline', 'clinicalTimelineBody': 'Open the full longitudinal health record.',
      'moreHealthTools': 'More health tools', 'restricted': 'Restricted in this patient context.',
    },
    CarePointLocale.ar: {
      'retry': 'إعادة المحاولة', 'selfContext': 'سجلك الصحي', 'dependentContext': 'سياق مريض تابع',
      'patientReference': 'مرجع المريض', 'safety': 'سلامة الملخص السريري', 'noAutomatedDiagnosis': 'لا يوجد تشخيص آلي',
      'safetyFallback': 'المعلومات السريرية تحتاج إلى تفسير مهني.', 'actionRequired': 'إجراء مطلوب', 'currentHealth': 'الصحة الحالية',
      'alerts': 'التنبيهات السريرية', 'activeAlert': 'تنبيه نشط', 'activeAlerts': 'تنبيهات نشطة', 'noAlerts': 'لا توجد تنبيهات سريرية غير محلولة.',
      'questionnaire': 'الاستبيان', 'questionnaireDue': 'الاستبيان يتطلب إجراء', 'questionnaireCurrent': 'الاستبيان محدث.',
      'noQuestionnaire': 'لا يوجد استبيان مستحق حالياً.', 'medications': 'الأدوية', 'noActiveMedications': 'لا توجد أدوية نشطة مسجلة.',
      'activeMedication': 'دواء نشط', 'activeMedications': 'أدوية نشطة', 'openRefill': 'طلب إعادة تعبئة مفتوح',
      'openRefills': 'طلبات إعادة تعبئة مفتوحة', 'refills': 'إعادة التعبئة', 'measurements': 'القياسات',
      'noMeasurements': 'لا توجد قياسات مسجلة.', 'latestMeasurements': 'أحدث القياسات', 'glucose': 'سكر الدم',
      'noGlucose': 'لا يوجد قياس لسكر الدم.', 'carePlan': 'خطة الرعاية', 'noCarePlan': 'لا توجد خطة رعاية نشطة.',
      'nextTask': 'المهمة التالية', 'noPendingTask': 'لا توجد مهمة معلقة للمريض.', 'devices': 'الأجهزة المزروعة',
      'noDevices': 'لا توجد أجهزة مزروعة نشطة.', 'activeDevice': 'جهاز نشط', 'activeDevices': 'أجهزة نشطة',
      'clinicalTimeline': 'السجل السريري الزمني', 'clinicalTimelineBody': 'فتح السجل الصحي الطولي الكامل.', 'moreHealthTools': 'أدوات صحية إضافية', 'restricted': 'هذا القسم مقيّد في سياق المريض الحالي.',
    },
    CarePointLocale.fr: {
      'retry': 'Réessayer', 'selfContext': 'Votre dossier de santé', 'dependentContext': 'Contexte patient dépendant',
      'patientReference': 'Référence patient', 'safety': 'Sécurité du résumé clinique', 'noAutomatedDiagnosis': 'Aucun diagnostic automatisé',
      'safetyFallback': 'Les informations cliniques nécessitent une interprétation professionnelle.', 'actionRequired': 'Action requise',
      'currentHealth': 'Santé actuelle', 'alerts': 'Alertes cliniques', 'activeAlert': 'alerte active', 'activeAlerts': 'alertes actives',
      'noAlerts': 'Aucune alerte clinique non résolue.', 'questionnaire': 'Questionnaire', 'questionnaireDue': 'Questionnaire à compléter',
      'questionnaireCurrent': 'Le questionnaire est à jour.', 'noQuestionnaire': 'Aucun questionnaire dû actuellement.',
      'medications': 'Médicaments', 'noActiveMedications': 'Aucun médicament actif enregistré.', 'activeMedication': 'médicament actif',
      'activeMedications': 'médicaments actifs', 'openRefill': 'demande de renouvellement ouverte',
      'openRefills': 'demandes de renouvellement ouvertes', 'refills': 'Renouvellements', 'measurements': 'Mesures',
      'noMeasurements': 'Aucune mesure enregistrée.', 'latestMeasurements': 'dernières mesures', 'glucose': 'Glycémie',
      'noGlucose': 'Aucune mesure de glycémie enregistrée.', 'carePlan': 'Plan de soins', 'noCarePlan': 'Aucun plan de soins actif.',
      'nextTask': 'Prochaine tâche', 'noPendingTask': 'Aucune tâche patient en attente.', 'devices': 'Dispositifs implantés',
      'noDevices': 'Aucun dispositif implanté actif.', 'activeDevice': 'dispositif actif', 'activeDevices': 'dispositifs actifs',
      'clinicalTimeline': 'Chronologie clinique', 'clinicalTimelineBody': 'Ouvrir le dossier de santé longitudinal complet.',
      'moreHealthTools': 'Autres outils de santé', 'restricted': 'Restreint dans le contexte patient actuel.',
    },
    CarePointLocale.es: {
      'retry': 'Reintentar', 'selfContext': 'Tu historia clínica', 'dependentContext': 'Contexto de paciente dependiente',
      'patientReference': 'Referencia del paciente', 'safety': 'Seguridad del resumen clínico', 'noAutomatedDiagnosis': 'Sin diagnóstico automatizado',
      'safetyFallback': 'La información clínica requiere interpretación profesional.', 'actionRequired': 'Acción requerida',
      'currentHealth': 'Salud actual', 'alerts': 'Alertas clínicas', 'activeAlert': 'alerta activa', 'activeAlerts': 'alertas activas',
      'noAlerts': 'No hay alertas clínicas sin resolver.', 'questionnaire': 'Cuestionario', 'questionnaireDue': 'El cuestionario requiere una acción',
      'questionnaireCurrent': 'El cuestionario está actualizado.', 'noQuestionnaire': 'No hay cuestionarios pendientes.',
      'medications': 'Medicamentos', 'noActiveMedications': 'No hay medicamentos activos registrados.', 'activeMedication': 'medicamento activo',
      'activeMedications': 'medicamentos activos', 'openRefill': 'solicitud de refill abierta', 'openRefills': 'solicitudes de refill abiertas',
      'refills': 'Refills', 'measurements': 'Mediciones', 'noMeasurements': 'No hay mediciones registradas.',
      'latestMeasurements': 'últimas mediciones', 'glucose': 'Glucosa en sangre', 'noGlucose': 'No hay medición de glucosa registrada.',
      'carePlan': 'Plan de cuidados', 'noCarePlan': 'No hay un plan de cuidados activo.', 'nextTask': 'Próxima tarea',
      'noPendingTask': 'No hay tareas pendientes para el paciente.', 'devices': 'Dispositivos implantados',
      'noDevices': 'No hay dispositivos implantados activos.', 'activeDevice': 'dispositivo activo', 'activeDevices': 'dispositivos activos',
      'clinicalTimeline': 'Cronología clínica', 'clinicalTimelineBody': 'Abrir la historia clínica longitudinal completa.',
      'moreHealthTools': 'Más herramientas de salud', 'restricted': 'Restringido en el contexto actual del paciente.',
    },
  };
  return copy[locale]?[key] ?? copy[CarePointLocale.en]![key] ?? key;
}

Map<String, dynamic> _healthMap(dynamic value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return value.map((key, item) => MapEntry(key.toString(), item));
  return const {};
}

List<Map<String, dynamic>> _healthList(dynamic value) {
  if (value is! List) return const [];
  return value.map(_healthMap).toList(growable: false);
}
