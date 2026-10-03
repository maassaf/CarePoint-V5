import 'package:flutter/material.dart';

import 'carepoint_api.dart';
import 'carepoint_localization.dart';

class TransportJobOperationsPage extends StatefulWidget {
  const TransportJobOperationsPage({
    super.key,
    required this.session,
    required this.locale,
    required this.accent,
    required this.request,
    required this.onOpenResources,
    required this.onOpenTracking,
    required this.onRecalculateEta,
    required this.onChangeDestination,
    required this.onIncidents,
    required this.onHandoff,
    required this.onAdvance,
  });

  final CarePointSession session;
  final CarePointLocale locale;
  final Color accent;
  final Map<String, dynamic> request;
  final Future<void> Function() onOpenResources;
  final Future<void> Function() onOpenTracking;
  final Future<void> Function() onRecalculateEta;
  final Future<void> Function() onChangeDestination;
  final Future<void> Function() onIncidents;
  final Future<void> Function(String currentStatus) onHandoff;
  final Future<void> Function(String nextStatus) onAdvance;

  @override
  State<TransportJobOperationsPage> createState() => _TransportJobOperationsPageState();
}

class _TransportJobOperationsPageState extends State<TransportJobOperationsPage> {
  static const _lifecycle = ['ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'TRANSPORTING', 'COMPLETED'];
  static const _routeReasons = ['TRAFFIC', 'DIVERSION', 'ROAD_CLOSURE', 'WEATHER', 'FACILITY_DELAY', 'OPERATIONAL_UPDATE'];

  bool loading = true;
  bool mutating = false;
  String? error;
  Map<String, dynamic> advanced = const {};

  String get requestId => widget.request['id']?.toString() ?? '';
  String t(String key) => transportJobText(widget.locale, key);

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (requestId.isEmpty) {
      setState(() {
        loading = false;
        error = t('missingRequest');
      });
      return;
    }
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final value = await widget.session.api.providerTransportAdvancedLifecycle(requestId);
      if (mounted) setState(() => advanced = value);
    } catch (value) {
      if (mounted) setState(() => error = value.toString());
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  String get status => advanced['lifecycleStatus']?.toString() ?? widget.request['status']?.toString() ?? '';
  String get mode => widget.request['mode']?.toString() ?? '';
  bool get active => const {'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'TRANSPORTING'}.contains(status);
  bool get trackingAllowed => const {'EN_ROUTE', 'ARRIVED', 'TRANSPORTING'}.contains(status);
  bool get equipmentAllowed => const {'ASSIGNED', 'EN_ROUTE', 'ARRIVED'}.contains(status);
  bool get handoffAllowed => status == 'TRANSPORTING' || status == 'COMPLETED';
  bool get routeAllowed => active && mode == 'GROUND';

  String? get nextStatus => switch (status) {
        'ASSIGNED' => 'EN_ROUTE',
        'EN_ROUTE' => 'ARRIVED',
        'ARRIVED' => 'TRANSPORTING',
        'TRANSPORTING' => 'COMPLETED',
        _ => null,
      };

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text(t('title')),
          actions: [
            IconButton(
              onPressed: mutating ? null : _load,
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
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        Text(error!, textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        OutlinedButton(onPressed: _load, child: Text(t('retry'))),
                      ]),
                    ),
                  )
                : RefreshIndicator(
                    onRefresh: _load,
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(12, 12, 12, 32),
                      children: [
                        _statusCard(),
                        const SizedBox(height: 12),
                        _progressCard(),
                        const SizedBox(height: 12),
                        _readinessCard(),
                        const SizedBox(height: 12),
                        _routeCard(),
                        const SizedBox(height: 12),
                        _privacyCard(),
                        const SizedBox(height: 18),
                        _secondaryActions(),
                        if (nextStatus != null) ...[
                          const SizedBox(height: 18),
                          FilledButton.icon(
                            key: const ValueKey('transport-job-primary-action'),
                            onPressed: mutating ? null : _advance,
                            icon: const Icon(Icons.navigate_next_outlined),
                            label: Text('${t('advanceTo')} $nextStatus'),
                          ),
                        ],
                      ],
                    ),
                  ),
      );

  Widget _statusCard() => Card(
        child: ListTile(
          leading: CircleAvatar(
            backgroundColor: widget.accent.withValues(alpha: .14),
            child: Icon(Icons.local_shipping_outlined, color: widget.accent),
          ),
          title: Text('${t('status')}: $status', style: const TextStyle(fontWeight: FontWeight.w900)),
          subtitle: Text([
            '${t('mode')}: ${mode.isEmpty ? '—' : mode}',
            '${t('eta')}: ${advanced['etaMinutes'] ?? '—'}',
          ].join('\n')),
          isThreeLine: true,
        ),
      );

  Widget _progressCard() {
    final currentIndex = _lifecycle.indexOf(status);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(t('progress'), style: const TextStyle(fontWeight: FontWeight.w900)),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: _lifecycle.asMap().entries.map((entry) {
              final reached = currentIndex >= 0 && entry.key <= currentIndex;
              final current = entry.value == status;
              return Chip(
                avatar: Icon(
                  current ? Icons.radio_button_checked : reached ? Icons.check_circle_outline : Icons.radio_button_unchecked,
                  size: 18,
                ),
                label: Text(entry.value),
              );
            }).toList(growable: false),
          ),
          const SizedBox(height: 8),
          Text(t('stepperNotice'), style: const TextStyle(color: Color(0xFF64748B))),
        ]),
      ),
    );
  }

  Widget _readinessCard() {
    final requiredEquipment = _strings(advanced['requiredEquipment']);
    final checks = _maps(advanced['equipmentChecks']);
    final latest = checks.isEmpty ? const <String, dynamic>{} : checks.first;
    final latestStatus = latest['status']?.toString();
    final missing = _strings(latest['missingEquipment']);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            const Icon(Icons.health_and_safety_outlined),
            const SizedBox(width: 8),
            Expanded(child: Text(t('readiness'), style: const TextStyle(fontWeight: FontWeight.w900))),
          ]),
          const SizedBox(height: 8),
          Text('${t('crewRevision')}: ${advanced['currentCrewAssignmentRevision'] ?? '—'}'),
          Text('${t('requiredEquipment')}: ${requiredEquipment.isEmpty ? t('none') : requiredEquipment.join(', ')}'),
          Text('${t('equipmentReadiness')}: ${latestStatus ?? (advanced['equipmentCheckRequired'] == true ? t('notChecked') : t('notRequired'))}'),
          if (missing.isNotEmpty) Text('${t('missingEquipment')}: ${missing.join(', ')}'),
          if (advanced['equipmentCheckRequired'] == true && equipmentAllowed) ...[
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: mutating ? null : _equipmentCheck,
              icon: const Icon(Icons.fact_check_outlined),
              label: Text(t('recordEquipmentCheck')),
            ),
          ],
        ]),
      ),
    );
  }

  Widget _routeCard() {
    final revisions = _maps(advanced['routeRevisions']);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            const Icon(Icons.route_outlined),
            const SizedBox(width: 8),
            Expanded(child: Text(t('route'), style: const TextStyle(fontWeight: FontWeight.w900))),
          ]),
          const SizedBox(height: 8),
          Text(revisions.isEmpty ? t('noRouteRevisions') : '${t('routeRevisions')}: ${revisions.length}'),
          if (revisions.isNotEmpty)
            ...revisions.take(3).map((item) => Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    '#${item['revision'] ?? '—'} · ${item['reasonCode'] ?? '—'} · ETA ${item['etaMinutes'] ?? '—'}',
                    style: const TextStyle(color: Color(0xFF64748B)),
                  ),
                )),
          if (routeAllowed) ...[
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: mutating ? null : _routeRevision,
              icon: const Icon(Icons.edit_road_outlined),
              label: Text(t('recordRouteRevision')),
            ),
          ],
        ]),
      ),
    );
  }

  Widget _privacyCard() {
    final privacy = _map(advanced['privacyBoundary']);
    final safe = privacy['patientIdentityReturned'] == false &&
        privacy['pickupCoordinatesReturned'] == false &&
        privacy['destinationCoordinatesReturned'] == false &&
        privacy['addressesReturned'] == false &&
        privacy['callbackPhoneReturned'] == false;
    return Card(
      child: ListTile(
        leading: Icon(safe ? Icons.privacy_tip_outlined : Icons.warning_amber_outlined),
        title: Text(t('privacyBoundary')),
        subtitle: Text(safe ? t('privacySafe') : t('privacyUnexpected')),
      ),
    );
  }

  Widget _secondaryActions() => Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(t('operations'), style: const TextStyle(fontWeight: FontWeight.w900)),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: mutating ? null : () => _after(widget.onOpenResources),
              icon: const Icon(Icons.groups_2_outlined),
              label: Text(t('crewUnit')),
            ),
            if (trackingAllowed)
              OutlinedButton.icon(
                onPressed: mutating ? null : () => _after(widget.onOpenTracking),
                icon: const Icon(Icons.my_location_outlined),
                label: Text(t('tracking')),
              ),
            if (routeAllowed) ...[
              OutlinedButton.icon(
                onPressed: mutating ? null : () => _after(widget.onRecalculateEta),
                icon: const Icon(Icons.timer_outlined),
                label: Text(t('recalculateEta')),
              ),
              OutlinedButton.icon(
                onPressed: mutating ? null : () => _after(widget.onChangeDestination),
                icon: const Icon(Icons.edit_location_alt_outlined),
                label: Text(t('changeDestination')),
              ),
            ],
            if (active)
              OutlinedButton.icon(
                onPressed: mutating ? null : () => _after(widget.onIncidents),
                icon: const Icon(Icons.report_problem_outlined),
                label: Text(t('incidents')),
              ),
            if (handoffAllowed)
              OutlinedButton.icon(
                onPressed: mutating ? null : () => _after(() => widget.onHandoff(status)),
                icon: const Icon(Icons.how_to_reg_outlined),
                label: Text(t('handoff')),
              ),
          ]),
        ),
      );

  Future<void> _after(Future<void> Function() action) async {
    await action();
    if (mounted) await _load();
  }

  Future<void> _advance() async {
    final next = nextStatus;
    if (next == null) return;
    setState(() => mutating = true);
    try {
      await widget.onAdvance(next);
      if (mounted) await _load();
    } finally {
      if (mounted) setState(() => mutating = false);
    }
  }

  Future<void> _equipmentCheck() async {
    final required = _strings(advanced['requiredEquipment']);
    final selected = <String>{...required};
    final accepted = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setLocal) => AlertDialog(
          title: Text(t('equipmentCheck')),
          content: required.isEmpty
              ? Text(t('notRequired'))
              : Column(
                  mainAxisSize: MainAxisSize.min,
                  children: required
                      .map((item) => CheckboxListTile(
                            value: selected.contains(item),
                            title: Text(item),
                            onChanged: (value) => setLocal(() {
                              if (value == true) {
                                selected.add(item);
                              } else {
                                selected.remove(item);
                              }
                            }),
                          ))
                      .toList(growable: false),
                ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: Text(t('cancel'))),
            FilledButton(onPressed: () => Navigator.pop(dialogContext, true), child: Text(t('save'))),
          ],
        ),
      ),
    );
    if (accepted != true) return;
    setState(() => mutating = true);
    try {
      await widget.session.api.recordProviderTransportEquipmentCheck(
        requestId,
        confirmedEquipment: selected.toList(growable: false)..sort(),
        idempotencyKey: 'equipment-$requestId-${DateTime.now().microsecondsSinceEpoch}',
      );
      if (mounted) await _load();
    } catch (value) {
      if (mounted) _showError(value);
    } finally {
      if (mounted) setState(() => mutating = false);
    }
  }

  Future<void> _routeRevision() async {
    final eta = TextEditingController(text: advanced['etaMinutes']?.toString() ?? '');
    String reason = _routeReasons.first;
    final accepted = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setLocal) => AlertDialog(
          title: Text(t('routeRevision')),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            DropdownButtonFormField<String>(
              initialValue: reason,
              decoration: InputDecoration(labelText: t('reason'), border: const OutlineInputBorder()),
              items: _routeReasons.map((item) => DropdownMenuItem(value: item, child: Text(item))).toList(growable: false),
              onChanged: (value) => setLocal(() => reason = value ?? reason),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: eta,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(labelText: t('etaMinutes'), border: const OutlineInputBorder()),
            ),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: Text(t('cancel'))),
            FilledButton(onPressed: () => Navigator.pop(dialogContext, true), child: Text(t('save'))),
          ],
        ),
      ),
    );
    final etaMinutes = int.tryParse(eta.text.trim());
    eta.dispose();
    if (accepted != true) return;
    setState(() => mutating = true);
    try {
      await widget.session.api.recordProviderTransportRouteRevision(
        requestId,
        etaMinutes: etaMinutes,
        reasonCode: reason,
        idempotencyKey: 'route-$requestId-${DateTime.now().microsecondsSinceEpoch}',
      );
      if (mounted) await _load();
    } catch (value) {
      if (mounted) _showError(value);
    } finally {
      if (mounted) setState(() => mutating = false);
    }
  }

  void _showError(Object value) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(value.toString())));
  }
}

