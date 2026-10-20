import 'package:flutter/material.dart';
import 'carepoint_api.dart';
import 'carepoint_auth.dart';
import 'carepoint_localization.dart';

/// Shared dashboard: authenticated provider-finance API aggregates full ledger.
class ProfessionalHomeLanding extends StatefulWidget {
  const ProfessionalHomeLanding({
    super.key,
    required this.session,
    required this.locale,
    required this.sessionUiController,
    required this.accent,
    required this.child,
    this.dashboardOnly = false,
  });
  final CarePointSession session;
  final CarePointLocale locale;
  final CarePointSessionUiController sessionUiController;
  final Color accent;
  final Widget child;
  /// Render the activity summary as a regular selectable destination without
  /// hijacking the authenticated professional's initial navigation.
  final bool dashboardOnly;
  @override
  State<ProfessionalHomeLanding> createState() => _ProfessionalHomeLandingState();
}

class _ProfessionalHomeLandingState extends State<ProfessionalHomeLanding> {
  bool home = true, loading = true;
  String period = 'month';
  String? error;
  Map<String, dynamic> result = const {};

  String t(String key) => professionalHomeText(widget.locale, key);

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() { loading = true; error = null; });
    try {
      final value = await widget.session.api.providerProfessionalDashboard(period: period);
      if (mounted) setState(() => result = value);
    } catch (e) {
      if (mounted) setState(() => error = professionalHomeErrorText(widget.locale, e));
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  void _backHome() {
    setState(() => home = true);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.sessionUiController.clearNavigation();
    });
    _load();
  }

  @override
  Widget build(BuildContext context) => Directionality(
    textDirection: widget.locale.textDirection,
    child: widget.dashboardOnly || home
        ? _home()
        : Stack(children: [
            Positioned.fill(child: widget.child),
            PositionedDirectional(
              start: 16,
              bottom: 100,
              child: FloatingActionButton.small(
                heroTag: 'professional-home-entry',
                tooltip: t('home'),
                backgroundColor: widget.accent,
                onPressed: _backHome,
                child: const Icon(Icons.home_outlined),
              ),
            ),
          ]),
  );

  Widget _home() => Scaffold(
    body: SafeArea(child: RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 68, 16, 110),
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          Row(children: [
            const Icon(Icons.dashboard_outlined),
            const SizedBox(width: 10),
            Expanded(child: Text(t('home'), style: Theme.of(context).textTheme.headlineSmall)),
            IconButton(onPressed: loading ? null : _load, icon: const Icon(Icons.refresh)),
          ]),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final name in const ['week', 'month', 'year'])
              ChoiceChip(
                key: ValueKey('professional-period-' + name),
                label: Text(t(name)),
                selected: period == name,
                onSelected: loading ? null : (selected) {
                  if (!selected) return;
                  setState(() => period = name);
                  _load();
                },
              ),
          ]),
          const SizedBox(height: 16),
          if (loading) const LinearProgressIndicator(),
          if (error != null)
            Card(child: Padding(padding: const EdgeInsets.all(16),
                child: Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error)))),
          if (!loading && error == null) ...[
            _visitsCard(),
            const SizedBox(height: 12),
            _financeCard(),
            const SizedBox(height: 12),
            Text(t('explainer'), style: Theme.of(context).textTheme.bodySmall),
          ],
          const SizedBox(height: 24),
          if (!widget.dashboardOnly) FilledButton.icon(
            key: const ValueKey('professional-open-workspace'),
            onPressed: () => setState(() => home = false),
            icon: const Icon(Icons.medical_services_outlined),
            label: Text(t('workspace')),
          ),
        ],
      ),
    )),
  );

  Widget _visitsCard() {
    final upcoming = _map(result['upcomingVisits']);
    final modalities = _map(result['completedByModality']);
    return Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(t('visits'), style: Theme.of(context).textTheme.titleLarge),
        _metric(t('completed'), _integer(result['completedVisits']).toString()),
        _metric(t('next7'), _integer(upcoming['next7Days']).toString()),
        _metric(t('next30'), _integer(upcoming['next30Days']).toString()),
        if (modalities.isNotEmpty) const Divider(),
        for (final row in modalities.entries)
          _metric(row.key, _integer(row.value).toString()),
      ],
    )));
  }

  Widget _financeCard() {
    final finances = _map(result['financialsByCurrency']);
    final available = _map(result['availableBalanceMinorByCurrency']);
    final pending = _map(result['pendingPayoutMinorByCurrency']);
    final currencies = {...finances.keys, ...available.keys, ...pending.keys}.toList()..sort();
    if (currencies.isEmpty) return Card(child: Padding(
      padding: const EdgeInsets.all(16), child: Text(t('noFinance'))));
    return Column(children: [
      for (final currency in currencies)
        Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(currency, style: Theme.of(context).textTheme.titleLarge),
            _metric(t('gross'), _amount(_map(finances[currency])['grossSettledMinor'], currency)),
            _metric(t('net'), _amount(_map(finances[currency])['netEarnedMinor'], currency)),
            _metric(t('payout'), _amount(_map(finances[currency])['payoutsPaidMinor'], currency)),
            _metric(t('refund'), _amount(_map(finances[currency])['refundedMinor'], currency)),
            _metric(t('retention'), _map(finances[currency])['platformRetentionPercent'] == null
                ? t('notAvailable') : _map(finances[currency])['platformRetentionPercent'].toString() + '%'),
            const Divider(),
            _metric(t('balance'), _amount(available[currency], currency)),
            _metric(t('pending'), _amount(pending[currency], currency)),
          ],
        ))),
    ]);
  }

  Widget _metric(String label, String value) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 5),
    child: Row(children: [
      Expanded(child: Text(label, maxLines: 2, overflow: TextOverflow.ellipsis)),
      const SizedBox(width: 12),
      Flexible(child: Text(value, textAlign: TextAlign.end,
        style: const TextStyle(fontWeight: FontWeight.bold))),
    ]),
  );

  Map<String, dynamic> _map(dynamic value) => value is Map
      ? value.map((key, item) => MapEntry(key.toString(), item))
      : const {};
  int _integer(dynamic value) => value is num ? value.toInt() : int.tryParse('$value') ?? 0;
  String _amount(dynamic value, String currency) =>
      currency + ' ' + (_integer(value) / 100).toStringAsFixed(2);
}

