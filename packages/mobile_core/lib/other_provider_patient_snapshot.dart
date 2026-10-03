import 'package:flutter/material.dart';

import 'carepoint_api.dart';
import 'carepoint_localization.dart';

class OtherProviderPatientSnapshotButton extends StatelessWidget {
  const OtherProviderPatientSnapshotButton({
    super.key,
    required this.session,
    required this.locale,
    required this.accent,
    required this.appointment,
  });

  final CarePointSession session;
  final CarePointLocale locale;
  final Color accent;
  final Map<String, dynamic> appointment;

  @override
  Widget build(BuildContext context) {
    final patient = _map(appointment['patient']);
    final patientId = patient['id']?.toString() ?? '';
    final appointmentId = appointment['id']?.toString() ?? '';
    if (patientId.isEmpty || appointmentId.isEmpty) return const SizedBox.shrink();
    return OutlinedButton.icon(
      key: ValueKey('other-provider-patient-snapshot-$appointmentId'),
      onPressed: () => Navigator.push<void>(
        context,
        MaterialPageRoute(
          builder: (_) => Directionality(
            textDirection: locale.textDirection,
            child: OtherProviderPatientSnapshotPage(
              session: session,
              locale: locale,
              accent: accent,
              patientId: patientId,
              appointmentId: appointmentId,
              patientName: [
                patient['firstName']?.toString() ?? '',
                patient['lastName']?.toString() ?? '',
              ].where((value) => value.trim().isNotEmpty).join(' '),
            ),
          ),
        ),
      ),
      icon: const Icon(Icons.monitor_heart_outlined),
      label: Text(otherProviderSnapshotText(locale, 'button')),
    );
  }
}

class OtherProviderPatientSnapshotPage extends StatefulWidget {
  const OtherProviderPatientSnapshotPage({
    super.key,
    required this.session,
    required this.locale,
    required this.accent,
    required this.patientId,
    required this.appointmentId,
    required this.patientName,
  });

  final CarePointSession session;
  final CarePointLocale locale;
  final Color accent;
  final String patientId;
  final String appointmentId;
  final String patientName;

  @override
  State<OtherProviderPatientSnapshotPage> createState() => _OtherProviderPatientSnapshotPageState();
}

class _OtherProviderPatientSnapshotPageState extends State<OtherProviderPatientSnapshotPage> {
  bool loading = true;
  bool questionnaireLoading = false;
  bool trendsLoading = false;
  String? error;
  Map<String, dynamic> workspace = const {};
  Map<String, dynamic>? questionnaires;
  Map<String, dynamic>? trends;

  String t(String key) => otherProviderSnapshotText(widget.locale, key);

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (mounted) {
      setState(() {
        loading = true;
        error = null;
        questionnaires = null;
        trends = null;
      });
    }
    try {
      final value = await widget.session.api.otherProviderCapabilityWorkspace(
        widget.patientId,
        contextType: 'APPOINTMENT',
        contextId: widget.appointmentId,
      );
      if (!mounted) return;
      setState(() => workspace = value);
    } catch (value) {
      if (mounted) setState(() => error = value.toString());
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> _loadQuestionnaires() async {
    if (questionnaireLoading) return;
    setState(() => questionnaireLoading = true);
    try {
      final value = await widget.session.api.otherProviderQuestionnaireSummary(
        widget.patientId,
        contextType: 'APPOINTMENT',
        contextId: widget.appointmentId,
      );
      if (mounted) setState(() => questionnaires = value);
    } catch (value) {
      if (mounted) setState(() => questionnaires = {'state': 'ERROR', 'message': value.toString()});
    } finally {
      if (mounted) setState(() => questionnaireLoading = false);
    }
  }

  Future<void> _loadTrends() async {
    if (trendsLoading) return;
    setState(() => trendsLoading = true);
    try {
      final value = await widget.session.api.otherProviderObservationTrends(
        widget.patientId,
        contextType: 'APPOINTMENT',
        contextId: widget.appointmentId,
      );
      if (mounted) setState(() => trends = value);
    } catch (value) {
      if (mounted) setState(() => trends = {'items': const [], 'error': value.toString()});
    } finally {
      if (mounted) setState(() => trendsLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text(widget.patientName.trim().isEmpty ? t('title') : widget.patientName),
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
                        _securityCard(),
                        const SizedBox(height: 12),
                        _contextCard(),
                        const SizedBox(height: 18),
                        _sectionTitle(t('clinicalSummary'), Icons.medical_information_outlined),
                        ..._clinicalSectionCards(),
                        const SizedBox(height: 18),
                        _sectionTitle(t('observations'), Icons.show_chart_outlined),
                        ..._observationCards(),
                        const SizedBox(height: 18),
                        _sectionTitle(t('questionnaires'), Icons.fact_check_outlined),
                        ..._questionnaireCards(),
                        const SizedBox(height: 18),
                        _sectionTitle(t('workflowCapabilities'), Icons.account_tree_outlined),
                        _workflowCapabilitiesCard(),
                      ],
                    ),
                  ),
      );

