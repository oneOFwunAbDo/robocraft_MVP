-- AlterTable
ALTER TABLE "outbox_event" ADD COLUMN     "claimed_at" TIMESTAMPTZ;
