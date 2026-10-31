import 'package:flutter/material.dart';

import 'carepoint_localization.dart';
import 'professional_decision.dart';

/// Human-facing patient labels. Server reason codes are never displayed raw.
const _labels = <CarePointLocale, Map<String, String>>{
  CarePointLocale.en: {
    'pending': 'Awaiting professional acceptance',
    'cleared': 'Financially cleared',
    'notCleared': 'Awaiting financial clearance',
    'unknownFinance': 'Financial clearance not available',
    'startUnavailable': 'Start care unavailable',
    'prepareVideo': 'Prepare telemedicine',
    'unknownReason': 'Care cannot start yet. Refresh for the latest status.',
    'PROFESSIONAL_NOT_ACCEPTED':
        'Awaiting professional acceptance before care can start.',
    'PROFESSIONAL_ACCEPTANCE_PENDING':
        'Awaiting professional acceptance before care can start.',
    'PROFESSIONAL_DECLINED':
        'This appointment was declined by the professional.',
    'APPOINTMENT_NOT_CONFIRMED':
        'The appointment must be confirmed before care can start.',
    'FINANCIAL_CLEARANCE_REQUIRED':
        'Financial clearance is required before care can start.',
    'FINANCIAL_CLEARANCE_UNVERIFIED':
        'Financial clearance has not been verified.',
    'PAYMENT_REQUIRED':
        'Financial clearance is required before care can start.',
    'MODALITY_REQUIREMENTS_UNVERIFIED':
        'Care preparation still needs verification.',
    'ACTION_INVALID': 'This care-start action is unavailable.',
    'CONSENT_REQUIRED': 'Consent is required before care can start.',
    'READINESS_REQUIRED':
        'Both participants must complete telemedicine readiness.',
    'TELEHEALTH_SESSION_NOT_READY': 'Telemedicine preparation is not complete.',
    'SESSION_NOT_ACTIVE': 'This telemedicine session is no longer active.',
    'WINDOW_NOT_OPEN': 'The telemedicine appointment window has not opened.',
    'WINDOW_CLOSED': 'The telemedicine appointment window has closed.',
    'CLINIC_WINDOW_NOT_OPEN': 'The clinic appointment window has not opened.',
    'CLINIC_WINDOW_CLOSED': 'The clinic appointment window has closed.',
    'HOME_WINDOW_NOT_OPEN': 'The home visit window has not opened.',
    'HOME_WINDOW_CLOSED': 'The home visit window has closed.',
    'VISIT_CONTEXT_UNVERIFIED':
        'The home visit location and contact must be verified.',
    'MODALITY_MISMATCH': 'The care modality needs to be verified.',
    'MODALITY_GATE_NOT_CONNECTED': 'This care-start pathway is not available.',
  },
  CarePointLocale.es: {
    'pending': 'Pendiente de aceptación profesional',
    'cleared': 'Autorización financiera confirmada',
    'notCleared': 'Pendiente de autorización financiera',
    'unknownFinance': 'Autorización financiera no disponible',
    'startUnavailable': 'Inicio asistencial no disponible',
    'prepareVideo': 'Preparar teleconsulta',
    'unknownReason':
        'La atención todavía no puede comenzar. Actualiza el estado.',
    'PROFESSIONAL_NOT_ACCEPTED':
        'Pendiente de aceptación profesional para iniciar la atención.',
    'PROFESSIONAL_ACCEPTANCE_PENDING':
        'Pendiente de aceptación profesional para iniciar la atención.',
    'PROFESSIONAL_DECLINED': 'El profesional ha rechazado esta cita.',
    'APPOINTMENT_NOT_CONFIRMED':
        'Es necesario confirmar la cita antes de iniciar la atención.',
    'FINANCIAL_CLEARANCE_REQUIRED':
        'Se requiere autorización financiera antes de iniciar la atención.',
    'FINANCIAL_CLEARANCE_UNVERIFIED':
        'Todavía no se ha verificado la autorización financiera.',
    'PAYMENT_REQUIRED':
        'Se requiere autorización financiera antes de iniciar la atención.',
    'MODALITY_REQUIREMENTS_UNVERIFIED':
        'La preparación asistencial todavía requiere verificación.',
    'ACTION_INVALID': 'Esta acción de inicio asistencial no está disponible.',
    'CONSENT_REQUIRED':
        'Es necesario aceptar el consentimiento antes de iniciar la atención.',
    'READINESS_REQUIRED':
        'Ambos participantes deben completar la preparación para teleconsulta.',
    'TELEHEALTH_SESSION_NOT_READY':
        'La preparación de teleconsulta aún no ha terminado.',
    'SESSION_NOT_ACTIVE': 'Esta sesión de teleconsulta ya no está activa.',
    'WINDOW_NOT_OPEN':
        'Todavía no se ha abierto el horario de la teleconsulta.',
    'WINDOW_CLOSED': 'Ha terminado el horario de la teleconsulta.',
    'CLINIC_WINDOW_NOT_OPEN':
        'Todavía no se ha abierto el horario de la visita en clínica.',
    'CLINIC_WINDOW_CLOSED': 'Ha terminado el horario de la visita en clínica.',
    'HOME_WINDOW_NOT_OPEN':
        'Todavía no se ha abierto el horario de la visita domiciliaria.',
    'HOME_WINDOW_CLOSED': 'Ha terminado el horario de la visita domiciliaria.',
    'VISIT_CONTEXT_UNVERIFIED':
        'Hay que verificar la ubicación y el contacto de la visita domiciliaria.',
    'MODALITY_MISMATCH': 'Es necesario comprobar la modalidad asistencial.',
    'MODALITY_GATE_NOT_CONNECTED':
        'Esta vía de inicio asistencial no está disponible.',
  },
  CarePointLocale.fr: {
    'pending': 'En attente d’acceptation du professionnel',
    'cleared': 'Autorisation financière confirmée',
    'notCleared': 'Autorisation financière en attente',
    'unknownFinance': 'Autorisation financière indisponible',
    'startUnavailable': 'Début des soins indisponible',
    'prepareVideo': 'Préparer la téléconsultation',
    'unknownReason':
        'Les soins ne peuvent pas encore commencer. Actualisez le statut.',
    'PROFESSIONAL_NOT_ACCEPTED':
        'L’acceptation du professionnel est nécessaire avant les soins.',
    'PROFESSIONAL_ACCEPTANCE_PENDING':
        'L’acceptation du professionnel est nécessaire avant les soins.',
    'PROFESSIONAL_DECLINED': 'Le professionnel a refusé ce rendez-vous.',
    'APPOINTMENT_NOT_CONFIRMED':
        'Le rendez-vous doit être confirmé avant les soins.',
    'FINANCIAL_CLEARANCE_REQUIRED':
        'Une autorisation financière est nécessaire avant les soins.',
    'FINANCIAL_CLEARANCE_UNVERIFIED':
        'L’autorisation financière n’est pas encore vérifiée.',
    'PAYMENT_REQUIRED':
        'Une autorisation financière est nécessaire avant les soins.',
    'MODALITY_REQUIREMENTS_UNVERIFIED':
        'La préparation des soins doit encore être vérifiée.',
    'ACTION_INVALID': 'Cette action de début des soins est indisponible.',
    'CONSENT_REQUIRED': 'Le consentement est nécessaire avant les soins.',
    'READINESS_REQUIRED':
        'Les deux participants doivent achever la préparation à la téléconsultation.',
    'TELEHEALTH_SESSION_NOT_READY':
        'La préparation à la téléconsultation est incomplète.',
    'SESSION_NOT_ACTIVE':
        'Cette session de téléconsultation n’est plus active.',
    'WINDOW_NOT_OPEN':
        'La plage horaire de téléconsultation n’est pas encore ouverte.',
    'WINDOW_CLOSED': 'La plage horaire de téléconsultation est terminée.',
    'CLINIC_WINDOW_NOT_OPEN':
        'La plage horaire en clinique n’est pas encore ouverte.',
    'CLINIC_WINDOW_CLOSED': 'La plage horaire en clinique est terminée.',
    'HOME_WINDOW_NOT_OPEN':
        'La plage horaire de visite à domicile n’est pas encore ouverte.',
    'HOME_WINDOW_CLOSED': 'La plage horaire de visite à domicile est terminée.',
    'VISIT_CONTEXT_UNVERIFIED':
        'L’adresse et le contact à domicile doivent être vérifiés.',
    'MODALITY_MISMATCH': 'La modalité des soins doit être vérifiée.',
    'MODALITY_GATE_NOT_CONNECTED':
        'Ce parcours de début des soins est indisponible.',
  },
  CarePointLocale.ar: {
    'pending': 'بانتظار قبول مقدم الرعاية',
    'cleared': 'تمت الموافقة المالية',
    'notCleared': 'بانتظار الموافقة المالية',
    'unknownFinance': 'حالة الموافقة المالية غير متاحة',
    'startUnavailable': 'بدء الرعاية غير متاح',
    'prepareVideo': 'التحضير للاستشارة عن بُعد',
    'unknownReason':
        'لا يمكن بدء الرعاية بعد. حدّث الحالة للاطلاع على المستجدات.',
    'PROFESSIONAL_NOT_ACCEPTED': 'يجب انتظار قبول مقدم الرعاية قبل البدء.',
    'PROFESSIONAL_ACCEPTANCE_PENDING':
        'يجب انتظار قبول مقدم الرعاية قبل البدء.',
    'PROFESSIONAL_DECLINED': 'رفض مقدم الرعاية هذا الموعد.',
    'APPOINTMENT_NOT_CONFIRMED': 'يجب تأكيد الموعد قبل بدء الرعاية.',
    'FINANCIAL_CLEARANCE_REQUIRED': 'تجب الموافقة المالية قبل بدء الرعاية.',
    'FINANCIAL_CLEARANCE_UNVERIFIED': 'لم يتم التحقق من الموافقة المالية بعد.',
    'PAYMENT_REQUIRED': 'تجب الموافقة المالية قبل بدء الرعاية.',
    'MODALITY_REQUIREMENTS_UNVERIFIED':
        'لا تزال متطلبات التحضير للرعاية بحاجة إلى تحقق.',
    'ACTION_INVALID': 'إجراء بدء الرعاية هذا غير متاح.',
    'CONSENT_REQUIRED': 'يجب تقديم الموافقة المستنيرة قبل بدء الرعاية.',
    'READINESS_REQUIRED': 'يجب أن يستكمل الطرفان التحضير للاستشارة عن بُعد.',
    'TELEHEALTH_SESSION_NOT_READY': 'لم يكتمل التحضير للاستشارة عن بُعد.',
    'SESSION_NOT_ACTIVE': 'جلسة الاستشارة عن بُعد لم تعد نشطة.',
    'WINDOW_NOT_OPEN': 'لم يبدأ وقت الاستشارة عن بُعد بعد.',
    'WINDOW_CLOSED': 'انتهى وقت الاستشارة عن بُعد.',
    'CLINIC_WINDOW_NOT_OPEN': 'لم يبدأ وقت الزيارة في العيادة بعد.',
    'CLINIC_WINDOW_CLOSED': 'انتهى وقت الزيارة في العيادة.',
    'HOME_WINDOW_NOT_OPEN': 'لم يبدأ وقت الزيارة المنزلية بعد.',
    'HOME_WINDOW_CLOSED': 'انتهى وقت الزيارة المنزلية.',
    'VISIT_CONTEXT_UNVERIFIED':
        'يجب تأكيد عنوان الزيارة المنزلية وبيانات الاتصال.',
    'MODALITY_MISMATCH': 'يجب التحقق من نوع الرعاية.',
    'MODALITY_GATE_NOT_CONNECTED': 'مسار بدء هذه الرعاية غير متاح.',
  },
};

