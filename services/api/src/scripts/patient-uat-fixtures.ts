import { createHash } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { ClinicalEnvelopeService } from "../modules/clinical/clinical-envelope.service";
import { MessagingEnvelopeService } from "../modules/communications/messaging-envelope.service";
import { DocumentsEnvelopeService } from "../modules/documents/documents-envelope.service";
import { OrdersEnvelopeService } from "../modules/orders/orders-envelope.service";
import { OrdersAttestationService } from "../modules/orders/orders-attestation.service";

const ENCRYPTED_SENTINEL = "__ENCRYPTED__";
const messagingEnvelope = new MessagingEnvelopeService();
const documentsEnvelope = new DocumentsEnvelopeService();
const ordersEnvelope = new OrdersEnvelopeService();
const ordersAttestation = new OrdersAttestationService();
const DEFAULT_PATIENT_LIMIT = 60;
const QUESTIONNAIRE_CODE = "UAT_PATIENT_CHECKIN";
const EDUCATION_CODE = "UAT_HOME_CARE";
const ALERT_POLICY_CODE = "UAT_PATIENT_BP_ALERT";

type FixtureOptions = {
  prisma: PrismaClient;
  envelope: ClinicalEnvelopeService;
  actorId: string;
  timezone: string;
  patientLimit?: number;
};

function envelopeData(value: {
  algorithm: string;
  keyId: string;
  wrappedKey: string;
  iv: string;
  ciphertext: string;
}) {
  return {
    algorithm: value.algorithm,
    keyId: value.keyId,
    wrappedKey: value.wrappedKey,
    iv: value.iv,
    ciphertext: value.ciphertext,
  };
}

function metadataEnvelopeData(value: {
  algorithm: string;
  keyId: string;
  wrappedKey: string;
  iv: string;
  ciphertext: string;
}) {
  return {
    metadataAlgorithm: value.algorithm,
    metadataKeyId: value.keyId,
    metadataWrappedKey: value.wrappedKey,
    metadataIv: value.iv,
    metadataCiphertext: value.ciphertext,
  };
}

function refillRequestEnvelopeData(value: {
  algorithm: string;
  keyId: string;
  wrappedKey: string;
  iv: string;
  ciphertext: string;
}) {
  return {
    requestAlgorithm: value.algorithm,
    requestKeyId: value.keyId,
    requestWrappedKey: value.wrappedKey,
    requestIv: value.iv,
    requestCiphertext: value.ciphertext,
  };
}

function dateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