/// Keep the operational credential gate active; show its specific remediation
/// rather than exposing a generic server error on the professional dashboard.
String professionalHomeErrorText(CarePointLocale locale, Object error) {
  if (error is CarePointApiException &&
      error.statusCode == 403 &&
      error.message.contains('Current verified provider credentials are required for this operation.')) {
    return professionalHomeText(locale, 'credentialRequired');
  }
  return error.toString();
}

String professionalHomeText(CarePointLocale locale, String key) {
  const labels = <CarePointLocale, Map<String, String>>{
    CarePointLocale.en: {
      'credentialRequired':'Professional access is restricted because a required credential is expired, missing, or awaiting verification. Submit updated documents for administrator review. Clinical and financial operations stay blocked until approval.',
      'home':'Home dashboard','workspace':'Open clinical workspace',
      'week':'Last 7 days','month':'Last 30 days','year':'Last 365 days',
      'visits':'Visits','completed':'Completed visits','next7':'Next 7 days','next30':'Next 30 days',
      'gross':'Gross settled revenue','net':'Net settled earnings',
      'payout':'Paid to professional','refund':'Refunded','retention':'CarePoint retained',
      'balance':'Available balance (lifetime)','pending':'Payouts pending',
      'notAvailable':'Not available','noFinance':'No settled financial records',
      'explainer':'Settled ledger data only. Available balance is lifetime; revenue covers the selected period. No fee percentage is invented when no platform-fee posting exists.',
    },
    CarePointLocale.es: {
      'credentialRequired':'El acceso profesional está restringido porque falta una acreditación, ha caducado o está pendiente de verificación. Presenta los documentos actualizados para su revisión por el administrador. Las operaciones clínicas y financieras seguirán bloqueadas hasta su aprobación.',
      'home':'Inicio · Actividad','workspace':'Abrir espacio clínico',
      'week':'Últimos 7 días','month':'Últimos 30 días','year':'Últimos 365 días',
      'visits':'Visitas','completed':'Visitas completadas','next7':'Próximos 7 días','next30':'Próximos 30 días',
      'gross':'Ingresos brutos cobrados','net':'Ingresos netos cobrados',
      'payout':'Dinero recibido de CarePoint','refund':'Reembolsado','retention':'Retenido por CarePoint',
      'balance':'Saldo disponible (histórico)','pending':'Pagos pendientes',
      'notAvailable':'No disponible','noFinance':'Sin datos financieros liquidados',
      'explainer':'Solo movimientos contabilizados. El saldo es histórico; los ingresos corresponden al período elegido. No se inventa la comisión si falta el asiento contable.',
    },
    CarePointLocale.fr: {
      'credentialRequired':'L’accès professionnel est limité car un justificatif requis a expiré, manque ou attend une vérification. Soumettez les documents actualisés à l’administrateur. Les opérations cliniques et financières restent bloquées jusqu’à validation.',
      'home':'Accueil · Activité','workspace':'Ouvrir espace clinique',
      'week':'7 derniers jours','month':'30 derniers jours','year':'365 derniers jours',
      'visits':'Visites','completed':'Visites terminées','next7':'7 prochains jours','next30':'30 prochains jours',
      'gross':'Revenus bruts encaissés','net':'Revenus nets encaissés',
      'payout':'Versements CarePoint reçus','refund':'Remboursements','retention':'Retenue CarePoint',
      'balance':'Solde disponible (cumulé)','pending':'Versements en attente',
      'notAvailable':'Indisponible','noFinance':'Aucune donnée financière réglée',
      'explainer':'Écritures réglées uniquement. Solde cumulé, recettes par période. Aucune commission supposée sans écriture comptable.',
    },
    CarePointLocale.ar: {
      'credentialRequired':'الوصول المهني مقيّد لأن اعتمادًا مطلوبًا منتهي الصلاحية أو مفقود أو قيد التحقق. قدّم المستندات المحدّثة لمراجعة المسؤول. تبقى العمليات السريرية والمالية محظورة حتى الموافقة.',
      'home':'الرئيسية · النشاط','workspace':'فتح مساحة العمل السريري',
      'week':'آخر 7 أيام','month':'آخر 30 يومًا','year':'آخر 365 يومًا',
      'visits':'الزيارات','completed':'الزيارات المكتملة','next7':'الأيام السبعة القادمة','next30':'الأيام الثلاثون القادمة',
      'gross':'إجمالي الإيرادات المحصّلة','net':'صافي الإيرادات المحصّلة',
      'payout':'المبالغ المستلمة من CarePoint','refund':'المبالغ المستردة','retention':'المبالغ المقتطعة لدى CarePoint',
      'balance':'الرصيد المتاح (التراكمي)','pending':'المدفوعات المعلقة',
      'notAvailable':'غير متاح','noFinance':'لا توجد بيانات مالية مسددة',
      'explainer':'تعتمد الأرقام على السجلات المالية المسددة. الرصيد تراكمي والدخل للفترة المحددة. لا تُعرض عمولة تقديرية دون قيد مالي مثبت.',
    },
  };
  return labels[locale]?[key] ?? labels[CarePointLocale.en]?[key] ?? key;
}