String patientCareGateText(CarePointLocale locale, String key) =>
    _labels[locale]?[key] ??
    _labels[locale]?['unknownReason'] ??
    _labels[CarePointLocale.en]!['unknownReason']!;

bool patientProfessionalAccepted(Map<String, dynamic> appointment) =>
    appointment['professionalDecisionStatus'] == 'ACCEPTED';

bool patientFinanciallyCleared(Map<String, dynamic> appointment) {
  final state = appointment['financialClearance'];
  return state is Map && state['cleared'] == true;
}

/// The server's canStartCare is mandatory; all other predicates fail closed.
bool patientCanStartCare(Map<String, dynamic> appointment) =>
    appointment['canStartCare'] == true &&
    patientProfessionalAccepted(appointment) &&
    patientFinanciallyCleared(appointment) &&
    appointment['status'] == 'CONFIRMED';

/// Preflight is distinct from starting care: the server independently enforces
/// consent, readiness and joining. Without this path consent could deadlock.
bool patientCanPrepareTelemedicine(Map<String, dynamic> appointment) =>
    appointment['modality'] == 'TELEMEDICINE' &&
    appointment['status'] == 'CONFIRMED' &&
    patientProfessionalAccepted(appointment) &&
    patientFinanciallyCleared(appointment);

class PatientProfessionalStatusPanel extends StatelessWidget {
  const PatientProfessionalStatusPanel({
    super.key,
    required this.appointment,
    required this.locale,
  });

