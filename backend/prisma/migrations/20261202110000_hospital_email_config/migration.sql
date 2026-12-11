-- CreateTable
CREATE TABLE "HospitalEmailConfig" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "fromName" TEXT NOT NULL,
    "fromEmail" TEXT NOT NULL,
    "resendApiKeyCiphertext" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HospitalEmailConfig_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "PatientNotificationPreference" ADD COLUMN "emailTransactionalEnabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE UNIQUE INDEX "HospitalEmailConfig_hospitalId_key" ON "HospitalEmailConfig"("hospitalId");

-- CreateIndex
CREATE INDEX "HospitalEmailConfig_hospitalId_idx" ON "HospitalEmailConfig"("hospitalId");

-- CreateIndex
CREATE INDEX "HospitalEmailConfig_enabled_idx" ON "HospitalEmailConfig"("enabled");

-- AddForeignKey
ALTER TABLE "HospitalEmailConfig" ADD CONSTRAINT "HospitalEmailConfig_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;