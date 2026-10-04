import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { ClinicalEnvelopeService } from "../modules/clinical/clinical-envelope.service";
import { ensurePatientUatFixtures } from "./patient-uat-fixtures";

const CONFIRMATION = "SUPPLEMENT_PATIENT_UAT_DATA";
const prisma = new PrismaClient();
const envelope = new ClinicalEnvelopeService();

function requireSafety() {
  if (process.env.CAREPOINT_PATIENT_UAT_SUPPLEMENT_CONFIRM !== CONFIRMATION) {
    throw new Error(`CAREPOINT_PATIENT_UAT_SUPPLEMENT_CONFIRM must equal ${CONFIRMATION}.`);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required.");
  const parsed = new URL(databaseUrl);
  const dbName = parsed.pathname.replace(/^\//, "").toLowerCase();
  if (!/(test|pilot|staging|uat|demo|sandbox)/.test(dbName)) {
    throw new Error("Refusing Patient UAT supplement: database name must contain test, pilot, staging, uat, demo or sandbox.");
  }
  const timezone = process.env.CAREPOINT_TEST_FIXTURE_TIMEZONE?.trim() || "Asia/Riyadh";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date());
  } catch {
    throw new Error("CAREPOINT_TEST_FIXTURE_TIMEZONE must be a valid IANA timezone.");
  }
  return timezone;
}

async function main() {
  const timezone = requireSafety();
  const admin = await prisma.user.findFirst({
    where: { role: "ADMIN", status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true },
  });
  if (!admin) throw new Error("An active ADMIN account is required for Patient UAT fixture attribution.");

  const result = await ensurePatientUatFixtures({
    prisma,
    envelope,
    actorId: admin.id,
    timezone,
    patientLimit: 60,
  });
  console.log("CarePoint Patient UAT synthetic supplement completed.");
  console.log(JSON.stringify({ actor: admin.email, ...result }, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : "Patient UAT supplement failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