  final Map<String, dynamic> appointment;
  final CarePointLocale locale;

  @override
  Widget build(BuildContext context) {
    final id = appointment['id']?.toString() ?? '';
    final state = appointment['professionalDecisionStatus']?.toString() ?? '';
    final finance = appointment['financialClearance'];
    final financeLabel = finance is Map && finance['cleared'] is bool
        ? patientCareGateText(
            locale, finance['cleared'] == true ? 'cleared' : 'notCleared')
        : patientCareGateText(locale, 'unknownFinance');
    final professionalLabel = switch (state) {
      'PENDING' => patientCareGateText(locale, 'pending'),
      'ACCEPTED' => professionalDecisionText(locale, 'accepted'),
      'DECLINED' => professionalDecisionText(locale, 'declined'),
      _ => professionalDecisionText(locale, 'historical'),
    };
    final compensation = switch (appointment['compensationStatus']) {
      'PENDING' => 'compensationPending',
      'FAILED' => 'compensationFailed',
      'PARTIAL' => 'compensationPartial',
      'SUCCEEDED' => 'compensationSucceeded',
      _ => null,
    };
    final active = appointment['status'] == 'REQUESTED' ||
        appointment['status'] == 'CONFIRMED';
    final blocked = active && !patientCanStartCare(appointment);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Wrap(spacing: 8, runSpacing: 4, children: [
        Chip(
            key: ValueKey('patient-professional-$id'),
            label: Text(professionalLabel)),
        Chip(key: ValueKey('patient-finance-$id'), label: Text(financeLabel)),
      ]),
      if (compensation != null)
        Padding(
          padding: const EdgeInsets.only(bottom: 4),
          child: Text(professionalDecisionText(locale, compensation),
              key: ValueKey('patient-compensation-$id')),
        ),
      if (blocked)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Text(
              patientCareGateText(
                  locale,
                  appointment['careStartReason']?.toString() ??
                      'unknownReason'),
              key: ValueKey('patient-gate-reason-$id')),
        ),
    ]);
  }
}
