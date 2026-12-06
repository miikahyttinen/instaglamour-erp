-- TASK-064: accountant role (api-contract "Accountant role", 2026-12-06). Additive only: every
-- existing partner gets the default role PARTNER; no data is removed.

-- CreateEnum
CREATE TYPE "PartnerRole" AS ENUM ('PARTNER', 'ACCOUNTANT');

-- AlterTable
ALTER TABLE "partner" ADD COLUMN "role" "PartnerRole" NOT NULL DEFAULT 'PARTNER';
