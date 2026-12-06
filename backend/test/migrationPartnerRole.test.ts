/**
 * Migration 20261206120000_partner_role (TASK-064): new column partner.role (enum PARTNER | ACCOUNTANT);
 * every existing partner (active or not) becomes PARTNER and nothing else changes. Runs the real
 * migration files in a scratch schema inside a transaction that is rolled back. Synthetic data only.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client.js';
import { closeTestDb, testDb } from './helpers.js';

const MIGRATIONS = path.resolve(import.meta.dirname, '../prisma/migrations');
const UNDER_TEST = '20261206120000_partner_role';
const BEFORE = readdirSync(MIGRATIONS)
  .filter((m) => /^\d{14}_/.test(m) && m < UNDER_TEST)
  .sort();
const SCHEMA = 'migration_test_partner_role';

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

class Rollback extends Error {}

type Row = Record<string, unknown>;

async function migrate(): Promise<{ before: Row[]; after: Row[]; inserted: Row[] }> {
  let result: { before: Row[]; after: Row[]; inserted: Row[] } | undefined;
  await expect(
    testDb().$transaction(
      async (tx) => {
        const x = (sql: string) => tx.$executeRawUnsafe(sql);
        await x(`CREATE SCHEMA "${SCHEMA}"`);
        await x(`SET LOCAL search_path TO "${SCHEMA}", public`);
        for (const m of BEFORE) await run(tx, m);

        for (const [n, active] of [
          [1, true],
          [2, false],
        ] as const) {
          await x(`INSERT INTO "person" ("id", "name", "updated_at") VALUES ('${id(n)}', 'Person ${n}', now())`);
          await x(
            `INSERT INTO "partner" ("id", "person_id", "email", "active", "updated_at")
             VALUES ('${id(100 + n)}', '${id(n)}', 'partner.${n}@example.com', ${active}, now())`,
          );
        }
        const cols = `"id"::text, "email", "active", "language"::text`;
        const before = await tx.$queryRawUnsafe<Row[]>(`SELECT ${cols} FROM "partner" ORDER BY "id"`);

        await run(tx, UNDER_TEST);

        const after = await tx.$queryRawUnsafe<Row[]>(`SELECT ${cols}, "role"::text FROM "partner" ORDER BY "id"`);
        // A new row without a role gets the default; ACCOUNTANT is accepted.
        await x(`INSERT INTO "person" ("id", "name", "updated_at") VALUES ('${id(3)}', 'Person 3', now())`);
        await x(
          `INSERT INTO "partner" ("id", "person_id", "email", "role", "updated_at")
           VALUES ('${id(103)}', '${id(3)}', 'accountant@example.com', 'ACCOUNTANT', now())`,
        );
        const inserted = await tx.$queryRawUnsafe<Row[]>(`SELECT "id"::text, "role"::text FROM "partner" WHERE "id" = '${id(103)}'`);
        result = { before, after, inserted };
        throw new Rollback();
      },
      { timeout: 60_000 },
    ),
  ).rejects.toBeInstanceOf(Rollback);
  return result!;
}

afterAll(closeTestDb);

describe(`migration ${UNDER_TEST}`, () => {
  it('existing partners (active or not) become PARTNER; nothing else changes; ACCOUNTANT can be stored', async () => {
    const { before, after, inserted } = await migrate();
    expect(after).toEqual(before.map((row) => ({ ...row, role: 'PARTNER' })));
    expect(after.map((r) => r.active)).toEqual([true, false]);
    expect(inserted).toEqual([{ id: id(103), role: 'ACCOUNTANT' }]);
  });
});
