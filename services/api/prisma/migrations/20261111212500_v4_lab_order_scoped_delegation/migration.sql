-- Independent order-scoped lab delegation, never a patient-wide write grant.
CREATE TABLE "ClinicalOrderLabDelegation" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "granteeProviderId" TEXT NOT NULL,
    "grantedByProviderId" TEXT NOT NULL,
    "allowEntry" BOOLEAN NOT NULL DEFAULT false,
    "allowValidation" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ClinicalOrderLabDelegation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ClinicalOrderLabDelegation_actions_check" CHECK ("allowEntry" OR "allowValidation")
);
CREATE UNIQUE INDEX "ClinicalOrderLabDelegation_orderId_granteeProviderId_key"
    ON "ClinicalOrderLabDelegation"("orderId", "granteeProviderId");
CREATE INDEX "ClinicalOrderLabDelegation_granteeProviderId_expiresAt_revokedAt_idx"
    ON "ClinicalOrderLabDelegation"("granteeProviderId", "expiresAt", "revokedAt");
CREATE INDEX "ClinicalOrderLabDelegation_orderId_revokedAt_idx"
    ON "ClinicalOrderLabDelegation"("orderId", "revokedAt");
ALTER TABLE "ClinicalOrderLabDelegation" ADD CONSTRAINT "ClinicalOrderLabDelegation_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "ClinicalOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClinicalOrderLabDelegation" ADD CONSTRAINT "ClinicalOrderLabDelegation_granteeProviderId_fkey"
    FOREIGN KEY ("granteeProviderId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClinicalOrderLabDelegation" ADD CONSTRAINT "ClinicalOrderLabDelegation_grantedByProviderId_fkey"
    FOREIGN KEY ("grantedByProviderId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
