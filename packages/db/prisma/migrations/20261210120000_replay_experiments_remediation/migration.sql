-- AlterTable
ALTER TABLE "ReplayCase" ADD COLUMN     "experiment" TEXT NOT NULL DEFAULT 'VERSION_SWAP';

-- CreateTable
CREATE TABLE "RemediationCheck" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "incidentId" UUID NOT NULL,
    "candidateConfigVersionId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "casesJson" JSONB NOT NULL,
    "summary" TEXT,
    "requestedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ,

    CONSTRAINT "RemediationCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RemediationCheck_incidentId_createdAt_idx" ON "RemediationCheck"("incidentId", "createdAt");