String transportJobText(CarePointLocale locale, String key) {
  const copy = <CarePointLocale, Map<String, String>>{
    CarePointLocale.en: {
      'title': 'Job operations', 'refresh': 'Refresh', 'retry': 'Retry', 'missingRequest': 'Transport request is missing.',
      'status': 'Status', 'mode': 'Mode', 'eta': 'ETA', 'progress': 'Transport progress',
      'stepperNotice': 'Progress is informational. The server remains authoritative for every status transition.',
      'readiness': 'Resource readiness', 'crewRevision': 'Crew assignment revision', 'requiredEquipment': 'Required equipment',
      'equipmentReadiness': 'Equipment readiness', 'missingEquipment': 'Missing equipment', 'none': 'None',
      'notChecked': 'NOT CHECKED', 'notRequired': 'Not required', 'recordEquipmentCheck': 'Record equipment check',
      'route': 'Route and ETA', 'noRouteRevisions': 'No route revisions recorded.', 'routeRevisions': 'Route revisions',
      'recordRouteRevision': 'Record route revision', 'privacyBoundary': 'Privacy boundary',
      'privacySafe': 'Advanced lifecycle data excludes patient identity, route coordinates, addresses and callback phone.',
      'privacyUnexpected': 'Unexpected privacy projection. Refresh or contact operations.', 'operations': 'Operational actions',
      'crewUnit': 'Crew & unit', 'tracking': 'Vehicle tracking', 'recalculateEta': 'Recalculate ETA',
      'changeDestination': 'Change destination', 'incidents': 'Incidents', 'handoff': 'Destination handoff',
      'advanceTo': 'Advance to', 'equipmentCheck': 'Equipment check', 'routeRevision': 'Route revision',
      'reason': 'Reason', 'etaMinutes': 'ETA minutes', 'cancel': 'Cancel', 'save': 'Save',
    },
    CarePointLocale.ar: {
      'title': 'عمليات المهمة', 'refresh': 'تحديث', 'retry': 'إعادة المحاولة', 'missingRequest': 'طلب النقل غير موجود.',
      'status': 'الحالة', 'mode': 'النمط', 'eta': 'الوقت المتوقع', 'progress': 'تقدم النقل',
      'stepperNotice': 'المؤشر توضيحي فقط. الخادم هو المرجع النهائي لكل انتقال حالة.',
      'readiness': 'جاهزية الموارد', 'crewRevision': 'مراجعة تعيين الطاقم', 'requiredEquipment': 'المعدات المطلوبة',
      'equipmentReadiness': 'جاهزية المعدات', 'missingEquipment': 'المعدات الناقصة', 'none': 'لا يوجد',
      'notChecked': 'لم يتم الفحص', 'notRequired': 'غير مطلوب', 'recordEquipmentCheck': 'تسجيل فحص المعدات',
      'route': 'المسار والوقت المتوقع', 'noRouteRevisions': 'لا توجد مراجعات للمسار.', 'routeRevisions': 'مراجعات المسار',
      'recordRouteRevision': 'تسجيل مراجعة للمسار', 'privacyBoundary': 'حدود الخصوصية',
      'privacySafe': 'بيانات دورة النقل المتقدمة تستبعد هوية المريض والإحداثيات والعناوين ورقم الاتصال.',
      'privacyUnexpected': 'إسقاط خصوصية غير متوقع.', 'operations': 'الإجراءات التشغيلية', 'crewUnit': 'الطاقم والوحدة',
      'tracking': 'تتبع المركبة', 'recalculateEta': 'إعادة حساب الوقت المتوقع', 'changeDestination': 'تغيير الوجهة',
      'incidents': 'الحوادث', 'handoff': 'تسليم الوجهة', 'advanceTo': 'التقدم إلى', 'equipmentCheck': 'فحص المعدات',
      'routeRevision': 'مراجعة المسار', 'reason': 'السبب', 'etaMinutes': 'دقائق الوقت المتوقع', 'cancel': 'إلغاء', 'save': 'حفظ',
    },
    CarePointLocale.fr: {
      'title': 'Opérations du transport', 'refresh': 'Actualiser', 'retry': 'Réessayer', 'missingRequest': 'Demande de transport manquante.',
      'status': 'Statut', 'mode': 'Mode', 'eta': 'ETA', 'progress': 'Progression du transport',
      'stepperNotice': 'La progression est informative. Le serveur reste l’autorité pour chaque transition.',
      'readiness': 'Préparation des ressources', 'crewRevision': 'Révision équipage', 'requiredEquipment': 'Équipement requis',
      'equipmentReadiness': 'Préparation équipement', 'missingEquipment': 'Équipement manquant', 'none': 'Aucun',
      'notChecked': 'NON VÉRIFIÉ', 'notRequired': 'Non requis', 'recordEquipmentCheck': 'Enregistrer le contrôle équipement',
      'route': 'Itinéraire et ETA', 'noRouteRevisions': 'Aucune révision d’itinéraire.', 'routeRevisions': 'Révisions itinéraire',
      'recordRouteRevision': 'Enregistrer une révision', 'privacyBoundary': 'Limite de confidentialité',
      'privacySafe': 'Le cycle avancé exclut identité patient, coordonnées, adresses et téléphone.',
      'privacyUnexpected': 'Projection de confidentialité inattendue.', 'operations': 'Actions opérationnelles',
      'crewUnit': 'Équipage et unité', 'tracking': 'Suivi véhicule', 'recalculateEta': 'Recalculer ETA',
      'changeDestination': 'Changer destination', 'incidents': 'Incidents', 'handoff': 'Remise à destination',
      'advanceTo': 'Avancer vers', 'equipmentCheck': 'Contrôle équipement', 'routeRevision': 'Révision itinéraire',
      'reason': 'Motif', 'etaMinutes': 'Minutes ETA', 'cancel': 'Annuler', 'save': 'Enregistrer',
    },
    CarePointLocale.es: {
      'title': 'Operaciones del traslado', 'refresh': 'Actualizar', 'retry': 'Reintentar', 'missingRequest': 'Falta la solicitud de transporte.',
      'status': 'Estado', 'mode': 'Modo', 'eta': 'ETA', 'progress': 'Progreso del transporte',
      'stepperNotice': 'El progreso es informativo. El servidor sigue siendo la autoridad para cada transición.',
      'readiness': 'Preparación de recursos', 'crewRevision': 'Revisión de asignación', 'requiredEquipment': 'Equipo requerido',
      'equipmentReadiness': 'Preparación del equipo', 'missingEquipment': 'Equipo faltante', 'none': 'Ninguno',
      'notChecked': 'SIN COMPROBAR', 'notRequired': 'No requerido', 'recordEquipmentCheck': 'Registrar comprobación del equipo',
      'route': 'Ruta y ETA', 'noRouteRevisions': 'No hay revisiones de ruta.', 'routeRevisions': 'Revisiones de ruta',
      'recordRouteRevision': 'Registrar revisión de ruta', 'privacyBoundary': 'Límite de privacidad',
      'privacySafe': 'El ciclo avanzado excluye identidad del paciente, coordenadas, direcciones y teléfono.',
      'privacyUnexpected': 'Proyección de privacidad inesperada.', 'operations': 'Acciones operativas',
      'crewUnit': 'Tripulación y unidad', 'tracking': 'Seguimiento del vehículo', 'recalculateEta': 'Recalcular ETA',
      'changeDestination': 'Cambiar destino', 'incidents': 'Incidentes', 'handoff': 'Entrega en destino',
      'advanceTo': 'Avanzar a', 'equipmentCheck': 'Comprobación del equipo', 'routeRevision': 'Revisión de ruta',
      'reason': 'Motivo', 'etaMinutes': 'Minutos ETA', 'cancel': 'Cancelar', 'save': 'Guardar',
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