  Widget _securityCard() {
    final security = _map(workspace['security']);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Icon(Icons.verified_user_outlined, color: widget.accent),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                t('scopeTitle'),
                style: const TextStyle(fontWeight: FontWeight.w900),
              ),
            ),
          ]),
          const SizedBox(height: 6),
          Text(t('scopeBody'), style: const TextStyle(color: Color(0xFF64748B))),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            _flag(t('capability'), security['providerCategoryCapabilityEnforced'] == true),
            _flag(t('patientContext'), security['patientContextVerified'] == true),
            _flag(t('consent'), security['granularConsentEnforced'] == true),
            _flag(t('noInference'), security['automatedClinicalInference'] == false),
          ]),
        ]),
      ),
    );
  }

  Widget _contextCard() {
    final viewer = _map(workspace['viewer']);
    final context = _map(workspace['context']);
    final category = viewer['categorySlug']?.toString() ?? '—';
    final family = viewer['family']?.toString() ?? '—';
    final contextType = context['type']?.toString() ?? '—';
    final status = context['status']?.toString() ?? '—';
    return Card(
      child: ListTile(
        leading: const Icon(Icons.badge_outlined),
        title: Text('$category · $family'),
        subtitle: Text('${t('careContext')}: $contextType · $status'),
      ),
    );
  }

  Widget _flag(String label, bool ok) => Chip(
        avatar: Icon(ok ? Icons.check_circle_outline : Icons.info_outline, size: 18),
        label: Text(label),
      );

  Widget _sectionTitle(String label, IconData icon) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(children: [
          Icon(icon, color: widget.accent),
          const SizedBox(width: 8),
          Text(label, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
        ]),
      );

  List<Widget> _clinicalSectionCards() {
    final sections = _map(workspace['sections']);
    if (sections.isEmpty) return [_empty(t('noClinicalSections'))];
    final order = ['HEALTH_PROFILE', 'ALLERGIES', 'CONDITIONS', 'MEDICATIONS'];
    return order.where(sections.containsKey).map((code) {
      final section = _map(sections[code]);
      final state = section['state']?.toString() ?? '';
      if (state == 'RESTRICTED') {
        return _restrictedCard(code, section['reason']?.toString());
      }
      final items = _maps(section['items']);
      return Card(
        child: ListTile(
          leading: const Icon(Icons.check_circle_outline),
          title: Text(_sectionLabel(code)),
          subtitle: Text(
            items.isEmpty
                ? t('authorizedEmpty')
                : '${t('availableItems')}: ${items.length}\n${t('accessBasis')}: ${section['accessBasis'] ?? '—'}',
          ),
          isThreeLine: items.isNotEmpty,
        ),
      );
    }).toList(growable: false);
  }

  List<Widget> _observationCards() {
    final items = _maps(workspace['observations']);
    if (items.isEmpty) return [_empty(t('noObservationCapabilities'))];
    final cards = <Widget>[];
    for (final entry in items) {
      final code = entry['code']?.toString() ?? '—';
      final section = _map(entry['section']);
      if (section['state'] == 'RESTRICTED') {
        cards.add(_restrictedCard(code, section['reason']?.toString()));
        continue;
      }
      final points = _maps(section['items']);
      cards.add(Card(
        child: ListTile(
          leading: const Icon(Icons.monitor_heart_outlined),
          title: Text(code),
          subtitle: Text(
            points.isEmpty
                ? t('noRecordedMeasurements')
                : '${t('availableItems')}: ${points.length}\n${t('accessBasis')}: ${section['accessBasis'] ?? '—'}',
          ),
          trailing: TextButton(
            onPressed: trendsLoading ? null : _loadTrends,
            child: Text(trendsLoading ? t('loading') : t('loadTrends')),
          ),
        ),
      ));
    }
    if (trends != null) cards.addAll(_trendDetailCards());
    return cards;
  }

  List<Widget> _trendDetailCards() {
    final value = trends ?? const {};
    if (value['error'] != null) {
      return [Card(child: ListTile(leading: const Icon(Icons.error_outline), title: Text(value['error'].toString())))];
    }
    final items = _maps(value['items']);
    if (items.isEmpty) return [_empty(t('noTrends'))];
    return items.map((item) {
      final trend = _map(item['trend']);
      final series = _maps(trend['series']);
      final label = _localized(item['labels'], widget.locale, item['code']?.toString() ?? '');
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(label, style: const TextStyle(fontWeight: FontWeight.w900)),
            const SizedBox(height: 4),
            Text(
              '${t('accessBasis')}: ${item['accessBasis'] ?? '—'} · ${t('automatedDiagnosis')}: ${trend['automatedDiagnosis'] == true ? t('yes') : t('no')}',
              style: const TextStyle(color: Color(0xFF64748B)),
            ),
            const SizedBox(height: 10),
            ...series.map(_seriesSummary),
          ]),
        ),
      );
    }).toList(growable: false);
  }

  Widget _seriesSummary(Map<String, dynamic> row) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Wrap(spacing: 8, runSpacing: 8, children: [
          Chip(label: Text('${t('count')}: ${row['count'] ?? 0}')),
          Chip(label: Text('${t('minimum')}: ${row['minimum'] ?? '—'} ${row['canonicalUnitCode'] ?? ''}')),
          Chip(label: Text('${t('maximum')}: ${row['maximum'] ?? '—'} ${row['canonicalUnitCode'] ?? ''}')),
          Chip(label: Text('${t('average')}: ${row['average'] ?? '—'} ${row['canonicalUnitCode'] ?? ''}')),
        ]),
      );

  List<Widget> _questionnaireCards() {
    final matrix = _map(workspace['capabilityMatrix']);
    final codes = _strings(matrix['questionnaireCodes']);
    if (codes.isEmpty) return [_empty(t('noQuestionnaireCapabilities'))];
    if (questionnaires == null) {
      return [
        Card(
          child: ListTile(
            leading: const Icon(Icons.fact_check_outlined),
            title: Text(codes.join(', ')),
            subtitle: Text(t('questionnaireDetailsLazy')),
            trailing: TextButton(
              onPressed: questionnaireLoading ? null : _loadQuestionnaires,
              child: Text(questionnaireLoading ? t('loading') : t('loadQuestionnaires')),
            ),
          ),
        ),
      ];
    }
    final value = questionnaires!;
    if (value['state'] == 'ERROR') {
      return [Card(child: ListTile(leading: const Icon(Icons.error_outline), title: Text(value['message']?.toString() ?? t('error'))))];
    }
    if (value['state'] == 'RESTRICTED') {
      return [_restrictedCard(t('questionnaires'), value['reason']?.toString())];
    }
    final items = _maps(value['items']);
    if (items.isEmpty) return [_empty(t('noQuestionnaires'))];
    return items
        .map((item) => Card(
              child: ListTile(
                leading: const Icon(Icons.assignment_turned_in_outlined),
                title: Text(_localized(item['labels'], widget.locale, item['code']?.toString() ?? '')),
                subtitle: Text(
                  '${t('status')}: ${item['status'] ?? '—'}\n'
                  '${t('version')}: ${item['questionnaireVersion'] ?? '—'} · ${t('completedAt')}: ${_date(item['completedAt'])}\n'
                  '${t('changedQuestions')}: ${item['changedQuestionCount'] ?? 0}',
                ),
                isThreeLine: true,
              ),
            ))
        .toList(growable: false);
  }

  Widget _workflowCapabilitiesCard() {
    final matrix = _map(workspace['capabilityMatrix']);
    final capabilities = _strings(matrix['workflowCapabilities']);
    if (capabilities.isEmpty) return _empty(t('noWorkflowCapabilities'));
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Wrap(
          spacing: 8,
          runSpacing: 8,
          children: capabilities.map((item) => Chip(label: Text(item))).toList(growable: false),
        ),
      ),
    );
  }

  Widget _restrictedCard(String label, String? reason) {
    final message = switch (reason) {
      'CONSENT_REQUIRED' => t('consentRequired'),
      'CAPABILITY_NOT_GRANTED' => t('capabilityNotGranted'),
      _ => t('restrictedGeneric'),
    };
    return Card(
      child: ListTile(
        leading: const Icon(Icons.lock_outline),
        title: Text(label),
        subtitle: Text(message),
      ),
    );
  }

  String _sectionLabel(String code) => switch (code) {
        'HEALTH_PROFILE' => t('healthProfile'),
        'ALLERGIES' => t('allergies'),
        'CONDITIONS' => t('conditions'),
        'MEDICATIONS' => t('medications'),
        _ => code,
      };

  Widget _empty(String label) => Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Text(label, style: const TextStyle(color: Color(0xFF64748B))),
        ),
      );
}

