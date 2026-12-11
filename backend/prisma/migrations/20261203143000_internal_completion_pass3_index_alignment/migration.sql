-- Align PostgreSQL indexes with prisma/schema.prisma (internal completion pass 3).

CREATE INDEX "PaymentCheckoutIntent_hospitalId_invoiceId_idx"
ON "PaymentCheckoutIntent"("hospitalId", "invoiceId");

CREATE INDEX "PaymentCheckoutIntent_status_idx"
ON "PaymentCheckoutIntent"("status");

CREATE INDEX "ReportProjection_hospitalId_reportType_computedAt_idx"
ON "ReportProjection"("hospitalId", "reportType", "computedAt");