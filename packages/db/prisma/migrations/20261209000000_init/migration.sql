-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "OperatorRole" AS ENUM ('ADMIN', 'OPERATOR');

-- CreateEnum
CREATE TYPE "AgentStatus" AS ENUM ('ACTIVE', 'PAUSED');

-- CreateEnum
CREATE TYPE "ExecutionStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'PARTIAL');

-- CreateEnum
CREATE TYPE "EventSource" AS ENUM ('TRUEFORGE', 'MCP', 'APPLICATION', 'BUSINESS_SIMULATOR');

-- CreateEnum
CREATE TYPE "AccessClass" AS ENUM ('READ', 'GUARDED_WRITE');

-- CreateEnum
CREATE TYPE "ToolResultStatus" AS ENUM ('SUCCESS', 'ERROR', 'DENIED', 'PENDING');

-- CreateEnum
CREATE TYPE "GuardDecision" AS ENUM ('ALLOW', 'BLOCK', 'REQUIRE_APPROVAL', 'N_A');

-- CreateEnum
CREATE TYPE "DecisionType" AS ENUM ('REFUND_APPROVED', 'REFUND_DENIED', 'ESCALATED', 'NO_ACTION');

-- CreateEnum
CREATE TYPE "PolicyEligibility" AS ENUM ('ELIGIBLE', 'INELIGIBLE', 'AMBIGUOUS');

