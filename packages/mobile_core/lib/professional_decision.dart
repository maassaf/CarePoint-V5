import 'dart:math';

import 'package:flutter/material.dart';

import 'carepoint_api.dart';
import 'carepoint_localization.dart';

const _professionalDecisionLabels = <CarePointLocale, Map<String, String>>{
  CarePointLocale.en: {
    'pending': 'Awaiting professional decision',
    'accepted': 'Accepted by professional',
    'declined': 'Declined by professional',
    'historical': 'Professional decision not recorded',
    'accept': 'Accept appointment',
    'decline': 'Decline appointment',
    'declineTitle': 'Decline this appointment?',
    'reason': 'Reason for declining',
    'reasonRequired': 'A reason is required.',
    'reasonInvalid': 'Use up to 500 characters without control characters.',
    'confirmDecline': 'Confirm decline',
    'cancel': 'Cancel',
    'error401': 'Your session has expired. Please sign in again.',
    'error403':
        'You are not allowed to decide this appointment. Check your credentials and assignment.',
    'error409':
        'This appointment has changed. Refresh the agenda to see its latest state.',
    'errorOther':
        'The decision could not be saved. Check your connection and try again.',
    'compensationPending': 'Financial compensation pending',
    'compensationFailed': 'Financial compensation requires attention',
    'compensationPartial': 'Financial compensation is partially settled',
    'compensationSucceeded': 'Financial compensation settled',
  },
  CarePointLocale.es: {
    'pending': 'Pendiente de decisión profesional',
    'accepted': 'Aceptada por el profesional',
    'declined': 'Rechazada por el profesional',
    'historical': 'Sin decisión profesional registrada',
    'accept': 'Aceptar cita',
    'decline': 'Rechazar cita',
    'declineTitle': '¿Rechazar esta cita?',
    'reason': 'Motivo del rechazo',
    'reasonRequired': 'Es obligatorio indicar un motivo.',
    'reasonInvalid': 'Utiliza hasta 500 caracteres sin caracteres de control.',
    'confirmDecline': 'Confirmar rechazo',
    'cancel': 'Cancelar',
    'error401': 'Tu sesión ha caducado. Inicia sesión de nuevo.',
    'error403':
        'No tienes permiso para decidir esta cita. Comprueba credenciales y asignación.',
    'error409': 'La cita ha cambiado. Actualiza la agenda para ver su estado.',
    'errorOther':
        'No se pudo guardar la decisión. Comprueba la conexión e inténtalo de nuevo.',
    'compensationPending': 'Compensación financiera pendiente',
    'compensationFailed': 'La compensación financiera requiere revisión',
    'compensationPartial': 'Compensación financiera parcialmente completada',
    'compensationSucceeded': 'Compensación financiera completada',
  },
  CarePointLocale.fr: {
    'pending': 'Décision du professionnel en attente',
    'accepted': 'Accepté par le professionnel',
    'declined': 'Refusé par le professionnel',
    'historical': 'Aucune décision professionnelle enregistrée',
    'accept': 'Accepter le rendez-vous',
    'decline': 'Refuser le rendez-vous',
    'declineTitle': 'Refuser ce rendez-vous ?',
    'reason': 'Motif du refus',
    'reasonRequired': 'Un motif est obligatoire.',
    'reasonInvalid':
        'Utilisez au plus 500 caractères sans caractères de contrôle.',
    'confirmDecline': 'Confirmer le refus',
    'cancel': 'Annuler',
    'error401': 'Votre session a expiré. Veuillez vous reconnecter.',
    'error403':
        'Vous ne pouvez pas décider ce rendez-vous. Vérifiez vos habilitations et votre affectation.',
    'error409':
        'Ce rendez-vous a changé. Actualisez l’agenda pour connaître son état.',
    'errorOther':
        'La décision n’a pas pu être enregistrée. Vérifiez la connexion puis réessayez.',
    'compensationPending': 'Compensation financière en attente',
    'compensationFailed':
        'La compensation financière nécessite une vérification',
    'compensationPartial': 'Compensation financière partiellement effectuée',
    'compensationSucceeded': 'Compensation financière effectuée',
  },
  CarePointLocale.ar: {
    'pending': 'بانتظار قرار مقدم الرعاية',
    'accepted': 'تم قبول الموعد من مقدم الرعاية',
    'declined': 'تم رفض الموعد من مقدم الرعاية',
    'historical': 'لم يُسجَّل قرار مقدم الرعاية',
    'accept': 'قبول الموعد',
    'decline': 'رفض الموعد',
    'declineTitle': 'هل تريد رفض هذا الموعد؟',
    'reason': 'سبب الرفض',
    'reasonRequired': 'يجب إدخال سبب الرفض.',
    'reasonInvalid': 'استخدم حتى 500 حرف دون رموز تحكم.',
    'confirmDecline': 'تأكيد الرفض',
    'cancel': 'إلغاء',
    'error401': 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجددًا.',
    'error403':
        'ليس لديك إذن لاتخاذ قرار بشأن هذا الموعد. تحقق من الاعتماد والتكليف.',
    'error409': 'تغيّر هذا الموعد. حدّث جدول المواعيد للاطلاع على حالته.',
    'errorOther': 'تعذّر حفظ القرار. تحقق من الاتصال وحاول مرة أخرى.',
    'compensationPending': 'التسوية المالية معلّقة',
    'compensationFailed': 'تتطلب التسوية المالية مراجعة',
    'compensationPartial': 'اكتملت التسوية المالية جزئيًا',
    'compensationSucceeded': 'اكتملت التسوية المالية',
  },
};