export async function ensurePatientUatFixtures(options: FixtureOptions) {
  const { prisma, envelope, actorId, timezone } = options;
  const patientLimit = Math.max(2, Math.min(options.patientLimit ?? DEFAULT_PATIENT_LIMIT, 300));
  const now = new Date();
  const future30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const future90 = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
  const future2y = new Date(now.getTime() + 730 * 24 * 60 * 60 * 1000);
  const past30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const past365 = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);

  const patientUsers = await prisma.user.findMany({
    where: {
      role: "PATIENT",
      status: "ACTIVE",
      patientProfile: { isNot: null },
    },
    orderBy: { username: "asc" },
    take: patientLimit,
    select: {
      id: true,
      username: true,
      patientProfile: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
    },
  });
  if (patientUsers.length < 2) throw new Error("Patient UAT fixtures require at least two active synthetic patients.");

  const doctors = await prisma.provider.findMany({
    where: {
      class: "DOCTOR",
      status: "ACTIVE",
      userId: { not: null },
    },
    orderBy: { displayName: "asc" },
    take: 200,
    select: {
      id: true,
      userId: true,
      displayName: true,
    },
  });
  if (doctors.length === 0) throw new Error("Patient UAT fixtures require at least one active doctor.");

  const providerUserId = new Map(doctors.map((item) => [item.id, item.userId!]));
  const doctorIds = doctors.map((item) => item.id);

  let questionnaire = await prisma.questionnaireDefinition.findUnique({
    where: { code: QUESTIONNAIRE_CODE },
  });
  if (!questionnaire) {
    questionnaire = await prisma.questionnaireDefinition.create({
      data: {
        code: QUESTIONNAIRE_CODE,
        labels: {
          en: "Patient health check-in",
          ar: "متابعة صحة المريض",
          fr: "Suivi de santé du patient",
          es: "Seguimiento de salud del paciente",
        } as Prisma.InputJsonValue,
        descriptionLabels: {
          en: "Synthetic UAT questionnaire for Patient workflows.",
          ar: "استبيان اصطناعي لاختبارات قبول المستخدم.",
          fr: "Questionnaire synthétique pour la validation UAT.",
          es: "Cuestionario sintético para validación UAT.",
        } as Prisma.InputJsonValue,
        active: true,
      },
    });
  }
  let questionnaireVersion = await prisma.questionnaireVersion.findFirst({
    where: { questionnaireId: questionnaire.id, status: "ACTIVE" },
    orderBy: { version: "desc" },
  });
  if (!questionnaireVersion) {
    questionnaireVersion = await prisma.questionnaireVersion.create({
      data: {
        questionnaireId: questionnaire.id,
        version: 1,
        status: "ACTIVE",
        schema: {
          schemaVersion: 1,
          questions: [
            {
              id: "overall_health",
              type: "SINGLE_CHOICE",
              labels: { en: "How is your overall health today?" },
              required: true,
              options: [
                { value: "GOOD", labels: { en: "Good" } },
                { value: "FAIR", labels: { en: "Fair" } },
                { value: "POOR", labels: { en: "Poor" } },
              ],
            },
            {
              id: "new_symptoms",
              type: "BOOLEAN",
              labels: { en: "Do you have any new symptoms?" },
              required: true,
            },
            {
              id: "notes",
              type: "TEXT",
              labels: { en: "Anything else your care team should know?" },
              required: false,
              maxLength: 1000,
            },
          ],
        } as Prisma.InputJsonValue,
        activationRules: {
          dueIfNoResponse: true,
          repeatDays: 30,
          askHealthChanged: true,
        } as Prisma.InputJsonValue,
        createdByActorId: actorId,
        activatedAt: now,
      },
    });
  }

  let education = await prisma.educationContent.findUnique({ where: { code: EDUCATION_CODE } });
  if (!education) {
    education = await prisma.educationContent.create({ data: { code: EDUCATION_CODE, active: true } });
  }
  let educationVersion = await prisma.educationContentVersion.findFirst({
    where: { contentId: education.id, status: "PUBLISHED" },
    orderBy: { version: "desc" },
  });
  if (!educationVersion) {
    educationVersion = await prisma.educationContentVersion.create({
      data: {
        contentId: education.id,
        version: 1,
        status: "PUBLISHED",
        labels: {
          en: "Home monitoring basics",
          ar: "أساسيات المتابعة المنزلية",
          fr: "Bases du suivi à domicile",
          es: "Conceptos básicos de seguimiento en casa",
        } as Prisma.InputJsonValue,
        bodyLabels: {
          en: "Record your measurements as instructed, take medicines as prescribed, and contact your care team if symptoms worsen.",
          ar: "سجل قياساتك حسب التعليمات والتزم بالأدوية وتواصل مع فريق الرعاية عند تدهور الأعراض.",
          fr: "Enregistrez vos mesures, prenez vos médicaments comme prescrits et contactez votre équipe si les symptômes s’aggravent.",
          es: "Registra tus mediciones, toma la medicación según lo indicado y contacta con tu equipo si empeoran los síntomas.",
        } as Prisma.InputJsonValue,
        sourceName: "CarePoint Synthetic UAT Education",
        sourceUrl: null,
        createdByActorId: actorId,
        publishedAt: now,
      },
    });
  }

  let alertPolicy = await prisma.alertPolicy.findUnique({ where: { code: ALERT_POLICY_CODE } });
  if (!alertPolicy) {
    alertPolicy = await prisma.alertPolicy.create({
      data: {
        code: ALERT_POLICY_CODE,
        labels: {
          en: "Synthetic Patient blood pressure UAT alert",
          ar: "تنبيه ضغط دم اصطناعي لاختبار قبول المريض",
          fr: "Alerte UAT synthétique de tension artérielle du patient",
          es: "Alerta UAT sintética de presión arterial del paciente",
        } as Prisma.InputJsonValue,
        active: true,
      },
    });
  } else if (!alertPolicy.active) {
    alertPolicy = await prisma.alertPolicy.update({
      where: { id: alertPolicy.id },
      data: { active: true },
    });
  }

  let alertPolicyVersion = await prisma.alertPolicyVersion.findFirst({
    where: { policyId: alertPolicy.id, status: "ACTIVE" },
    orderBy: { version: "desc" },
  });
  if (!alertPolicyVersion) {
    const latest = await prisma.alertPolicyVersion.findFirst({
      where: { policyId: alertPolicy.id },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    alertPolicyVersion = await prisma.alertPolicyVersion.create({
      data: {
        policyId: alertPolicy.id,
        version: (latest?.version ?? 0) + 1,
        status: "ACTIVE",
        config: {
          schemaVersion: 1,
          metricCodes: ["SYSTOLIC_BP"],
          severities: ["WARNING"],
          patientActionKeys: ["CONTACT_CARE_TEAM"],
          thresholdBounds: [{ metricCode: "SYSTOLIC_BP", min: 40, max: 260 }],
        } as Prisma.InputJsonValue,
        createdByActorId: actorId,
        activatedAt: now,
      },
    });
  }

  const summary = {
    patientsEvaluated: patientUsers.length,
    medicationEntries: 0,
    medicationReminders: 0,
    carePlans: 0,
    questionnaireRequests: 0,
    conversations: 0,
    messages: 0,
    emergencyContacts: 0,
    clinicalDocuments: 0,
    insuranceCoverages: 0,
    educationAssignments: 0,
    prescriptions: 0,
    refillRequests: 0,
    alertRules: 0,
    clinicalAlerts: 0,
    dependentRelations: 0,
  };

  for (const [index, account] of patientUsers.entries()) {
    const patient = account.patientProfile!;
    const appointment = await prisma.appointment.findFirst({
      where: { patientId: patient.id, providerId: { in: doctorIds } },
      orderBy: { startsAt: "desc" },
      select: { id: true, providerId: true, startsAt: true },
    });
    const doctor = appointment
      ? doctors.find((item) => item.id === appointment.providerId) ?? doctors[index % doctors.length]!
      : doctors[index % doctors.length]!;
    const providerAccountId = providerUserId.get(doctor.id)!;

    let medication = await prisma.clinicalProfileEntry.findFirst({
      where: {
        patientId: patient.id,
        kind: "MEDICATION",
        status: "ACTIVE",
        sourceActorId: account.id,
      },
      orderBy: { createdAt: "asc" },
    });
    if (!medication) {
      const medicationPayload = {
        kind: "MEDICATION",
        name: index % 2 === 0 ? "Metformin" : "Vitamin D3",
        dose: index % 2 === 0 ? "500 mg" : "1000 IU",
        route: "ORAL",
        frequency: index % 2 === 0 ? "Twice daily" : "Once daily",
        medicationStatus: "ACTIVE",
        startedOn: dateOnly(new Date(now.getTime() - (45 + index) * 24 * 60 * 60 * 1000)),
      };
      const encrypted = await envelope.encryptRecord({ schemaVersion: 1, payload: medicationPayload });
      medication = await prisma.clinicalProfileEntry.create({
        data: {
          patientId: patient.id,
          kind: "MEDICATION",
          status: "ACTIVE",
          version: 1,
          verificationStatus: "PATIENT_DECLARED",
          sourceType: "PATIENT",
          sourceActorId: account.id,
          ...envelopeData(encrypted),
        },
      });
      await prisma.clinicalProfileEntryRevision.create({
        data: {
          entryId: medication.id,
          version: 1,
          changedFields: ["dose", "frequency", "medicationStatus", "name", "route", "startedOn"] as Prisma.InputJsonValue,
          verificationStatus: "PATIENT_DECLARED",
          sourceType: "PATIENT",
          sourceActorId: account.id,
          ...envelopeData(encrypted),
        },
      });
      summary.medicationEntries++;
    }

    const existingReminder = await prisma.medicationReminder.findUnique({
      where: {
        accountId_patientId_sourceKind_sourceId: {
          accountId: account.id,
          patientId: patient.id,
          sourceKind: "CLINICAL_PROFILE_ENTRY",
          sourceId: medication.id,
        },
      },
    });
    if (!existingReminder) {
      await prisma.medicationReminder.create({
        data: {
          patientId: patient.id,
          accountId: account.id,
          sourceKind: "CLINICAL_PROFILE_ENTRY",
          sourceId: medication.id,
          enabled: true,
          localTimes: (index % 2 === 0 ? ["08:00", "20:00"] : ["09:00"]) as Prisma.InputJsonValue,
          timeZone: timezone,
        },
      });
      summary.medicationReminders++;
    }

    let carePlan = await prisma.carePlan.findFirst({
      where: { patientId: patient.id, createdByActorId: actorId, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
    });
    if (!carePlan) {
      const planEnvelope = await envelope.encryptRecord({
        schemaVersion: 1,
        title: "Synthetic blood pressure self-management plan",
        summary: "UAT care plan with one measurable goal and one patient task.",
      });
      const goalEnvelope = await envelope.encryptRecord({
        schemaVersion: 1,
        kind: "MEASURABLE",
        label: "Keep systolic blood pressure in target range",
        criterion: "Latest home systolic reading should be at or below the target.",
        comparator: "LTE",
        targetValue: 130,
        unitCode: "MMHG",
      });
      const taskEnvelope = await envelope.encryptRecord({
        schemaVersion: 1,
        kind: "MEASUREMENT",
        label: "Record home blood pressure",
        instructions: "Record one morning blood pressure measurement.",
      });
      carePlan = await prisma.carePlan.create({
        data: {
          patientId: patient.id,
          ownerProviderId: doctor.id,
          status: "ACTIVE",
          version: 1,
          effectiveFrom: past30,
          effectiveUntil: future90,
          reviewAt: future30,
          createdByActorId: actorId,
        },
      });
      await prisma.carePlanRevision.create({
        data: {
          carePlanId: carePlan.id,
          version: 1,
          authorActorId: actorId,
          ...envelopeData(planEnvelope),
        },
      });
      const goal = await prisma.carePlanGoal.create({
        data: {
          carePlanId: carePlan.id,
          ownerProviderId: doctor.id,
          metricCode: "SYSTOLIC_BP",
          status: "ACTIVE",
          version: 1,
          periodStart: past30,
          periodEnd: future90,
          ...envelopeData(goalEnvelope),
        },
      });
      await prisma.carePlanGoalRevision.create({
        data: {
          goalId: goal.id,
          version: 1,
          authorActorId: actorId,
          ...envelopeData(goalEnvelope),
        },
      });
      await prisma.careTask.create({
        data: {
          carePlanId: carePlan.id,
          ownerProviderId: doctor.id,
          assigneeType: "PATIENT",
          status: "ACTIVE",
          version: 1,
          dueAt: future30,
          recurrence: { frequency: "DAILY", interval: 1 } as Prisma.InputJsonValue,
          ...envelopeData(taskEnvelope),
        },
      });
      summary.carePlans++;
    }

    if (appointment) {
      const prescriptionKey = `rich-uat-prescription-${account.username}`;
      let prescription = await prisma.clinicalOrder.findUnique({
        where: { idempotencyKey: prescriptionKey },
      });
      if (!prescription) {
        const prescriptionPayload = {
          medication: {
            name: index % 2 === 0 ? "Metformin" : "Vitamin D3",
            strength: index % 2 === 0 ? "500 mg" : "1000 IU",
            form: "tablet",
          },
          dosageInstruction: index % 2 === 0
            ? "Take one tablet by mouth twice daily."
            : "Take one tablet by mouth once daily.",
          route: "ORAL",
          frequency: index % 2 === 0 ? "Twice daily" : "Once daily",
          duration: "30 days",
          reason: "Synthetic UAT refill continuity",
          instructions: "Use only for synthetic UAT.",
          quantity: index % 2 === 0 ? 60 : 30,
          refills: 2,
        };
        const encrypted = await ordersEnvelope.encrypt({
          schemaVersion: 1,
          type: "PRESCRIPTION",
          ...prescriptionPayload,
        });
        const attestation = await ordersAttestation.attest({
          type: "PRESCRIPTION",
          patientId: patient.id,
          providerId: doctor.id,
          encounterRef: appointment.id,
          envelope: encrypted,
        });
        prescription = await prisma.clinicalOrder.create({
          data: {
            idempotencyKey: prescriptionKey,
            type: "PRESCRIPTION",
            status: "SIGNED",
            patientId: patient.id,
            providerId: doctor.id,
            encounterRef: appointment.id,
            algorithm: encrypted.algorithm,
            keyId: encrypted.keyId,
            wrappedKey: encrypted.wrappedKey,
            iv: encrypted.iv,
            ciphertext: encrypted.ciphertext,
            payloadDigest: attestation.payloadDigest,
            signatureAlgorithm: attestation.algorithm,
            signatureKeyId: attestation.keyId,
            signature: attestation.signature,
            signedAt: attestation.signedAt,
          },
        });
        summary.prescriptions++;
      }

      if (!await prisma.refillRequest.findFirst({
        where: {
          sourcePrescriptionId: prescription.id,
          patientId: patient.id,
          status: "REQUESTED",
        },
      })) {
        const encrypted = await envelope.encryptRecord({
          schemaVersion: 1,
          reason: "Synthetic UAT refill request awaiting prescriber review.",
        });
        await prisma.refillRequest.create({
          data: {
            sourcePrescriptionId: prescription.id,
            patientId: patient.id,
            requestedProviderId: doctor.id,
            status: "REQUESTED",
            version: 1,
            ...refillRequestEnvelopeData(encrypted),
          },
        });
        summary.refillRequests++;
      }
    }

    let alertRule = await prisma.carePlanAlertRule.findFirst({
      where: {
        carePlanId: carePlan.id,
        patientId: patient.id,
        policyVersionId: alertPolicyVersion.id,
        metricCode: "SYSTOLIC_BP",
        status: "ACTIVE",
        createdByActorId: actorId,
      },
      orderBy: { createdAt: "asc" },
    });
    if (!alertRule) {
      const ruleConfig = { comparator: "GTE", thresholdValue: 140 };
      const encrypted = await envelope.encryptRecord({ schemaVersion: 1, ...ruleConfig });
      alertRule = await prisma.carePlanAlertRule.create({
        data: {
          carePlanId: carePlan.id,
          patientId: patient.id,
          ownerProviderId: carePlan.ownerProviderId,
          policyVersionId: alertPolicyVersion.id,
          metricCode: "SYSTOLIC_BP",
          severity: "WARNING",
          patientActionKey: "CONTACT_CARE_TEAM",
          status: "ACTIVE",
          version: 1,
          effectiveFrom: past365,
          effectiveUntil: future90,
          createdByActorId: actorId,
          ...envelopeData(encrypted),
        },
      });
      await prisma.carePlanAlertRuleRevision.create({
        data: {
          ruleId: alertRule.id,
          version: 1,
          policyVersionId: alertPolicyVersion.id,
          severity: "WARNING",
          patientActionKey: "CONTACT_CARE_TEAM",
          status: "ACTIVE",
          effectiveFrom: past365,
          effectiveUntil: future90,
          authorActorId: actorId,
          ...envelopeData(encrypted),
        },
      });
      summary.alertRules++;
    }

    if (!await prisma.clinicalAlert.findFirst({
      where: { patientId: patient.id, ruleId: alertRule.id, status: { not: "RESOLVED" } },
    })) {
      const usedObservationIds = await prisma.clinicalAlert.findMany({
        where: { ruleId: alertRule.id, ruleVersion: alertRule.version },
        select: { sourceObservationId: true },
      });
      const sourceObservation = await prisma.observation.findFirst({
        where: {
          patientId: patient.id,
          observationType: { code: "SYSTOLIC_BP" },
          ...(usedObservationIds.length > 0
            ? { id: { notIn: usedObservationIds.map((item) => item.sourceObservationId) } }
            : {}),
        },
        orderBy: { observedAt: "desc" },
        select: { id: true },
      });
      if (sourceObservation) {
        await prisma.clinicalAlert.create({
          data: {
            patientId: patient.id,
            carePlanId: carePlan.id,
            ownerProviderId: carePlan.ownerProviderId,
            assigneeProviderId: carePlan.ownerProviderId,
            ruleId: alertRule.id,
            ruleVersion: alertRule.version,
            sourceObservationId: sourceObservation.id,
            metricCode: alertRule.metricCode,
            severity: alertRule.severity,
            patientActionKey: alertRule.patientActionKey,
            status: "OPEN",
          },
        });
        summary.clinicalAlerts++;
      }
    }

    const questionnaireKey = `rich-uat-questionnaire-${account.username}`;
    if (!await prisma.questionnaireRequest.findUnique({ where: { idempotencyKey: questionnaireKey } })) {
      await prisma.questionnaireRequest.create({
        data: {
          patientId: patient.id,
          providerId: doctor.id,
          appointmentId: appointment?.id ?? null,
          questionnaireVersionId: questionnaireVersion.id,
          status: "REQUESTED",
          dueAt: future30,
          idempotencyKey: questionnaireKey,
          context: "PRE_VISIT",
          createdByActorId: providerAccountId,
        },
      });
      summary.questionnaireRequests++;
    }

    const conversationKey = `rich-uat-conversation-${account.username}`;
    let conversation = await prisma.careConversation.findUnique({
      where: {
        createdByAccountId_clientConversationId: {
          createdByAccountId: account.id,
          clientConversationId: conversationKey,
        },
      },
    });
    if (!conversation) {
      const subject = await messagingEnvelope.encrypt({ schemaVersion: 1, text: "Synthetic care-team follow-up" });
      const body = await messagingEnvelope.encrypt({
        schemaVersion: 1,
        text: "This is a synthetic UAT secure message confirming your care-team follow-up.",
      });
      conversation = await prisma.careConversation.create({
        data: {
          patientId: patient.id,
          appointmentId: appointment?.id ?? null,
          createdByAccountId: account.id,
          clientConversationId: conversationKey,
          status: "OPEN",
          subjectAlgorithm: subject.algorithm,
          subjectKeyId: subject.keyId,
          subjectWrappedKey: subject.wrappedKey,
          subjectIv: subject.iv,
          subjectCiphertext: subject.ciphertext,
          lastMessageAt: now,
        },
      });
      await prisma.careConversationParticipant.createMany({
        data: [
          { conversationId: conversation.id, accountId: account.id, kind: "PATIENT" },
          { conversationId: conversation.id, accountId: providerAccountId, providerId: doctor.id, kind: "PROVIDER" },
        ],
      });
      await prisma.careMessage.create({
        data: {
          conversationId: conversation.id,
          senderAccountId: providerAccountId,
          clientMessageId: `rich-uat-message-${account.username}`,
          algorithm: body.algorithm,
          keyId: body.keyId,
          wrappedKey: body.wrappedKey,
          iv: body.iv,
          ciphertext: body.ciphertext,
          sentAt: now,
        },
      });
      summary.conversations++;
      summary.messages++;
    }

    if (!await prisma.emergencyContact.findFirst({
      where: { patientId: patient.id, status: "ACTIVE", priority: 1 },
    })) {
      const contactPayload = {
        schemaVersion: 1,
        displayName: `Synthetic Contact ${String(index + 1).padStart(3, "0")}`,
        relationship: index % 2 === 0 ? "Sibling" : "Parent",
        phone: `+96658${String(5000000 + index + 1).slice(-7)}`,
      };
      const encrypted = await envelope.encryptRecord(contactPayload);
      await prisma.emergencyContact.create({
        data: {
          patientId: patient.id,
          displayName: ENCRYPTED_SENTINEL,
          relationship: ENCRYPTED_SENTINEL,
          phone: ENCRYPTED_SENTINEL,
          priority: 1,
          status: "ACTIVE",
          ...envelopeData(encrypted),
        },
      });
      summary.emergencyContacts++;
    }

    const coverageRef = `UAT-POLICY-${account.username}`;
    if (!await prisma.insuranceCoverage.findFirst({
      where: {
        patientId: patient.id,
        payerCode: "UAT-PAYER",
        externalPolicyRef: coverageRef,
      },
    })) {
      await prisma.insuranceCoverage.create({
        data: {
          patientId: patient.id,
          payerCode: "UAT-PAYER",
          payerName: "CarePoint Synthetic Insurance",
          externalPolicyRef: coverageRef,
          displayLabel: "Synthetic UAT medical coverage",
          status: "ACTIVE",
          effectiveFrom: past30,
          effectiveUntil: future2y,
        },
      });
      summary.insuranceCoverages++;
    }

    const documentRef = `rich-uat-document-${account.username}`;
    if (!await prisma.clinicalDocument.findFirst({ where: { patientId: patient.id, sourceRef: documentRef } })) {
      const metadata = await documentsEnvelope.encryptMetadata({
        schemaVersion: 1,
        title: "Synthetic laboratory summary",
        externalReference: `carepoint://uat/${documentRef}`,
        description: "Synthetic released document used for Patient UAT.",
      });
      await prisma.clinicalDocument.create({
        data: {
          patientId: patient.id,
          providerId: doctor.id,
          encounterRef: appointment?.id ?? null,
          kind: "LAB_REPORT",
          status: "AVAILABLE",
          effectiveDate: now,
          sourceType: "EXTERNAL_REFERENCE",
          sourceRef: documentRef,
          storageMode: "EXTERNAL_REFERENCE",
          storageProvider: "SYNTHETIC_UAT",
          mediaType: "application/pdf",
          ...metadataEnvelopeData(metadata),
          releasedToPatient: true,
          createdByAccountId: providerAccountId,
          releasedAt: now,
        },
      });
      summary.clinicalDocuments++;
    }

    if (appointment) {
      const educationKey = `rich-uat-education-${account.username}`;
      if (!await prisma.patientEducationAssignment.findUnique({ where: { idempotencyKey: educationKey } })) {
        await prisma.patientEducationAssignment.create({
          data: {
            idempotencyKey: educationKey,
            patientId: patient.id,
            providerId: doctor.id,
            appointmentId: appointment.id,
            contentVersionId: educationVersion.id,
            contextKind: null,
            contextId: null,
            status: "ASSIGNED",
            assignedByActorId: providerAccountId,
            assignedAt: now,
          },
        });
        summary.educationAssignments++;
      }
    }
  }

  const syntheticPatients = patientUsers.filter((item) => /^pac\\d+$/i.test(item.username ?? ""));
  const guardian = patientUsers.find((item) => item.username === "pac001") ?? syntheticPatients[0] ?? patientUsers[0]!;
  const dependent =
    patientUsers.find((item) => item.username === "pac002") ??
    syntheticPatients.find((item) => item.id !== guardian.id) ??
    patientUsers.find((item) => item.id !== guardian.id)!;
  const syntheticEvidenceReference = "UAT-GUARDIAN-PAC001-PAC002";
  const relationData = {
    guardianAccountId: guardian.id,
    dependentPatientId: dependent.patientProfile!.id,
    relationshipType: "LEGAL_GUARDIAN",
    status: "VERIFIED",
    scopes: [
      "PROFILE_READ",
      "BOOKING_MANAGE",
      "CONSENT_MANAGE",
      "CLINICAL_READ",
      "CLINICAL_WRITE",
      "DOCUMENTS_MANAGE",
      "BILLING_MANAGE",
    ] as Prisma.InputJsonValue,
    validFrom: past30,
    validUntil: future2y,
    verifiedAt: now,
    verifiedByActorId: actorId,
  };
  let relation = await prisma.dependentRelation.findUnique({
    where: {
      guardianAccountId_dependentPatientId: {
        guardianAccountId: guardian.id,
        dependentPatientId: dependent.patientProfile!.id,
      },
    },
  });
  const syntheticEvidence = await prisma.legalAuthorityEvidence.findFirst({
    where: { referenceId: syntheticEvidenceReference },
    include: { relation: true },
  });

  if (!relation && syntheticEvidence) {
    relation = await prisma.dependentRelation.update({
      where: { id: syntheticEvidence.relationId },
      data: relationData,
    });
    await prisma.legalAuthorityEvidence.update({
      where: { id: syntheticEvidence.id },
      data: {
        relationId: relation.id,
        evidenceType: "SYNTHETIC_GUARDIANSHIP",
        status: "VERIFIED",
        issuedAt: past30,
        expiresAt: future2y,
        reviewedAt: now,
        reviewedByActorId: actorId,
      },
    });
    summary.dependentRelations++;
  } else if (!relation) {
    relation = await prisma.dependentRelation.create({ data: relationData });
    summary.dependentRelations++;
  } else if (syntheticEvidence && syntheticEvidence.relationId !== relation.id) {
    await prisma.$transaction(async (tx) => {
      await tx.legalAuthorityEvidence.update({
        where: { id: syntheticEvidence.id },
        data: {
          relationId: relation!.id,
          evidenceType: "SYNTHETIC_GUARDIANSHIP",
          status: "VERIFIED",
          issuedAt: past30,
          expiresAt: future2y,
          reviewedAt: now,
          reviewedByActorId: actorId,
        },
      });
      await tx.dependentRelation.delete({ where: { id: syntheticEvidence.relationId } });
    });
    summary.dependentRelations++;
  }

  if (!await prisma.legalAuthorityEvidence.findFirst({
    where: { relationId: relation.id, referenceId: syntheticEvidenceReference },
  })) {
    await prisma.legalAuthorityEvidence.create({
      data: {
        relationId: relation.id,
        evidenceType: "SYNTHETIC_GUARDIANSHIP",
        referenceId: syntheticEvidenceReference,
        status: "VERIFIED",
        issuedAt: past30,
        expiresAt: future2y,
        reviewedAt: now,
        reviewedByActorId: actorId,
      },
    });
  }

  const uatPrescriptionIds = await prisma.clinicalOrder.findMany({
    where: { type: "PRESCRIPTION", idempotencyKey: { startsWith: "rich-uat-prescription-" } },
    select: { id: true },
  }).then((items) => items.map((item) => item.id));
  const uatAlertRuleIds = await prisma.carePlanAlertRule.findMany({
    where: {
      policyVersionId: alertPolicyVersion.id,
      metricCode: "SYSTOLIC_BP",
      createdByActorId: actorId,
    },
    select: { id: true },
  }).then((items) => items.map((item) => item.id));

  const counts = await Promise.all([
    prisma.medicationReminder.count(),
    prisma.careMessage.count(),
    prisma.carePlan.count(),
    prisma.questionnaireRequest.count(),
    prisma.emergencyContact.count(),
    prisma.clinicalDocument.count(),
    prisma.insuranceCoverage.count({ where: { payerCode: "UAT-PAYER" } }),
    prisma.patientEducationAssignment.count(),
    prisma.clinicalOrder.count({ where: { id: { in: uatPrescriptionIds } } }),
    prisma.refillRequest.count({ where: { sourcePrescriptionId: { in: uatPrescriptionIds } } }),
    prisma.carePlanAlertRule.count({ where: { id: { in: uatAlertRuleIds } } }),
    prisma.clinicalAlert.count({ where: { ruleId: { in: uatAlertRuleIds } } }),
    prisma.dependentRelation.count(),
  ]);

  return {
    ...summary,
    totals: {
      medicationReminders: counts[0],
      careMessages: counts[1],
      carePlans: counts[2],
      questionnaireRequests: counts[3],
      emergencyContacts: counts[4],
      clinicalDocuments: counts[5],
      insuranceCoverages: counts[6],
      educationAssignments: counts[7],
      prescriptions: counts[8],
      refillRequests: counts[9],
      alertRules: counts[10],
      clinicalAlerts: counts[11],
      dependentRelations: counts[12],
    },
    syntheticReferenceDigest: createHash("sha256")
      .update(`${QUESTIONNAIRE_CODE}|${EDUCATION_CODE}|${patientUsers.length}`)
      .digest("hex"),
  };
}
