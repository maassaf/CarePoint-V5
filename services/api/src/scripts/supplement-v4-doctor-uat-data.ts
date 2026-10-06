import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { ClinicalEnvelopeService } from "../modules/clinical/clinical-envelope.service";
import { ensureDoctorUatFixtures } from "./doctor-uat-fixtures";

const CONFIRMATION = "SUPPLEMENT_DOCTOR_UAT_DATA";
const prisma = new PrismaClient();
const envelope = new ClinicalEnvelopeService();

function requireSafety() {
  if (process.env.CAREPOINT_DOCTOR_UAT_SUPPLEMENT_CONFIRM !== CONFIRMATION) {
    throw new Error(`CAREPOINT_DOCTOR_UAT_SUPPLEMENT_CONFIRM must equal ${CONFIRMATION}.`);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required.");
  const parsed = new URL(databaseUrl);
  const dbName = parsed.pathname.replace(/^\//, "").toLowerCase();
  if (!/(test|pilot|staging|uat|demo|sandbox)/.test(dbName)) {
    throw new Error("Refusing Doctor UAT supplement: database name must contain test, pilot, staging, uat, demo or sandbox.");
  }
}

async function main() {
  requireSafety();
  const result = await ensureDoctorUatFixtures({
    prisma,
    envelope,
    preferredUsername: process.env.CAREPOINT_DOCTOR_UAT_USERNAME?.trim() || "dr001.GEN",
  });
  console.log("CarePoint Doctor UAT synthetic supplement completed.");
  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : "Doctor UAT supplement failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
