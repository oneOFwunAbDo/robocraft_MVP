-- CreateTable
CREATE TABLE "inbox_watch" (
    "tenant_id" UUID NOT NULL,
    "every_minutes" INTEGER NOT NULL,
    "seen" JSONB NOT NULL DEFAULT '[]',
    "last_checked_at" TIMESTAMPTZ,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "inbox_watch_pkey" PRIMARY KEY ("tenant_id")
);

