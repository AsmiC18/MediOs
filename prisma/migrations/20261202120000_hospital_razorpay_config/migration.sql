-- CreateEnum
CREATE TYPE "RazorpayMerchantScope" AS ENUM ('PLATFORM', 'HOSPITAL');

-- CreateEnum
CREATE TYPE "HospitalRazorpayCredentialStatus" AS ENUM ('ACTIVE', 'RETIRED');

-- CreateTable
CREATE TABLE "HospitalRazorpayConfig" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "activeCredentialId" TEXT,
    "webhookRouteTokenHash" TEXT NOT NULL,
    "previousWebhookRouteTokenHash" TEXT,
    "previousWebhookRouteTokenRetiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HospitalRazorpayConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HospitalRazorpayCredential" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "keySecretCiphertext" TEXT NOT NULL,
    "webhookSecretCiphertext" TEXT NOT NULL,
    "previousWebhookSecretCiphertext" TEXT,
    "previousWebhookSecretRetiresAt" TIMESTAMP(3),
    "status" "HospitalRazorpayCredentialStatus" NOT NULL DEFAULT 'ACTIVE',
    "credentialVersion" INTEGER NOT NULL,
    "rotatedAt" TIMESTAMP(3),
    "rotatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HospitalRazorpayCredential_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "merchantScope" "RazorpayMerchantScope",
ADD COLUMN "razorpayKeyId" TEXT;

-- AlterTable
ALTER TABLE "PaymentCheckoutIntent" ADD COLUMN "merchantScope" "RazorpayMerchantScope",
ADD COLUMN "razorpayKeyId" TEXT;

-- AlterTable
ALTER TABLE "PaymentWebhookEvent" ADD COLUMN "hospitalId" TEXT,
ADD COLUMN "razorpayKeyId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "HospitalRazorpayConfig_hospitalId_key" ON "HospitalRazorpayConfig"("hospitalId");

-- CreateIndex
CREATE UNIQUE INDEX "HospitalRazorpayConfig_activeCredentialId_key" ON "HospitalRazorpayConfig"("activeCredentialId");

-- CreateIndex
CREATE UNIQUE INDEX "HospitalRazorpayConfig_webhookRouteTokenHash_key" ON "HospitalRazorpayConfig"("webhookRouteTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "HospitalRazorpayConfig_previousWebhookRouteTokenHash_key" ON "HospitalRazorpayConfig"("previousWebhookRouteTokenHash");

-- CreateIndex
CREATE INDEX "HospitalRazorpayConfig_hospitalId_idx" ON "HospitalRazorpayConfig"("hospitalId");

-- CreateIndex
CREATE INDEX "HospitalRazorpayConfig_enabled_idx" ON "HospitalRazorpayConfig"("enabled");

-- CreateIndex
CREATE UNIQUE INDEX "HospitalRazorpayCredential_hospitalId_credentialVersion_key" ON "HospitalRazorpayCredential"("hospitalId", "credentialVersion");

-- CreateIndex
CREATE UNIQUE INDEX "HospitalRazorpayCredential_hospitalId_keyId_credentialVersion_key" ON "HospitalRazorpayCredential"("hospitalId", "keyId", "credentialVersion");

-- CreateIndex
CREATE INDEX "HospitalRazorpayCredential_hospitalId_status_idx" ON "HospitalRazorpayCredential"("hospitalId", "status");

-- CreateIndex
CREATE INDEX "HospitalRazorpayCredential_keyId_idx" ON "HospitalRazorpayCredential"("keyId");

-- AddForeignKey
ALTER TABLE "HospitalRazorpayConfig" ADD CONSTRAINT "HospitalRazorpayConfig_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HospitalRazorpayConfig" ADD CONSTRAINT "HospitalRazorpayConfig_activeCredentialId_fkey" FOREIGN KEY ("activeCredentialId") REFERENCES "HospitalRazorpayCredential"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HospitalRazorpayCredential" ADD CONSTRAINT "HospitalRazorpayCredential_hospital_row_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HospitalRazorpayCredential" ADD CONSTRAINT "HospitalRazorpayCredential_config_hospital_fkey" FOREIGN KEY ("hospitalId") REFERENCES "HospitalRazorpayConfig"("hospitalId") ON DELETE CASCADE ON UPDATE CASCADE;