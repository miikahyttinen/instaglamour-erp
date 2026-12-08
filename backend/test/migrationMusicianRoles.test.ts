/**
 * Migration 20261207130000_musician_roles (TASK-066): creates musician_role with the 13 current
 * person roles and converts cost_line.type, lineup_line.type, purchase_order_line.type and
 * person.roles from the "CostType" enum to text in place. Every existing row must be exactly the same
 * afterwards (all columns, incl. updated_at, array order and odd stored values). Runs the real
 * migration files: the older ones build a scratch schema (dropped afterwards), then data is added and
 * this migration runs inside a transaction that is rolled back. Synthetic data only.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client.js';
import { INITIAL_MUSICIAN_ROLES } from '../src/musicianRoles/store.js';
import { closeTestDb, testDb } from './helpers.js';
import { COST_TYPES_BEFORE_TASK066, PERSON_ROLES_BEFORE_TASK066 } from './legacyCostTypes.js';

const MIGRATIONS = path.resolve(import.meta.dirname, '../prisma/migrations');
const UNDER_TEST = '20261207130000_musician_roles';
const BEFORE = readdirSync(MIGRATIONS)
  .filter((m) => /^\d{14}_/.test(m) && m < UNDER_TEST)
  .sort();
const SCHEMA = 'migration_test_task066';

/** Split a migration file into statements (the files have no functions or strings containing ';'). */
function statements(migration: string): string[] {
  const sql = readFileSync(path.join(MIGRATIONS, migration, 'migration.sql'), 'utf8');
  return sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

async function run(tx: Prisma.TransactionClient, migration: string): Promise<void> {
  for (const statement of statements(migration)) await tx.$executeRawUnsafe(statement);
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const sqlRoles = (roles: readonly string[]) => `ARRAY[${roles.map((r) => `'${r}'`).join(', ')}]::"CostType"[]`;

class Rollback extends Error {}

type Row = Record<string, unknown>;

/** Every row of the four tables as JSON (enum and text values serialise alike), in id order. */
interface Snapshot {
  people: unknown[];
  costLines: unknown[];
  lineupLines: unknown[];
  poLines: unknown[];
  history: unknown[];
}

interface Result {
  before: Snapshot;
  after: Snapshot;
  roles: Row[];
  columnTypes: Row[];
  enumExists: boolean;
  newPersonRoles: string[];
  newKeyAccepted: boolean;
  badKeyRejected: boolean;
  duplicateNameRejected: boolean;
}

/** People: [n, roles] — incl. no roles, all roles, a non-standard order and OTHER_ROLE (kept as is). */
const PEOPLE: [number, readonly string[]][] = [
  [1, []],
  [2, ['VOC']],
  [3, PERSON_ROLES_BEFORE_TASK066],
  [4, ['DJ', 'BASS', 'VOC']],
  [5, ['VOC_KEYS', 'OTHER_ROLE']],
];

async function snapshot(tx: Prisma.TransactionClient): Promise<Snapshot> {
  const rows = async (table: string) =>
    (await tx.$queryRawUnsafe<{ row: unknown }[]>(`SELECT to_jsonb(t) AS "row" FROM "${table}" AS t ORDER BY t."id"`)).map((r) => r.row);
  return {
    people: await rows('person'),
    costLines: await rows('cost_line'),
    lineupLines: await rows('lineup_line'),
    poLines: await rows('purchase_order_line'),
    history: await rows('event_history'),
  };
}

async function migrate(): Promise<Result> {
  let result: Result | undefined;
  await expect(
    rollbackOnly(testDb().$transaction(
      async (tx) => {
        const x = (sql: string) => tx.$executeRawUnsafe(sql);
        const q = <T = Row>(sql: string) => tx.$queryRawUnsafe<T[]>(sql);
        await x(`SET LOCAL search_path TO "${SCHEMA}", public`);

        // ---- populated database (as it looks before TASK-066)
        for (const [n, roles] of PEOPLE) {
          await x(
            `INSERT INTO "person" ("id", "name", "active", "roles", "updated_at") VALUES ('${id(n)}', 'Person ${n}', ${n !== 5}, ${sqlRoles(roles)}, '2026-01-0${n} 12:00:00')`,
          );
        }
        await x(`INSERT INTO "person" ("id", "name", "updated_at") VALUES ('${id(9)}', 'Partner A', '2026-01-09 12:00:00')`);
        await x(`INSERT INTO "partner" ("id", "person_id", "email", "updated_at") VALUES ('${id(100)}', '${id(9)}', 'partner.a@example.com', now())`);
        for (const [n, deleted] of [
          [201, false],
          [202, true],
        ] as const) {
          await x(
            `INSERT INTO "event" ("id", "start_date", "status", "lineup_name", "venue", "seller_id", "producer_id", "price_cents", "deleted_at", "updated_at")
             VALUES ('${id(n)}', '2026-06-01', 'SOLD', 'Lineup A', 'Venue X', '${id(100)}', '${id(100)}', 100000, ${deleted ? 'now()' : 'NULL'}, now())`,
          );
        }
        // One cost line of every former enum value (some with people, paid, load-in data), plus
        // duplicates and lines on a deleted event.
        let n = 300;
        for (const [i, type] of COST_TYPES_BEFORE_TASK066.entries()) {
          for (const eventN of i % 3 === 0 ? [201, 202] : [201]) {
            n++;
            const person = i % 2 === 0 ? `'${id(1 + (i % 5))}'` : 'NULL';
            const musician = i < 14;
            await x(
              `INSERT INTO "cost_line" ("id", "event_id", "type", "person_id", "description", "budgeted_cents", "joins_load_in",
                                        "load_in_deduction_applied_cents", "actual_cents", "paid_at", "paid_by", "created_at", "updated_at")
               VALUES ('${id(n)}', '${id(eventN)}', '${type}', ${person}, ${type.startsWith('OTHER') ? "'Item 1'" : 'NULL'}, ${n * 100},
                       ${musician ? (n % 2 === 0 ? 'true' : 'false') : 'NULL'}, ${musician && n % 2 === 1 ? 10000 : 'NULL'},
                       ${n % 4 === 0 ? n * 100 : 'NULL'}, ${n % 4 === 0 ? "'2026-02-01 10:00:00'" : 'NULL'}, ${n % 4 === 0 ? `'${id(100)}'` : 'NULL'},
                       '2026-01-01 10:00:0${n % 10}', '2026-01-02 12:00:00')`,
            );
          }
        }
        await x(
          `INSERT INTO "purchase_order" ("id", "number", "seq", "person_id", "total_cents", "updated_at")
           VALUES ('${id(600)}', 'po-600', 600, '${id(2)}', 30000, now())`,
        );
        for (const [i, type] of ['VOC', 'OTHER_ROLE', 'DJ', 'VOC_KEYS'].entries()) {
          await x(
            `INSERT INTO "purchase_order_line" ("id", "purchase_order_id", "cost_line_id", "cost_line_ref", "event_id", "type", "amount_cents", "base_cents", "position", "updated_at")
             VALUES ('${id(601 + i)}', '${id(600)}', NULL, '${id(601 + i)}', '${id(201)}', '${type}', 10000, 10000, ${i}, '2026-01-03 12:00:00')`,
          );
        }
        for (const [t, name] of [
          [700, 'Lineup A'],
          [720, 'Lineup B'],
        ] as const) {
          await x(`INSERT INTO "lineup_template" ("id", "name", "updated_at") VALUES ('${id(t)}', '${name}', now())`);
          for (const [position, type] of ['VOC', 'BASS', 'BASS', 'OTHER_ROLE', 'OFFICE', 'SALES', 'FUEL'].entries()) {
            await x(
              `INSERT INTO "lineup_line" ("id", "template_id", "position", "type", "default_cents", "description", "updated_at")
               VALUES ('${id(t + 1 + position)}', '${id(t)}', ${position}, '${type}', ${1000 * (position + 1)},
                       ${type === 'OTHER_ROLE' ? "'Role 1'" : 'NULL'}, '2026-01-04 12:00:00')`,
            );
          }
        }
        await x(
          `INSERT INTO "event_history" ("id", "event_id", "type", "partner_id", "details", "updated_at")
           VALUES ('${id(801)}', '${id(201)}', 'COST_ADDED', '${id(100)}', '{"type": "PIANO", "costLineId": "${id(301)}"}', now())`,
        );

        const before = await snapshot(tx);
        await run(tx, UNDER_TEST);
        const after = await snapshot(tx);

        const roles = await q(`SELECT "key", "name_fi", "name_en", "sort_order", "active" FROM "musician_role" ORDER BY "sort_order"`);
        const columnTypes = await q(
          `SELECT "table_name"::text AS "table", "column_name"::text AS "column", "data_type"::text AS "type", "udt_name"::text AS "udt"
           FROM information_schema.columns
           WHERE "table_schema" = '${SCHEMA}' AND ("column_name", "table_name") IN (('type', 'cost_line'), ('type', 'lineup_line'), ('type', 'purchase_order_line'), ('roles', 'person'))
           ORDER BY 1, 2`,
        );
        const [enumRow] = await q<{ n: number }>(
          `SELECT COUNT(*)::int AS "n" FROM pg_type WHERE "typname" = 'CostType' AND "typnamespace" = '${SCHEMA}'::regnamespace`,
        );

        // The columns now take any key of the right format (configured roles are checked by the app).
        await x(`INSERT INTO "person" ("id", "name", "updated_at") VALUES ('${id(10)}', 'Person 10', now())`);
        const [fresh] = await q<{ roles: string[] }>(`SELECT "roles" FROM "person" WHERE "id" = '${id(10)}'`);
        await x(`INSERT INTO "musician_role" ("key", "name_fi", "sort_order", "updated_at") VALUES ('ROLE_X', 'Rooli X', 13, now())`);
        await x(`UPDATE "cost_line" SET "type" = 'ROLE_X' WHERE "id" = '${id(302)}'`);
        const [changed] = await q<{ type: string }>(`SELECT "type" FROM "cost_line" WHERE "id" = '${id(302)}'`);
        const rejected = async (sql: string) => {
          await x('SAVEPOINT probe');
          try {
            await x(sql);
            await x('RELEASE SAVEPOINT probe');
            return false;
          } catch {
            await x('ROLLBACK TO SAVEPOINT probe');
            return true;
          }
        };
        const badKeyRejected =
          (await rejected(`UPDATE "cost_line" SET "type" = 'bad key' WHERE "id" = '${id(302)}'`)) &&
          (await rejected(`INSERT INTO "musician_role" ("key", "name_fi", "sort_order", "updated_at") VALUES ('lower', 'X', 14, now())`));
        const duplicateNameRejected = await rejected(
          `INSERT INTO "musician_role" ("key", "name_fi", "sort_order", "updated_at") VALUES ('ROLE_Y', ' laulu ', 15, now())`,
        );

        result = {
          before,
          after,
          roles,
          columnTypes,
          enumExists: enumRow!.n > 0,
          newPersonRoles: fresh!.roles,
          newKeyAccepted: changed!.type === 'ROLE_X',
          badKeyRejected,
          duplicateNameRejected,
        };
        throw new Rollback();
      },
      { timeout: 120_000 },
    )),
  ).rejects.toBeInstanceOf(Rollback);
  return result!;
}

/** Any error but the deliberate Rollback fails the test with its own message. */
async function rollbackOnly(transaction: Promise<unknown>): Promise<unknown> {
  try {
    return await transaction;
  } catch (err) {
    if (err instanceof Rollback) throw err;
    throw new Error(`migration test failed: ${(err as Error).message}`, { cause: err });
  }
}

/**
 * The schema as before TASK-066, committed: Postgres doesn't let a transaction use an enum value
 * added in the same transaction (VOC_KEYS, 20261107130000), so this can't share the rolled-back one.
 */
async function createSchemaBefore(): Promise<void> {
  await testDb().$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await testDb().$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`CREATE SCHEMA "${SCHEMA}"`);
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${SCHEMA}", public`);
      for (const m of BEFORE) await run(tx, m);
    },
    { timeout: 120_000 },
  );
}

