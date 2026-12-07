/**
 * Partner colour badges (docs/api-contract.md "Partner colour badges", 2026-12-07; TASK-065):
 * Partner.color in the DTOs, PATCH /api/people/{id}/partner, the seed/import `color`, and the
 * migration. Synthetic data only (BR-090).
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadSeed, readSeedFile } from '../seed/load.js';
import { validateSeed } from '../seed/schema.js';
import { PARTNER_COLORS } from '../src/domain/enums.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { revokePartner } from '../src/partners/store.js';
import { call, startSession, UNKNOWN_ID, type Json, type Session } from './eventFixtures.js';
import { closeTestDb, login, resetDb, testDb } from './helpers.js';

afterAll(closeTestDb);

// ======================================================================== API
describe('Partner.color in the API', () => {
  let s: Session; // signed in as Partner A; partners A, B, C; people 1–3
  let acc: Session; // signed in as Accountant A
  let accountant: { id: string; personId: string };

  beforeEach(async () => {
    await resetDb();
    s = await startSession();
    accountant = await testDb().partner.create({
      data: { email: 'accountant@example.com', role: 'ACCOUNTANT', person: { create: { name: 'Accountant A' } } },
    });
    acc = { ...s, cookie: await login(s.app, 'accountant@example.com') };
  });
  afterEach(async () => {
    await s.app.close();
  });

  const patchColor = (personId: string, payload: unknown, session: Session = s) =>
    call(session, 'PATCH', `/api/people/${personId}/partner`, payload);

  describe('DTO shape', () => {
    it('is null by default in /api/me, /api/reference.partners and Person.partner', async () => {
      expect((await call(s, 'GET', '/api/me')).json()).toMatchObject({ id: s.world.a.id, color: null });
      const ref = (await call(s, 'GET', '/api/reference')).json<{ partners: { name: string; color: string | null }[] }>();
      expect(ref.partners.map((p) => p.color)).toEqual([null, null, null, null]);
      const people = (await call(s, 'GET', '/api/people?active=all')).json<Json[]>();
      expect(people.find((p) => p.name === 'Partner B').partner).toEqual({
        id: s.world.b.id,
        email: 'partner.b@example.com',
        active: true,
        role: 'PARTNER',
        color: null,
      });
      expect(people.find((p) => p.name === 'Person 1').partner).toBeNull();
    });

    it('shows a set colour everywhere a Partner or Person.partner is returned', async () => {
      await testDb().partner.update({ where: { id: s.world.a.id }, data: { color: 'TEAL' } });
      await testDb().partner.update({ where: { id: accountant.id }, data: { color: 'PINK' } });

      expect((await call(s, 'GET', '/api/me')).json().color).toBe('TEAL');
      expect((await call(acc, 'GET', '/api/me')).json().color).toBe('PINK');
      expect((await call(s, 'PATCH', '/api/me', { language: 'en' })).json().color).toBe('TEAL');

      const ref = (await call(s, 'GET', '/api/reference')).json<{ partners: { name: string; color: string | null }[] }>();
      expect(ref.partners.map((p) => [p.name, p.color])).toEqual([
        ['Accountant A', 'PINK'],
        ['Partner A', 'TEAL'],
        ['Partner B', null],
        ['Partner C', null],
      ]);

      const people = (await call(s, 'GET', '/api/people')).json<Json[]>();
      expect(people.find((p) => p.name === 'Partner A').partner.color).toBe('TEAL');

      // The partner PUT response carries the colour too (and does not reset it).
      const put = await call(s, 'PUT', `/api/people/${accountant.personId}/partner`, {
        email: 'accountant@example.com',
        role: 'ACCOUNTANT',
      });
      expect(put.statusCode).toBe(200);
      expect(put.json().partner.color).toBe('PINK');
    });
  });

  describe('PATCH /api/people/{id}/partner', () => {
    it('sets each colour and returns the Person; another partner may share a colour', async () => {
      for (const color of PARTNER_COLORS) {
        const res = await patchColor(s.world.b.personId, { color });
        expect(res.statusCode).toBe(200);
        expect(res.json()).toMatchObject({
          id: s.world.b.personId,
          name: 'Partner B',
          partner: { id: s.world.b.id, email: 'partner.b@example.com', active: true, role: 'PARTNER', color },
        });
      }
      const same = await patchColor(s.world.c.personId, { color: 'TEAL' });
      expect(same.statusCode).toBe(200);
      expect(same.json().partner.color).toBe('TEAL');
      expect((await testDb().partner.findUniqueOrThrow({ where: { id: s.world.b.id } })).color).toBe('TEAL');
    });

    it('works on yourself, and null clears the colour', async () => {
      expect((await patchColor(s.world.a.personId, { color: 'RED' })).json().partner.color).toBe('RED');
      const res = await patchColor(s.world.a.personId, { color: null });
      expect(res.statusCode).toBe(200);
      expect(res.json().partner.color).toBeNull();
      expect((await call(s, 'GET', '/api/me')).json().color).toBeNull();
    });

    it('does not touch email, role, active or sessions', async () => {
      const db = testDb();
      const before = await db.partner.findUniqueOrThrow({ where: { id: accountant.id } });
      const sessionsBefore = await db.session.count({ where: { partnerId: accountant.id } });
      expect(sessionsBefore).toBe(1);

      const res = await patchColor(accountant.personId, { color: 'YELLOW' });
      expect(res.statusCode).toBe(200);
      const after = await db.partner.findUniqueOrThrow({ where: { id: accountant.id } });
      expect(after).toMatchObject({
        email: before.email,
        role: 'ACCOUNTANT',
        active: true,
        language: before.language,
        grantedById: before.grantedById,
        color: 'YELLOW',
      });
      expect(await db.session.count({ where: { partnerId: accountant.id } })).toBe(sessionsBefore);
      // The accountant's session still works.
      expect((await call(acc, 'GET', '/api/me')).statusCode).toBe(200);
    });

    it('works for an inactive partner and an inactive person', async () => {
      await revokePartner(testDb(), { personId: s.world.c.personId, actorId: s.world.a.id });
      await call(s, 'PATCH', `/api/people/${s.world.c.personId}`, { active: false });
      const res = await patchColor(s.world.c.personId, { color: 'GREEN' });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ active: false, partner: { active: false, color: 'GREEN' } });
    });

    it('400 color: INVALID_VALUE for an unknown value; REQUIRED when missing', async () => {
      for (const color of ['MAGENTA', 'red', '', 3, true, ['RED'], { value: 'RED' }]) {
        const res = await patchColor(s.world.b.personId, { color });
        expect(res.statusCode).toBe(400);
        expect(res.json().error).toMatchObject({ code: 'VALIDATION_ERROR', fields: { color: 'INVALID_VALUE' } });
      }
      const missing = await patchColor(s.world.b.personId, {});
      expect(missing.statusCode).toBe(400);
      expect(missing.json().error.fields).toEqual({ color: 'REQUIRED' });
      expect((await testDb().partner.findUniqueOrThrow({ where: { id: s.world.b.id } })).color).toBeNull();
    });

    it('404 for a person without a partner record, an unknown or malformed id', async () => {
      for (const id of [s.world.p1.id, UNKNOWN_ID, 'not-a-uuid']) {
        const res = await patchColor(id, { color: 'BLUE' });
        expect(res.statusCode).toBe(404);
        expect(res.json().error.code).toBe('NOT_FOUND');
      }
    });

    it('validation comes before existence (400 for a bad value on an unknown person)', async () => {
      const res = await patchColor(UNKNOWN_ID, { color: 'MAGENTA' });
      expect(res.statusCode).toBe(400);
    });

    it('403 FORBIDDEN for an accountant (also for its own colour and for invalid bodies)', async () => {
      for (const [personId, payload] of [
        [s.world.b.personId, { color: 'BLUE' }],
        [accountant.personId, { color: 'BLUE' }],
        [s.world.b.personId, { color: 'MAGENTA' }],
      ] as const) {
        const res = await patchColor(personId, payload, acc);
        expect(res.statusCode).toBe(403);
        expect(res.json().error.code).toBe('FORBIDDEN');
      }
      expect((await testDb().partner.findUniqueOrThrow({ where: { id: s.world.b.id } })).color).toBeNull();
      expect((await testDb().partner.findUniqueOrThrow({ where: { id: accountant.id } })).color).toBeNull();
    });

    it('401 without a session', async () => {
      const res = await s.app.inject({ method: 'PATCH', url: `/api/people/${s.world.b.personId}/partner`, payload: { color: 'RED' } });
      expect(res.statusCode).toBe(401);
    });
  });
});

// ======================================================================== Seed / import
type Doc = Record<string, unknown> & { partners: Record<string, unknown>[] };
const exampleSeedPath = path.resolve(import.meta.dirname, '../seed/seed.example.json');
const example = () => structuredClone(readSeedFile(exampleSeedPath)) as Doc;
const colorOf = async (email: string) => (await testDb().partner.findFirstOrThrow({ where: { email } })).color;

describe('seed / import color', () => {
  beforeEach(resetDb);

  it('seed.example.json gives every partner a colour, all different', () => {
    const colors = example().partners.map((p) => p.color);
    expect(colors.every((c) => typeof c === 'string')).toBe(true);
    expect(new Set(colors).size).toBe(colors.length);
  });

  it('validates the colour (optional; unknown value rejected with its path)', () => {
    const data = example();
    delete data.partners[0]!.color;
    data.partners[1]!.color = 'MAGENTA';
    data.partners[2]!.color = null;
    const result = validateSeed(data);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.filter((e) => e.startsWith('partners.')).map((e) => e.split(':')[0])).toEqual([
        'partners.1.color',
        'partners.2.color',
      ]);
    }
  });

  it('sets the colour on create; leaving it out means null', async () => {
    const data = example();
    delete data.partners[1]!.color;
    await loadSeed(testDb(), data);
    expect(await colorOf(data.partners[0]!.email as string)).toBe(data.partners[0]!.color);
    expect(await colorOf(data.partners[1]!.email as string)).toBeNull();
  });

  it('applies a given colour to existing partners on a re-run (updated); leaving it out keeps the app colour', async () => {
    const data = example();
    const [a, b, c] = data.partners as [Record<string, unknown>, Record<string, unknown>, Record<string, unknown>];
    await loadSeed(testDb(), data);

    // App edits: A and B get other colours; C is cleared.
    const db = testDb();
    await db.partner.update({ where: { email: a.email as string }, data: { color: 'RED' } });
    await db.partner.update({ where: { email: b.email as string }, data: { color: 'RED' } });
    await db.partner.update({ where: { email: c.email as string }, data: { color: null } });
    const bBefore = await db.partner.findFirstOrThrow({ where: { email: b.email as string } });

    // Re-run: A keeps its file colour (applied), B has no colour in the file (kept), C applied.
    delete b.color;
    const summary = await loadSeed(db, data);
    expect(await colorOf(a.email as string)).toBe(a.color);
    expect(await colorOf(b.email as string)).toBe('RED');
    expect(await colorOf(c.email as string)).toBe(c.color);
    expect(summary.partners).toEqual({ created: 0, updated: 2, skipped: data.partners.length - 2 });

    // Nothing else about B changed.
    const bAfter = await db.partner.findFirstOrThrow({ where: { email: b.email as string } });
    expect(bAfter).toEqual(bBefore);

    // Same file again: nothing to change.
    const again = await loadSeed(db, data);
    expect(again.partners).toEqual({ created: 0, updated: 0, skipped: data.partners.length });
  });

  it('a re-run colour never re-activates or otherwise changes a removed partner', async () => {
    const data = example();
    await loadSeed(testDb(), data);
    const db = testDb();
    const a = await db.partner.findFirstOrThrow({ where: { email: data.partners[0]!.email as string } });
    const b = await db.partner.findFirstOrThrow({ where: { email: data.partners[1]!.email as string } });
    await revokePartner(db, { personId: b.personId, actorId: a.id });
    await db.partner.update({ where: { id: b.id }, data: { color: null } });

    await loadSeed(db, data);
    const after = await db.partner.findUniqueOrThrow({ where: { id: b.id } });
    expect(after).toMatchObject({ active: false, color: data.partners[1]!.color });
  });

  it('a dry run counts the colour change but saves nothing', async () => {
    const data = example();
    await loadSeed(testDb(), data);
    const email = data.partners[0]!.email as string;
    await testDb().partner.update({ where: { email }, data: { color: null } });
    const summary = await loadSeed(testDb(), data, { dryRun: true });
    expect(summary.partners.updated).toBe(1);
    expect(await colorOf(email)).toBeNull();
  });
});

// ======================================================================== Migration
const MIGRATIONS = path.resolve(import.meta.dirname, '../prisma/migrations');
const UNDER_TEST = '20261207120000_partner_color';
const SCHEMA = 'migration_test_partner_color';

function statements(migration: string): string[] {
  const sql = readFileSync(path.join(MIGRATIONS, migration, 'migration.sql'), 'utf8');
  return sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((x) => x.trim())
    .filter((x) => x.length > 0);
}

async function run(tx: Prisma.TransactionClient, migration: string): Promise<void> {
  for (const statement of statements(migration)) await tx.$executeRawUnsafe(statement);
}

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
class Rollback extends Error {}
type Row = Record<string, unknown>;

describe(`migration ${UNDER_TEST}`, () => {
  it('adds a nullable colour: existing partners get null and nothing else changes; every colour can be stored', async () => {
    const before = readdirSync(MIGRATIONS)
      .filter((m) => /^\d{14}_/.test(m) && m < UNDER_TEST)
      .sort();
    let result: { rowsBefore: Row[]; rowsAfter: Row[]; stored: Row[] } | undefined;
    await expect(
      testDb().$transaction(
        async (tx) => {
          const x = (sql: string) => tx.$executeRawUnsafe(sql);
          await x(`CREATE SCHEMA "${SCHEMA}"`);
          await x(`SET LOCAL search_path TO "${SCHEMA}", public`);
          for (const m of before) await run(tx, m);

          for (const [n, active, role] of [
            [1, true, 'PARTNER'],
            [2, false, 'PARTNER'],
            [3, true, 'ACCOUNTANT'],
          ] as const) {
            await x(`INSERT INTO "person" ("id", "name", "updated_at") VALUES ('${uuid(n)}', 'Person ${n}', now())`);
            await x(
              `INSERT INTO "partner" ("id", "person_id", "email", "active", "role", "updated_at")
               VALUES ('${uuid(100 + n)}', '${uuid(n)}', 'partner.${n}@example.com', ${active}, '${role}', now())`,
            );
          }
          const cols = `"id"::text, "email", "active", "role"::text, "language"::text`;
          const rowsBefore = await tx.$queryRawUnsafe<Row[]>(`SELECT ${cols} FROM "partner" ORDER BY "id"`);

          await run(tx, UNDER_TEST);

          const rowsAfter = await tx.$queryRawUnsafe<Row[]>(`SELECT ${cols}, "color"::text FROM "partner" ORDER BY "id"`);
          for (const color of PARTNER_COLORS) {
            await x(`UPDATE "partner" SET "color" = '${color}' WHERE "id" = '${uuid(101)}'`);
          }
          await x(`UPDATE "partner" SET "color" = 'TEAL' WHERE "id" = '${uuid(102)}'`);
          const stored = await tx.$queryRawUnsafe<Row[]>(`SELECT "id"::text, "color"::text FROM "partner" ORDER BY "id"`);
          result = { rowsBefore, rowsAfter, stored };
          throw new Rollback();
        },
        { timeout: 60_000 },
      ),
    ).rejects.toBeInstanceOf(Rollback);

    const { rowsBefore, rowsAfter, stored } = result!;
    expect(rowsAfter).toEqual(rowsBefore.map((row) => ({ ...row, color: null })));
    // Two partners may share a colour (no uniqueness).
    expect(stored).toEqual([
      { id: uuid(101), color: 'TEAL' },
      { id: uuid(102), color: 'TEAL' },
      { id: uuid(103), color: null },
    ]);
  });
});
