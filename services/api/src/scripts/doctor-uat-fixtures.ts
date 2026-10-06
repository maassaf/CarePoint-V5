import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { ClinicalEnvelopeService } from "../modules/clinical/clinical-envelope.service";
import { OrdersEnvelopeService } from "../modules/orders/orders-envelope.service";
import { OrdersAttestationService } from "../modules/orders/orders-attestation.service";

const ordersEnvelope = new OrdersEnvelopeService();
const ordersAttestation = new OrdersAttestationService();

type DoctorFixtureOptions = {
  prisma: PrismaClient;
  envelope: ClinicalEnvelopeService;
  preferredUsername?: string;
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

function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function keySlug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9_.:-]+/g, "-").slice(0, 80);
}

export async function ensureDoctorUatFixtures(options: DoctorFixtureOptions) {
  const { prisma, envelope } = options;
  const preferredUsername = options.preferredUsername?.trim() || "dr001.GEN";
  const activeDoctors = await prisma.provider.findMany({
    where: {
      class: "DOCTOR",
      status: "ACTIVE",
      userId: { not: null },
      user: { status: "ACTIVE" },
    },
    orderBy: { displayName: "asc" },
    select: {
      id: true,
      displayName: true,
      user: { select: { id: true, username: true, email: true } },
    },
  });
  if (activeDoctors.length === 0) throw new Error("Doctor UAT fixtures require an active Doctor.");

  const preferred = activeDoctors.find((item) => item.user?.username === preferredUsername) ?? null;
  const orderedDoctors = preferred
    ? [preferred, ...activeDoctors.filter((item) => item.id !== preferred.id)]
    : activeDoctors;

  let targetDoctor: (typeof activeDoctors)[number] | null = null;
  let appointment: {
    id: string;
    patientId: string;
    providerId: string;
    startsAt: Date;
    status: string;
  } | null = null;

  for (const doctor of orderedDoctors) {
    const completed = await prisma.appointment.findFirst({
      where: { providerId: doctor.id, status: "COMPLETED" },
      orderBy: { startsAt: "desc" },
      select: { id: true, patientId: true, providerId: true, startsAt: true, status: true },
    });
    const confirmed = completed ?? await prisma.appointment.findFirst({
      where: { providerId: doctor.id, status: "CONFIRMED" },
      orderBy: { startsAt: "asc" },
      select: { id: true, patientId: true, providerId: true, startsAt: true, status: true },
    });
    if (confirmed) {
      targetDoctor = doctor;
      appointment = confirmed;
      break;
    }
  }

  if (!targetDoctor || !appointment || !targetDoctor.user) {
    throw new Error("Doctor UAT fixtures require a Doctor with a confirmed or completed appointment.");
  }

  const username = targetDoctor.user.username ?? preferredUsername;
  const slug = keySlug(username);
  const recommendedFor = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000);
  const recommendationType = "CARE_REVIEW";
  const rationale = "Synthetic UAT follow-up after the completed consultation.";
  const instructions = "Review progress and book the recommended follow-up separately if needed.";
  const followUpKey = `rich-uat-doctor-follow-up-${slug}`;

  let followUp = await prisma.providerFollowUpRecommendation.findUnique({
    where: { idempotencyKey: followUpKey },
  });
  let followUpCreated = false;
  if (!followUp) {
    const payload = {
      schemaVersion: 1,
      kind: "PROVIDER_FOLLOW_UP_RECOMMENDATION",
      recommendationType,
      recommendedFor: recommendedFor.toISOString(),
      rationale,
      instructions,
      createsClinicalOrder: false,
      createsBooking: false,
      patientMustBookSeparately: true,
      automatedClinicalInference: false,
    };
    const encrypted = await envelope.encryptRecord(payload);
    const requestDigest = digest({
      providerId: targetDoctor.id,
      patientId: appointment.patientId,
      appointmentId: appointment.id,
      recommendationType,
      recommendedFor: recommendedFor.toISOString(),
      rationale,
      instructions,
    });
    followUp = await prisma.providerFollowUpRecommendation.create({
      data: {
        idempotencyKey: followUpKey,
        requestDigest,
        patientId: appointment.patientId,
        providerId: targetDoctor.id,
        appointmentId: appointment.id,
        recommendationType,
        recommendedFor,
        ...envelopeData(encrypted),
      },
    });
    followUpCreated = true;
  }

  const labOrderKey = `rich-uat-doctor-lab-${slug}`;
  let laboratoryOrder = await prisma.clinicalOrder.findUnique({
    where: { idempotencyKey: labOrderKey },
  });
  let laboratoryOrderCreated = false;
  if (!laboratoryOrder) {
    const laboratoryPayload = {
      tests: [
        {
          display: "Complete blood count",
          codeSystem: "http://loinc.org",
          code: "58410-2",
        },
      ],
      priority: "ROUTINE",
      fasting: false,
      specimen: "Blood",
      reason: "Synthetic UAT laboratory request.",
      instructions: "Synthetic UAT only; no clinical inference.",
    };
    const encrypted = await ordersEnvelope.encrypt({
      schemaVersion: 1,
      type: "LABORATORY",
      ...laboratoryPayload,
    });
    const attestation = await ordersAttestation.attest({
      type: "LABORATORY",
      patientId: appointment.patientId,
      providerId: targetDoctor.id,
      encounterRef: appointment.id,
      envelope: encrypted,
    });
    laboratoryOrder = await prisma.clinicalOrder.create({
      data: {
        idempotencyKey: labOrderKey,
        type: "LABORATORY",
        status: "SIGNED",
        patientId: appointment.patientId,
        providerId: targetDoctor.id,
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
    laboratoryOrderCreated = true;
  }

  return {
    preferredUsername,
    targetUsername: username,
    targetDoctorId: targetDoctor.id,
    targetDoctorDisplayName: targetDoctor.displayName,
    appointmentId: appointment.id,
    appointmentStatus: appointment.status,
    patientId: appointment.patientId,
    followUpId: followUp.id,
    followUpCreated,
    laboratoryOrderId: laboratoryOrder.id,
    laboratoryOrderCreated,
    totals: {
      followUps: await prisma.providerFollowUpRecommendation.count({
        where: { providerId: targetDoctor.id },
      }),
      signedLaboratoryOrders: await prisma.clinicalOrder.count({
        where: { providerId: targetDoctor.id, type: "LABORATORY", status: "SIGNED" },
      }),
    },
  };
}