let r: Result;

beforeAll(async () => {
  await createSchemaBefore();
  r = await migrate();
});

afterAll(async () => {
  await testDb().$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await closeTestDb();
});

describe(`migration ${UNDER_TEST}`, () => {
  it('keeps every cost line, lineup line, PO line, person role and history entry exactly as it was', () => {

    // The data really is there (not two empty snapshots)
    expect(r.before.people).toHaveLength(PEOPLE.length + 1);
    expect(r.before.costLines.length).toBeGreaterThan(COST_TYPES_BEFORE_TASK066.length);
    expect(r.before.lineupLines).toHaveLength(14);
    expect(r.before.poLines).toHaveLength(4);
    // Every column of every row unchanged (values, nulls, timestamps incl. updated_at, array order)
    expect(r.after).toEqual(r.before);
    // e.g. person roles keep their stored order and even an odd OTHER_ROLE value
    const roles = (r.after.people as { name: string; roles: string[] }[]).map((p) => [p.name, p.roles]);
    expect(roles).toContainEqual(['Person 4', ['DJ', 'BASS', 'VOC']]);
    expect(roles).toContainEqual(['Person 5', ['VOC_KEYS', 'OTHER_ROLE']]);
    expect((r.after.costLines as { type: string }[]).map((c) => c.type)).toEqual(
      expect.arrayContaining([...COST_TYPES_BEFORE_TASK066]),
    );
  });

  it('creates the 13 current roles with their keys, UI labels and order, all active', () => {
    expect(r.roles).toEqual(
      PERSON_ROLES_BEFORE_TASK066.map((key, i) => {
        const initial = INITIAL_MUSICIAN_ROLES[i]!;
        expect(initial.key).toBe(key);
        return { key, name_fi: initial.nameFi, name_en: initial.nameEn, sort_order: i, active: true };
      }),
    );
    expect(r.roles.slice(0, 3)).toEqual([
      { key: 'VOC', name_fi: 'Laulu', name_en: 'Vocals', sort_order: 0, active: true },
      { key: 'BACKING_VOC', name_fi: 'Taustalaulu', name_en: 'Backing vocals', sort_order: 1, active: true },
      { key: 'VOC_KEYS', name_fi: 'Laulu & koskettimet', name_en: 'Vocal & Keys', sort_order: 2, active: true },
    ]);
  });

  it('turns the role columns into text, drops the unused enum and accepts configured keys', () => {
    expect(r.columnTypes).toEqual([
      { table: 'cost_line', column: 'type', type: 'text', udt: 'text' },
      { table: 'lineup_line', column: 'type', type: 'text', udt: 'text' },
      { table: 'person', column: 'roles', type: 'ARRAY', udt: '_text' },
      { table: 'purchase_order_line', column: 'type', type: 'text', udt: 'text' },
    ]);
    expect(r.enumExists).toBe(false);
    expect(r.newPersonRoles).toEqual([]);
    expect(r.newKeyAccepted).toBe(true);
    expect(r.badKeyRejected).toBe(true);
    expect(r.duplicateNameRejected).toBe(true);
  });
});