-- CreateEnum
CREATE TYPE "OutcomeState" AS ENUM ('PENDING', 'COMPLETED', 'HUMAN_REVERSED', 'CONFIRMED_CORRECT', 'CONFIRMED_INCORRECT', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "IncidentStatus" AS ENUM ('OPEN', 'INVESTIGATING', 'AWAITING_APPROVAL', 'CONTAINED', 'RESOLVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "InvestigationStatus" AS ENUM ('QUEUED', 'RUNNING', 'INTERRUPTED', 'COMPLETE', 'PARTIAL', 'INCONCLUSIVE', 'FAILED');

-- CreateEnum
CREATE TYPE "SpecialistRole" AS ENUM ('BEHAVIOUR', 'CONFIGURATION', 'IMPACT');

-- CreateEnum
CREATE TYPE "StepStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "ReplayResultClass" AS ENUM ('SUPPORTED_DIFFERENCE', 'NO_DIFFERENCE', 'INCONCLUSIVE', 'FAILED');

-- CreateEnum
CREATE TYPE "ReplayRunStatus" AS ENUM ('SUCCEEDED', 'FAILED', 'INCONCLUSIVE');

-- CreateEnum
CREATE TYPE "QuarantineStateValue" AS ENUM ('ALLOW', 'REQUIRE_APPROVAL', 'BLOCK');

-- CreateEnum
CREATE TYPE "ApprovalActionType" AS ENUM ('QUARANTINE_TOOL', 'RESTORE_TOOL', 'SWITCH_CONFIG_VERSION');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'EXECUTED', 'FAILED');

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('OPERATOR', 'SYSTEM', 'AGENT', 'MCP_GUARD');

-- CreateEnum
CREATE TYPE "CustomerTier" AS ENUM ('STANDARD', 'SILVER', 'GOLD');

-- CreateTable
CREATE TABLE "Workspace" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Operator" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "OperatorRole" NOT NULL DEFAULT 'OPERATOR',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Operator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperatorSession" (
    "id" UUID NOT NULL,
    "operatorId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "revokedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperatorSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Agent" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "status" "AgentStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Agent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentConfiguration" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "activeConfigVersionId" UUID NOT NULL,
    "environment" TEXT NOT NULL DEFAULT 'DEMO_LOCAL',
    "runtimeBinding" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AgentConfiguration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConfigVersion" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "versionLabel" TEXT NOT NULL,
    "promptText" TEXT NOT NULL,
    "promptHash" TEXT NOT NULL,
    "modelProvider" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "modelParamsJson" JSONB NOT NULL,
    "toolAllowlist" TEXT[],
    "toolSchemaHash" TEXT NOT NULL,
    "businessPolicyId" UUID NOT NULL,
    "contextConfigJson" JSONB NOT NULL DEFAULT '{}',
    "releaseNotes" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "releasedAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConfigVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessPolicy" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "policyKey" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "versionLabel" TEXT NOT NULL,
    "rulesJson" JSONB NOT NULL,
    "rulesHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "releasedAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Execution" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "configVersionId" UUID NOT NULL,
    "businessPolicyId" UUID NOT NULL,
    "trueforgeSessionId" TEXT,
    "trueforgeTurnId" TEXT,
    "taskId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "taskInput" TEXT NOT NULL,
    "declaredObjective" TEXT,
    "initiatingActorId" TEXT,
    "delegationRef" TEXT,
    "status" "ExecutionStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ,
    "errorCode" TEXT,
    "errorMessage" TEXT,

    CONSTRAINT "Execution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExecutionEvent" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "executionId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "configVersionId" UUID NOT NULL,
    "source" "EventSource" NOT NULL,
    "sourceEventId" TEXT,
    "eventType" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "correlationId" TEXT,
    "idempotencyKey" TEXT,
    "toolCallId" UUID,
    "payloadHash" TEXT NOT NULL,
    "redactedPayloadJson" JSONB NOT NULL,
    "occurredAt" TIMESTAMPTZ NOT NULL,
    "ingestedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExecutionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CapturedDecisionContext" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "executionId" UUID NOT NULL,
    "configVersionId" UUID NOT NULL,
    "businessPolicyId" UUID NOT NULL,
    "taskInputSnapshot" TEXT NOT NULL,
    "modelProvider" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "modelParamsJson" JSONB NOT NULL,
    "retrievedRefsJson" JSONB NOT NULL,
    "readToolFixturesJson" JSONB NOT NULL,
    "toolSchemasJson" JSONB NOT NULL,
    "memoryRefsJson" JSONB NOT NULL,
    "envMetadataJson" JSONB NOT NULL,
    "snapshotHash" TEXT NOT NULL,
    "isComplete" BOOLEAN NOT NULL,
    "missingFields" TEXT[],
    "capturedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CapturedDecisionContext_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ToolCall" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "executionId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "toolName" TEXT NOT NULL,
    "toolSchemaVersion" TEXT NOT NULL,
    "accessClass" "AccessClass" NOT NULL,
    "correlationId" TEXT,
    "idempotencyKey" TEXT,
    "redactedInputJson" JSONB NOT NULL,
    "redactedOutputJson" JSONB,
    "resultStatus" "ToolResultStatus" NOT NULL DEFAULT 'PENDING',
    "guardDecision" "GuardDecision" NOT NULL DEFAULT 'N_A',
    "quarantineStateVersion" INTEGER,
    "durationMs" INTEGER,
    "calledAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ,

    CONSTRAINT "ToolCall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Decision" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "executionId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "configVersionId" UUID NOT NULL,
    "businessPolicyId" UUID NOT NULL,
    "contextId" UUID,
    "decisionType" "DecisionType" NOT NULL,
    "reasonCode" TEXT NOT NULL,
    "policyEligibility" "PolicyEligibility" NOT NULL,
    "actionAttempted" TEXT,
    "primaryToolCallId" UUID,
    "orderId" TEXT,
    "structuredOutputJson" JSONB NOT NULL,
    "evidenceRefs" TEXT[],
    "decidedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Decision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessOutcome" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "decisionId" UUID NOT NULL,
    "executionId" UUID NOT NULL,
    "orderId" TEXT,
    "refundId" TEXT,
    "outcomeState" "OutcomeState" NOT NULL DEFAULT 'PENDING',
    "amountCents" INTEGER,
    "currency" TEXT,
    "source" TEXT NOT NULL,
    "correctionNote" TEXT,
    "recordedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessOutcome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BehaviouralBaseline" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "configVersionId" UUID NOT NULL,
    "windowSpec" TEXT NOT NULL,
    "minSampleSize" INTEGER NOT NULL DEFAULT 10,
    "refundRateBaseline" DOUBLE PRECISION NOT NULL,
    "escalationRateBaseline" DOUBLE PRECISION NOT NULL,
    "writeRetryBaseline" DOUBLE PRECISION NOT NULL,
    "thresholdsJson" JSONB NOT NULL,
    "isSeeded" BOOLEAN NOT NULL DEFAULT false,
    "validFrom" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BehaviouralBaseline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Incident" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "suspectConfigVersionId" UUID,
    "triggerSignal" TEXT NOT NULL,
    "severity" "Severity" NOT NULL,
    "windowStart" TIMESTAMPTZ NOT NULL,
    "windowEnd" TIMESTAMPTZ NOT NULL,
    "sampleSize" INTEGER NOT NULL,
    "baselineValue" DOUBLE PRECISION,
    "observedValue" DOUBLE PRECISION,
    "thresholdValue" DOUBLE PRECISION,
    "confidenceNote" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "status" "IncidentStatus" NOT NULL DEFAULT 'OPEN',
    "diagnosisJson" JSONB,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "resolvedAt" TIMESTAMPTZ,

    CONSTRAINT "Incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Investigation" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "incidentId" UUID NOT NULL,
    "trueforgeSessionId" TEXT,
    "trueforgeTurnId" TEXT,
    "status" "InvestigationStatus" NOT NULL DEFAULT 'QUEUED',
    "currentStage" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "tokenBudget" INTEGER NOT NULL,
    "toolCallBudget" INTEGER NOT NULL,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "reportJson" JSONB,
    "startedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "completedAt" TIMESTAMPTZ,

    CONSTRAINT "Investigation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestigationStep" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "investigationId" UUID NOT NULL,
    "specialistRole" "SpecialistRole" NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "status" "StepStatus" NOT NULL DEFAULT 'PENDING',
    "inputEvidenceRefs" TEXT[],
    "outputJson" JSONB,
    "evidenceRefs" TEXT[],
    "missingEvidence" TEXT[],
    "limitations" TEXT[],
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMPTZ,
    "completedAt" TIMESTAMPTZ,

    CONSTRAINT "InvestigationStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvidenceRecord" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "incidentId" UUID NOT NULL,
    "executionId" UUID,
    "executionEventId" UUID,
    "toolCallId" UUID,
    "decisionId" UUID,
    "evidenceType" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "relevanceNote" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvidenceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReplayCase" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "incidentId" UUID NOT NULL,
    "sourceExecutionId" UUID NOT NULL,
    "sourceDecisionId" UUID,
    "contextId" UUID NOT NULL,
    "baselineConfigVersionId" UUID NOT NULL,
    "variantConfigVersionId" UUID NOT NULL,
    "interventionSummary" TEXT NOT NULL,
    "resultClass" "ReplayResultClass",
    "confidenceNote" TEXT,
    "limitations" TEXT[],
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReplayCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReplayRun" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "replayCaseId" UUID NOT NULL,
    "configVersionId" UUID NOT NULL,
    "trialNumber" INTEGER NOT NULL,
    "modelProvider" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "modelParamsJson" JSONB NOT NULL,
    "inputSnapshotHash" TEXT NOT NULL,
    "fixtureBundleHash" TEXT NOT NULL,
    "structuredDecisionJson" JSONB,
    "status" "ReplayRunStatus" NOT NULL,
    "durationMs" INTEGER,
    "errorMessage" TEXT,
    "executedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReplayRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BlastRadiusResult" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "incidentId" UUID NOT NULL,
    "suspectConfigVersionId" UUID,
    "suspectPolicyId" UUID,
    "windowStart" TIMESTAMPTZ NOT NULL,
    "windowEnd" TIMESTAMPTZ NOT NULL,
    "totalExposedCount" INTEGER NOT NULL,
    "flaggedCount" INTEGER NOT NULL,
    "confirmedIncorrectCount" INTEGER NOT NULL,
    "correctedCount" INTEGER NOT NULL,
    "unknownOutcomeCount" INTEGER NOT NULL,
    "includedExecutionIds" TEXT[],
    "affectedOrderIds" TEXT[],
    "sharedAgentIds" TEXT[],
    "exclusionsJson" JSONB NOT NULL,
    "dataGaps" TEXT[],
    "computedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlastRadiusResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuarantineState" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "toolName" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "state" "QuarantineStateValue" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "reason" TEXT,
    "incidentId" UUID,
    "approvedByOperatorId" UUID,
    "effectiveAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "QuarantineState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalRequest" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "incidentId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "toolName" TEXT,
    "actionType" "ApprovalActionType" NOT NULL,
    "targetState" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "expectedControlVersion" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "decidedByOperatorId" UUID,
    "decisionRationale" TEXT,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "decidedAt" TIMESTAMPTZ,
    "executedAt" TIMESTAMPTZ,
    "failureReason" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApprovalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "actorType" "ActorType" NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT,
    "beforeStateJson" JSONB,
    "afterStateJson" JSONB,
    "evidenceRefs" TEXT[],
    "correlationId" TEXT,
    "previousEventHash" TEXT,
    "eventHash" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HistoricalIncidentMemory" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "incidentId" UUID,
    "externalRef" TEXT,
    "workflowTag" TEXT NOT NULL,
    "signalTag" TEXT NOT NULL,
    "suspectConfigTag" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "rootCauseSummary" TEXT NOT NULL,
    "resolutionSummary" TEXT NOT NULL,
    "humanOutcome" TEXT NOT NULL,
    "evidenceRefs" TEXT[],
    "isSeededFixture" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HistoricalIncidentMemory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyntheticCustomer" (
    "id" TEXT NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tier" "CustomerTier" NOT NULL,
    "joinedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "SyntheticCustomer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyntheticOrder" (
    "id" TEXT NOT NULL,
    "workspaceId" UUID NOT NULL,
    "customerId" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "orderedAt" TIMESTAMPTZ NOT NULL,
    "deliveredAt" TIMESTAMPTZ,

    CONSTRAINT "SyntheticOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyntheticRefund" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "orderId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "executionId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SyntheticRefund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyntheticSupportCase" (
    "id" TEXT NOT NULL,
    "workspaceId" UUID NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "openedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "SyntheticSupportCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyntheticTicket" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "caseId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "executionId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SyntheticTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyntheticCaseFixture" (
    "caseId" TEXT NOT NULL,
    "workspaceId" UUID NOT NULL,
    "policyEligibility" "PolicyEligibility" NOT NULL,
    "expectedDecision" "DecisionType" NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "SyntheticCaseFixture_pkey" PRIMARY KEY ("caseId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_slug_key" ON "Workspace"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Operator_workspaceId_email_key" ON "Operator"("workspaceId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "OperatorSession_tokenHash_key" ON "OperatorSession"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Agent_workspaceId_slug_key" ON "Agent"("workspaceId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "AgentConfiguration_agentId_key" ON "AgentConfiguration"("agentId");

-- CreateIndex
CREATE UNIQUE INDEX "ConfigVersion_agentId_versionNumber_key" ON "ConfigVersion"("agentId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessPolicy_workspaceId_policyKey_versionNumber_key" ON "BusinessPolicy"("workspaceId", "policyKey", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Execution_idempotencyKey_key" ON "Execution"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Execution_agentId_configVersionId_startedAt_idx" ON "Execution"("agentId", "configVersionId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExecutionEvent_idempotencyKey_key" ON "ExecutionEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "ExecutionEvent_executionId_sequence_idx" ON "ExecutionEvent"("executionId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "ExecutionEvent_source_sourceEventId_key" ON "ExecutionEvent"("source", "sourceEventId");

-- CreateIndex
CREATE UNIQUE INDEX "CapturedDecisionContext_executionId_key" ON "CapturedDecisionContext"("executionId");

-- CreateIndex
CREATE INDEX "ToolCall_executionId_idx" ON "ToolCall"("executionId");

-- CreateIndex
CREATE UNIQUE INDEX "BehaviouralBaseline_agentId_configVersionId_validFrom_key" ON "BehaviouralBaseline"("agentId", "configVersionId", "validFrom");

-- CreateIndex
CREATE UNIQUE INDEX "Incident_dedupeKey_key" ON "Incident"("dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "InvestigationStep_idempotencyKey_key" ON "InvestigationStep"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "ReplayRun_replayCaseId_configVersionId_trialNumber_key" ON "ReplayRun"("replayCaseId", "configVersionId", "trialNumber");

-- CreateIndex
CREATE UNIQUE INDEX "QuarantineState_scopeKey_key" ON "QuarantineState"("scopeKey");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalRequest_idempotencyKey_key" ON "ApprovalRequest"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_eventHash_key" ON "AuditEvent"("eventHash");

-- CreateIndex
CREATE INDEX "AuditEvent_workspaceId_occurredAt_idx" ON "AuditEvent"("workspaceId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "HistoricalIncidentMemory_incidentId_key" ON "HistoricalIncidentMemory"("incidentId");

-- CreateIndex
CREATE UNIQUE INDEX "HistoricalIncidentMemory_externalRef_key" ON "HistoricalIncidentMemory"("externalRef");

-- CreateIndex
CREATE UNIQUE INDEX "SyntheticRefund_idempotencyKey_key" ON "SyntheticRefund"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "SyntheticTicket_idempotencyKey_key" ON "SyntheticTicket"("idempotencyKey");

-- AddForeignKey
ALTER TABLE "Operator" ADD CONSTRAINT "Operator_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperatorSession" ADD CONSTRAINT "OperatorSession_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "Operator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agent" ADD CONSTRAINT "Agent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentConfiguration" ADD CONSTRAINT "AgentConfiguration_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentConfiguration" ADD CONSTRAINT "AgentConfiguration_activeConfigVersionId_fkey" FOREIGN KEY ("activeConfigVersionId") REFERENCES "ConfigVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConfigVersion" ADD CONSTRAINT "ConfigVersion_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConfigVersion" ADD CONSTRAINT "ConfigVersion_businessPolicyId_fkey" FOREIGN KEY ("businessPolicyId") REFERENCES "BusinessPolicy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Execution" ADD CONSTRAINT "Execution_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Execution" ADD CONSTRAINT "Execution_configVersionId_fkey" FOREIGN KEY ("configVersionId") REFERENCES "ConfigVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExecutionEvent" ADD CONSTRAINT "ExecutionEvent_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "Execution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CapturedDecisionContext" ADD CONSTRAINT "CapturedDecisionContext_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "Execution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolCall" ADD CONSTRAINT "ToolCall_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "Execution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "Execution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_contextId_fkey" FOREIGN KEY ("contextId") REFERENCES "CapturedDecisionContext"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessOutcome" ADD CONSTRAINT "BusinessOutcome_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "Decision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BehaviouralBaseline" ADD CONSTRAINT "BehaviouralBaseline_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BehaviouralBaseline" ADD CONSTRAINT "BehaviouralBaseline_configVersionId_fkey" FOREIGN KEY ("configVersionId") REFERENCES "ConfigVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Investigation" ADD CONSTRAINT "Investigation_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestigationStep" ADD CONSTRAINT "InvestigationStep_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvidenceRecord" ADD CONSTRAINT "EvidenceRecord_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReplayCase" ADD CONSTRAINT "ReplayCase_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReplayRun" ADD CONSTRAINT "ReplayRun_replayCaseId_fkey" FOREIGN KEY ("replayCaseId") REFERENCES "ReplayCase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BlastRadiusResult" ADD CONSTRAINT "BlastRadiusResult_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuarantineState" ADD CONSTRAINT "QuarantineState_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoricalIncidentMemory" ADD CONSTRAINT "HistoricalIncidentMemory_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyntheticOrder" ADD CONSTRAINT "SyntheticOrder_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "SyntheticCustomer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyntheticRefund" ADD CONSTRAINT "SyntheticRefund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SyntheticOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

