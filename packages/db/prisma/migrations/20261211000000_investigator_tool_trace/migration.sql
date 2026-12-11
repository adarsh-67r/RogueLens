-- What the investigator looked up: one entry per evidence tool call.
ALTER TABLE "Investigation" ADD COLUMN "toolTraceJson" JSONB NOT NULL DEFAULT '[]';
