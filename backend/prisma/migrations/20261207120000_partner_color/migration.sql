-- TASK-065: partner colour badges (api-contract "Partner colour badges", 2026-12-07). Additive only:
-- a nullable column, existing partners get null (no colour); no data is removed.

-- CreateEnum
CREATE TYPE "PartnerColor" AS ENUM ('RED', 'ORANGE', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE', 'PINK', 'TEAL');

-- AlterTable
ALTER TABLE "partner" ADD COLUMN "color" "PartnerColor";