String professionalDecisionText(CarePointLocale locale, String key) =>
    _professionalDecisionLabels[locale]?[key] ??
    _professionalDecisionLabels[CarePointLocale.en]?[key] ??
    key;

String professionalDecisionError(CarePointLocale locale, Object error) {
  final code = error is CarePointApiException ? error.statusCode : null;
  return professionalDecisionText(
      locale,
      switch (code) {
        401 => 'error401',
        403 => 'error403',
        409 => 'error409',
        _ => 'errorOther',
      });
}

typedef ProfessionalDecisionSubmit = Future<void> Function(String appointmentId,
    String decision, String? reason, String idempotencyKey);

/// Used by both the Doctor and Other Provider agendas. The server, never the
/// widget, decides whether this authenticated professional owns the visit.
class ProfessionalDecisionPanel extends StatefulWidget {
  const ProfessionalDecisionPanel({
    super.key,
    required this.appointment,
    required this.locale,
    required this.onSubmit,
  });

  final Map<String, dynamic> appointment;
  final CarePointLocale locale;
  final ProfessionalDecisionSubmit onSubmit;

  @override
  State<ProfessionalDecisionPanel> createState() =>
      _ProfessionalDecisionPanelState();
}

class _ProfessionalDecisionPanelState extends State<ProfessionalDecisionPanel> {
  bool _busy = false;
  String? _error;
  final _keys = <String, String>{};

  String get _id => widget.appointment['id']?.toString() ?? '';
  String get _state =>
      widget.appointment['professionalDecisionStatus']?.toString() ?? '';
  bool get _canDecide =>
      _state == 'PENDING' &&
      _id.isNotEmpty &&
      (widget.appointment['status'] == 'REQUESTED' ||
          widget.appointment['status'] == 'CONFIRMED');
  String t(String key) => professionalDecisionText(widget.locale, key);

  String _keyFor(String decision, String? reason) {
    final payload = '$decision\u0000${reason ?? ''}';
    return _keys.putIfAbsent(
        payload,
        () =>
            'mobile-${DateTime.now().microsecondsSinceEpoch}-${Random.secure().nextInt(0x7fffffff)}');
  }

  Future<void> _submit(String decision, [String? reason]) async {
    if (_busy || !_canDecide) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (decision == 'DECLINED') {
        reason = await _askReason();
        if (reason == null || !mounted) return;
      }
      await widget.onSubmit(_id, decision, reason, _keyFor(decision, reason));
    } catch (error) {
      if (mounted)
        setState(
            () => _error = professionalDecisionError(widget.locale, error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<String?> _askReason() async {
    var reason = '';
    final formKey = GlobalKey<FormState>();
    return showDialog<String>(
      context: context,
      builder: (dialogContext) => Directionality(
        textDirection: widget.locale.textDirection,
        child: AlertDialog(
          title: Text(t('declineTitle')),
          content: Form(
            key: formKey,
            child: TextFormField(
              key: const ValueKey('professional-decision-reason'),
              autofocus: true,
              maxLength: 500,
              maxLines: 3,
              decoration: InputDecoration(labelText: t('reason')),
              onChanged: (value) => reason = value,
              validator: (value) {
                final normalized = (value ?? '').trim();
                if (normalized.isEmpty) return t('reasonRequired');
                if (normalized.length > 500 ||
                    RegExp(r'[\x00-\x1f\x7f]').hasMatch(normalized)) {
                  return t('reasonInvalid');
                }
                return null;
              },
            ),
          ),
          actions: [
            TextButton(
              key: const ValueKey('professional-cancel-decline'),
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: Text(t('cancel')),
            ),
            FilledButton(
              key: const ValueKey('professional-confirm-decline'),
              onPressed: () {
                if (formKey.currentState?.validate() == true) {
                  Navigator.of(dialogContext).pop(reason.trim());
                }
              },
              child: Text(t('confirmDecline')),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final compensation =
        widget.appointment['compensationStatus']?.toString().toLowerCase();
    final compensationLabel = switch (compensation) {
      'pending' => 'compensationPending',
      'failed' => 'compensationFailed',
      'partial' => 'compensationPartial',
      'succeeded' => 'compensationSucceeded',
      _ => null,
    };
    final stateLabel = switch (_state) {
      'PENDING' => 'pending',
      'ACCEPTED' => 'accepted',
      'DECLINED' => 'declined',
      _ => 'historical',
    };
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 4, 14, 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Semantics(
          label: t(stateLabel),
          child: Chip(
            key: ValueKey('professional-decision-status-$_id'),
            label: Text(t(stateLabel)),
          ),
        ),
        if (compensationLabel != null) Text(t(compensationLabel)),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Text(_error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error)),
          ),
        if (_canDecide)
          Wrap(spacing: 8, runSpacing: 8, children: [
            OutlinedButton.icon(
              key: ValueKey('professional-accept-$_id'),
              onPressed: _busy ? null : () => _submit('ACCEPTED'),
              icon: const Icon(Icons.check_circle_outline),
              label: Text(t('accept')),
            ),
            OutlinedButton.icon(
              key: ValueKey('professional-decline-$_id'),
              onPressed: _busy ? null : () => _submit('DECLINED'),
              icon: const Icon(Icons.cancel_outlined),
              label: Text(t('decline')),
            ),
          ]),
      ]),
    );
  }
}
