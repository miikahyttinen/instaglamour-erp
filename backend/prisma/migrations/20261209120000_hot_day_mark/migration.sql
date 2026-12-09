-- TASK-071 (api-contract "Manual hot-day marks (owner request 2026-12-09)"): partners can mark a date
-- hot or not hot by hand; a mark overrides the automatic hot-day rules for that date.
-- Additive only: a new, empty table. No existing data changes.
CREATE TABLE "hot_day_mark" (
    "date" DATE NOT NULL,
    "hot" BOOLEAN NOT NULL,
    "set_by" UUID NOT NULL,
    "set_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hot_day_mark_pkey" PRIMARY KEY ("date")
);

ALTER TABLE "hot_day_mark" ADD CONSTRAINT "hot_day_mark_set_by_fkey"
  FOREIGN KEY ("set_by") REFERENCES "partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
