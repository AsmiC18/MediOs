-- Align PostgreSQL with schema.prisma for internal_completion_pass2 models:
-- non-unique staff notification index, missing foreign keys, and missing indexes.

DO $$
DECLARE
  orphan_count INTEGER;
BEGIN
  SELECT COUNT(*)::INTEGER INTO orphan_count
  FROM "IpdDailyChartEntry" e
  LEFT JOIN "Hospital" h ON h.id = e."hospitalId"
  WHERE h.id IS NULL;
  IF orphan_count > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % IpdDailyChartEntry rows with orphan hospitalId', orphan_count;
  END IF;

  SELECT COUNT(*)::INTEGER INTO orphan_count
  FROM "IpdDailyChartEntry" e
  LEFT JOIN "Branch" b ON b.id = e."branchId"
  WHERE e."branchId" IS NOT NULL AND b.id IS NULL;
  IF orphan_count > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % IpdDailyChartEntry rows with orphan branchId', orphan_count;
  END IF;

  SELECT COUNT(*)::INTEGER INTO orphan_count
  FROM "IpdDailyChartEntry" e
  LEFT JOIN "User" u ON u.id = e."recordedByUserId"
  WHERE u.id IS NULL;
  IF orphan_count > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % IpdDailyChartEntry rows with orphan recordedByUserId', orphan_count;
  END IF;

  SELECT COUNT(*)::INTEGER INTO orphan_count
  FROM "SurgeryPreOpChecklistItem" s
  LEFT JOIN "Hospital" h ON h.id = s."hospitalId"
  WHERE h.id IS NULL;
  IF orphan_count > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % SurgeryPreOpChecklistItem rows with orphan hospitalId', orphan_count;
  END IF;

  SELECT COUNT(*)::INTEGER INTO orphan_count
  FROM "InsurancePreauthAttachment" a
  LEFT JOIN "Branch" b ON b.id = a."branchId"
  WHERE a."branchId" IS NOT NULL AND b.id IS NULL;
  IF orphan_count > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % InsurancePreauthAttachment rows with orphan branchId', orphan_count;
  END IF;

  SELECT COUNT(*)::INTEGER INTO orphan_count
  FROM "InsurancePreauthAttachment" a
  LEFT JOIN "User" u ON u.id = a."deletedByUserId"
  WHERE a."deletedByUserId" IS NOT NULL AND u.id IS NULL;
  IF orphan_count > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % InsurancePreauthAttachment rows with orphan deletedByUserId', orphan_count;
  END IF;
END $$;

-- StaffInAppNotification: schema declares non-unique @@index([hospitalId, userId]).
DROP INDEX IF EXISTS "StaffInAppNotification_hospitalId_userId_idx";
CREATE INDEX "StaffInAppNotification_hospitalId_userId_idx"
  ON "StaffInAppNotification"("hospitalId", "userId");

ALTER TABLE "IpdDailyChartEntry"
  ADD CONSTRAINT "IpdDailyChartEntry_hospitalId_fkey"
  FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "IpdDailyChartEntry"
  ADD CONSTRAINT "IpdDailyChartEntry_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "IpdDailyChartEntry"
  ADD CONSTRAINT "IpdDailyChartEntry_recordedByUserId_fkey"
  FOREIGN KEY ("recordedByUserId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SurgeryPreOpChecklistItem"
  ADD CONSTRAINT "SurgeryPreOpChecklistItem_hospitalId_fkey"
  FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InsurancePreauthAttachment"
  ADD CONSTRAINT "InsurancePreauthAttachment_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "InsurancePreauthAttachment"
  ADD CONSTRAINT "InsurancePreauthAttachment_deletedByUserId_fkey"
  FOREIGN KEY ("deletedByUserId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "BillingCatalogueItem_branchId_idx"
  ON "BillingCatalogueItem"("branchId");

CREATE INDEX "InsurancePreauthAttachment_preauthId_deletedAt_idx"
  ON "InsurancePreauthAttachment"("preauthId", "deletedAt");

CREATE INDEX "SurgeryPreOpChecklistItem_hospitalId_surgeryRequestId_idx"
  ON "SurgeryPreOpChecklistItem"("hospitalId", "surgeryRequestId");