String otherProviderSnapshotText(CarePointLocale locale, String key) {
  const copy = <CarePointLocale, Map<String, String>>{
    CarePointLocale.en: {
      'button': 'Patient Snapshot', 'title': 'Patient Snapshot', 'refresh': 'Refresh',
      'scopeTitle': 'Capability-bounded snapshot',
      'scopeBody': 'Only information allowed for this provider category, appointment context and active patient consent is shown.',
      'capability': 'Capability enforced', 'patientContext': 'Patient context verified',
      'consent': 'Granular consent enforced', 'noInference': 'No automated clinical inference',
      'careContext': 'Care context', 'clinicalSummary': 'Authorized clinical summary',
      'healthProfile': 'Health profile', 'allergies': 'Allergies', 'conditions': 'Conditions', 'medications': 'Medications',
      'authorizedEmpty': 'Authorized section. No data recorded.', 'availableItems': 'Available items', 'accessBasis': 'Access basis',
      'observations': 'Authorized measurements', 'noClinicalSections': 'No clinical summary section is available.',
      'noObservationCapabilities': 'No observation metric is available for this provider category.',
      'noRecordedMeasurements': 'No measurements recorded.', 'loadTrends': 'Load trends', 'loading': 'Loading…',
      'noTrends': 'No observation trend is available in the current scope.', 'automatedDiagnosis': 'Automated diagnosis',
      'yes': 'Yes', 'no': 'No', 'count': 'Count', 'minimum': 'Min', 'maximum': 'Max', 'average': 'Average',
      'questionnaires': 'Questionnaires', 'questionnaireDetailsLazy': 'Questionnaire details are loaded only when requested.',
      'loadQuestionnaires': 'Load questionnaire details', 'noQuestionnaireCapabilities': 'No questionnaire capability is granted.',
      'noQuestionnaires': 'No questionnaire summary is available in the current capability scope.',
      'status': 'Status', 'version': 'Version', 'completedAt': 'Completed', 'changedQuestions': 'Changed questions',
      'workflowCapabilities': 'Discipline workflow capabilities', 'noWorkflowCapabilities': 'No additional workflow capability is granted.',
      'capabilityNotGranted': 'Not available for this provider category.',
      'consentRequired': 'Patient consent is required for this section.',
      'restrictedGeneric': 'Access to this section is restricted.', 'error': 'Unable to load this section.',
    },
    CarePointLocale.ar: {
      'button': 'ملخص المريض', 'title': 'ملخص المريض', 'refresh': 'تحديث', 'scopeTitle': 'ملخص مقيّد بالصلاحيات',
      'scopeBody': 'تُعرض فقط المعلومات المسموح بها لفئة مقدم الخدمة وسياق الموعد وموافقة المريض النشطة.',
      'capability': 'تطبيق الصلاحيات', 'patientContext': 'تم التحقق من سياق المريض', 'consent': 'تطبيق الموافقة التفصيلية',
      'noInference': 'لا يوجد استنتاج سريري آلي', 'careContext': 'سياق الرعاية', 'clinicalSummary': 'الملخص السريري المصرح',
      'healthProfile': 'الملف الصحي', 'allergies': 'الحساسيات', 'conditions': 'الحالات', 'medications': 'الأدوية',
      'authorizedEmpty': 'القسم مسموح ولا توجد بيانات مسجلة.', 'availableItems': 'العناصر المتاحة', 'accessBasis': 'أساس الوصول',
      'observations': 'القياسات المصرح بها', 'noClinicalSections': 'لا يوجد قسم سريري متاح.',
      'noObservationCapabilities': 'لا توجد قياسات مسموح بها لهذه الفئة.', 'noRecordedMeasurements': 'لا توجد قياسات مسجلة.',
      'loadTrends': 'تحميل الاتجاهات', 'loading': 'جارٍ التحميل…', 'noTrends': 'لا توجد اتجاهات متاحة في النطاق الحالي.',
      'automatedDiagnosis': 'تشخيص آلي', 'yes': 'نعم', 'no': 'لا', 'count': 'العدد', 'minimum': 'الأدنى', 'maximum': 'الأعلى', 'average': 'المتوسط',
      'questionnaires': 'الاستبيانات', 'questionnaireDetailsLazy': 'تُحمّل تفاصيل الاستبيان عند الطلب فقط.',
      'loadQuestionnaires': 'تحميل تفاصيل الاستبيان', 'noQuestionnaireCapabilities': 'لا توجد صلاحية استبيان.',
      'noQuestionnaires': 'لا يوجد ملخص استبيان متاح ضمن النطاق الحالي.', 'status': 'الحالة', 'version': 'الإصدار',
      'completedAt': 'مكتمل', 'changedQuestions': 'الأسئلة المتغيرة', 'workflowCapabilities': 'صلاحيات سير العمل التخصصية',
      'noWorkflowCapabilities': 'لا توجد صلاحيات سير عمل إضافية.', 'capabilityNotGranted': 'غير متاح لفئة مقدم الخدمة هذه.',
      'consentRequired': 'موافقة المريض مطلوبة لهذا القسم.', 'restrictedGeneric': 'الوصول إلى هذا القسم مقيّد.',
      'error': 'تعذر تحميل هذا القسم.',
    },
    CarePointLocale.fr: {
      'button': 'Aperçu patient', 'title': 'Aperçu patient', 'refresh': 'Actualiser', 'scopeTitle': 'Aperçu limité par les capacités',
      'scopeBody': 'Seules les informations autorisées par la catégorie, le contexte du rendez-vous et le consentement actif sont affichées.',
      'capability': 'Capacité appliquée', 'patientContext': 'Contexte patient vérifié', 'consent': 'Consentement granulaire appliqué',
      'noInference': 'Aucune inférence clinique automatisée', 'careContext': 'Contexte de soins', 'clinicalSummary': 'Résumé clinique autorisé',
      'healthProfile': 'Profil de santé', 'allergies': 'Allergies', 'conditions': 'Affections', 'medications': 'Médicaments',
      'authorizedEmpty': 'Section autorisée. Aucune donnée enregistrée.', 'availableItems': 'Éléments disponibles', 'accessBasis': 'Base d’accès',
      'observations': 'Mesures autorisées', 'noClinicalSections': 'Aucune section clinique disponible.',
      'noObservationCapabilities': 'Aucune mesure autorisée pour cette catégorie.', 'noRecordedMeasurements': 'Aucune mesure enregistrée.',
      'loadTrends': 'Charger les tendances', 'loading': 'Chargement…', 'noTrends': 'Aucune tendance disponible dans le périmètre actuel.',
      'automatedDiagnosis': 'Diagnostic automatique', 'yes': 'Oui', 'no': 'Non', 'count': 'Nombre', 'minimum': 'Min', 'maximum': 'Max', 'average': 'Moyenne',
      'questionnaires': 'Questionnaires', 'questionnaireDetailsLazy': 'Les détails sont chargés uniquement sur demande.',
      'loadQuestionnaires': 'Charger les détails du questionnaire', 'noQuestionnaireCapabilities': 'Aucune capacité de questionnaire accordée.',
      'noQuestionnaires': 'Aucun résumé de questionnaire disponible.', 'status': 'Statut', 'version': 'Version', 'completedAt': 'Terminé',
      'changedQuestions': 'Questions modifiées', 'workflowCapabilities': 'Capacités de flux métier',
      'noWorkflowCapabilities': 'Aucune capacité de flux supplémentaire.', 'capabilityNotGranted': 'Non disponible pour cette catégorie de prestataire.',
      'consentRequired': 'Le consentement du patient est requis pour cette section.', 'restrictedGeneric': 'L’accès à cette section est restreint.',
      'error': 'Impossible de charger cette section.',
    },
    CarePointLocale.es: {
      'button': 'Resumen del paciente', 'title': 'Resumen del paciente', 'refresh': 'Actualizar', 'scopeTitle': 'Resumen limitado por capability',
      'scopeBody': 'Sólo se muestra información permitida por la categoría del proveedor, el contexto de la cita y el consentimiento activo.',
      'capability': 'Capability aplicada', 'patientContext': 'Contexto del paciente verificado', 'consent': 'Consentimiento granular aplicado',
      'noInference': 'Sin inferencia clínica automatizada', 'careContext': 'Contexto asistencial', 'clinicalSummary': 'Resumen clínico autorizado',
      'healthProfile': 'Perfil de salud', 'allergies': 'Alergias', 'conditions': 'Condiciones', 'medications': 'Medicamentos',
      'authorizedEmpty': 'Sección autorizada. No hay datos registrados.', 'availableItems': 'Elementos disponibles', 'accessBasis': 'Base de acceso',
      'observations': 'Mediciones autorizadas', 'noClinicalSections': 'No hay secciones clínicas disponibles.',
      'noObservationCapabilities': 'No hay métricas autorizadas para esta categoría.', 'noRecordedMeasurements': 'No hay mediciones registradas.',
      'loadTrends': 'Cargar tendencias', 'loading': 'Cargando…', 'noTrends': 'No hay tendencias disponibles dentro del scope actual.',
      'automatedDiagnosis': 'Diagnóstico automático', 'yes': 'Sí', 'no': 'No', 'count': 'Cantidad', 'minimum': 'Mín', 'maximum': 'Máx', 'average': 'Media',
      'questionnaires': 'Cuestionarios', 'questionnaireDetailsLazy': 'Los detalles se cargan únicamente cuando se solicitan.',
      'loadQuestionnaires': 'Cargar detalles del cuestionario', 'noQuestionnaireCapabilities': 'No hay capability de cuestionario concedida.',
      'noQuestionnaires': 'No hay resumen de cuestionario disponible dentro del scope actual.', 'status': 'Estado', 'version': 'Versión',
      'completedAt': 'Completado', 'changedQuestions': 'Preguntas modificadas', 'workflowCapabilities': 'Capabilities de flujo disciplinar',
      'noWorkflowCapabilities': 'No hay capabilities adicionales de workflow.', 'capabilityNotGranted': 'No disponible para esta categoría de proveedor.',
      'consentRequired': 'Se requiere el consentimiento del paciente para esta sección.', 'restrictedGeneric': 'El acceso a esta sección está restringido.',
      'error': 'No se pudo cargar esta sección.',
    },
  };
  return copy[locale]?[key] ?? copy[CarePointLocale.en]![key] ?? key;
}

Map<String, dynamic> _map(dynamic value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return value.map((key, item) => MapEntry(key.toString(), item));
  return const {};
}

List<Map<String, dynamic>> _maps(dynamic value) {
  if (value is! List) return const [];
  return value.map(_map).toList(growable: false);
}

List<String> _strings(dynamic value) {
  if (value is! List) return const [];
  return value.map((item) => item.toString()).where((item) => item.isNotEmpty).toList(growable: false);
}

String _localized(dynamic value, CarePointLocale locale, String fallback) {
  final map = _map(value);
  final key = switch (locale) {
    CarePointLocale.ar => 'ar',
    CarePointLocale.fr => 'fr',
    CarePointLocale.es => 'es',
    _ => 'en',
  };
  final local = map[key]?.toString().trim() ?? '';
  if (local.isNotEmpty) return local;
  final english = map['en']?.toString().trim() ?? '';
  return english.isNotEmpty ? english : fallback;
}

String _date(dynamic value) {
  final parsed = DateTime.tryParse(value?.toString() ?? '')?.toLocal();
  if (parsed == null) return '—';
  final text = parsed.toString();
  return text.length >= 16 ? text.substring(0, 16) : text;
}
