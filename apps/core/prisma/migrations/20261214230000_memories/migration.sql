-- CreateTable
CREATE TABLE "memory" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "member_id" UUID,
    "text" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'friday',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "memory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "memory_tenant_id_idx" ON "memory"("tenant_id");
