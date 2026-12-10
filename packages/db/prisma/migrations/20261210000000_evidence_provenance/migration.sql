-- AlterTable
ALTER TABLE "EvidenceRecord" ADD COLUMN     "observedAt" TIMESTAMPTZ,
ADD COLUMN     "redacted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ref" TEXT,
ADD COLUMN     "reliability" TEXT,
ADD COLUMN     "source" "EventSource";

-- CreateIndex
CREATE UNIQUE INDEX "EvidenceRecord_incidentId_ref_key" ON "EvidenceRecord"("incidentId", "ref");

