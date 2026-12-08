-- TASK-066 (api-contract "Role configuration — musician roles become data", 2026-12-07): musician
-- (person) roles become rows of a new table "musician_role", so partners can add, rename, reorder and
-- hide them in the app. The columns that stored a role in the Postgres enum "CostType" become text
-- (person roles: text[]), so they can hold configured role keys as well as the fixed types
-- (OTHER_ROLE, internal roles, expense categories), which stay fixed in the code.
--
-- Additive and data-preserving:
--   1. "musician_role" is created and filled with the 13 current person roles: their current keys,
--      the FI/EN labels the UI showed (frontend i18n), the current PERSON_ROLES order, all active.
--   2. cost_line.type, lineup_line.type, purchase_order_line.type and person.roles are converted in
--      place with a plain cast (enum label -> the same text). No row, value or order changes;
--      updated_at is not touched (format change, not an edit).
--   3. The enum type "CostType" is no longer used by any column and is dropped (a type holds no data).
-- Reversible: as long as only the original keys are used, the columns can be cast back to a
-- recreated enum. Prisma runs this file as one implicit transaction.

-- 1. Musician roles
CREATE TABLE "musician_role" (
    "key" TEXT NOT NULL,
    "name_fi" TEXT NOT NULL,
    "name_en" TEXT,
    "sort_order" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "musician_role_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "musician_role_key_format" CHECK ("key" ~ '^[A-Z0-9_]{1,40}$')
);

CREATE INDEX "musician_role_sort_order_idx" ON "musician_role"("sort_order");

-- FI names are unique case-insensitively (the app reports DUPLICATE before this index is hit).
CREATE UNIQUE INDEX "musician_role_name_fi_lower_key" ON "musician_role"(lower(btrim("name_fi")));

INSERT INTO "musician_role" ("key", "name_fi", "name_en", "sort_order", "active", "updated_at") VALUES
    ('VOC', 'Laulu', 'Vocals', 0, true, CURRENT_TIMESTAMP),
    ('BACKING_VOC', 'Taustalaulu', 'Backing vocals', 1, true, CURRENT_TIMESTAMP),
    ('VOC_KEYS', 'Laulu & koskettimet', 'Vocal & Keys', 2, true, CURRENT_TIMESTAMP),
    ('BASS', 'Basso', 'Bass', 3, true, CURRENT_TIMESTAMP),
    ('GUITAR', 'Kitara', 'Guitar', 4, true, CURRENT_TIMESTAMP),
    ('DRUMS', 'Rummut', 'Drums', 5, true, CURRENT_TIMESTAMP),
    ('KEYS', 'Koskettimet', 'Keys', 6, true, CURRENT_TIMESTAMP),
    ('MIX', 'Miksaus', 'Mixing', 7, true, CURRENT_TIMESTAMP),
    ('SAX', 'Saksofoni', 'Saxophone', 8, true, CURRENT_TIMESTAMP),
    ('TRUMPET', 'Trumpetti', 'Trumpet', 9, true, CURRENT_TIMESTAMP),
    ('TROMBONE', 'Pasuuna', 'Trombone', 10, true, CURRENT_TIMESTAMP),
    ('VIOLIN', 'Viulu', 'Violin', 11, true, CURRENT_TIMESTAMP),
    ('DJ', 'DJ', 'DJ', 12, true, CURRENT_TIMESTAMP);

-- 2. Role columns: enum -> text, same values (in place, nothing is copied or dropped)
ALTER TABLE "cost_line" ALTER COLUMN "type" TYPE TEXT USING ("type"::text);
ALTER TABLE "lineup_line" ALTER COLUMN "type" TYPE TEXT USING ("type"::text);
ALTER TABLE "purchase_order_line" ALTER COLUMN "type" TYPE TEXT USING ("type"::text);
ALTER TABLE "person" ALTER COLUMN "roles" DROP DEFAULT;
ALTER TABLE "person" ALTER COLUMN "roles" TYPE TEXT[] USING ("roles"::text[]);
ALTER TABLE "person" ALTER COLUMN "roles" SET DEFAULT ARRAY[]::TEXT[];

-- Same key format as musician_role.key (every former enum label matches it).
ALTER TABLE "cost_line" ADD CONSTRAINT "cost_line_type_format" CHECK ("type" ~ '^[A-Z0-9_]{1,40}$');
ALTER TABLE "lineup_line" ADD CONSTRAINT "lineup_line_type_format" CHECK ("type" ~ '^[A-Z0-9_]{1,40}$');
ALTER TABLE "purchase_order_line" ADD CONSTRAINT "purchase_order_line_type_format" CHECK ("type" ~ '^[A-Z0-9_]{1,40}$');

-- 3. The enum is unused now
DROP TYPE "CostType";
