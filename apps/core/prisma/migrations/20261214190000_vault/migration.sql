-- CreateTable
CREATE TABLE "vault_entry" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "hint" TEXT NOT NULL,
    "site" TEXT,
    "sealed" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vault_entry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vault_entry_tenant_id_idx" ON "vault_entry"("tenant_id");

