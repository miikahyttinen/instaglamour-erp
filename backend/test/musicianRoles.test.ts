/**
 * Musician roles as data (TASK-066; api-contract "Role configuration — musician roles become data",
 * 2026-12-07): the /api/musician-roles endpoints, key generation, validation of new uses (active
 * roles only; kept inactive uses stay valid), a new role working end to end, reference data and
 * seed/import. Synthetic data only (BR-090); money is multiples of 10000 cents.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadSeed, SeedValidationError } from '../seed/load.js';
import { generateRoleKey, lockRolesForUse, roleKeyBase } from '../src/musicianRoles/store.js';
import { closeTestDb, login, resetDb, testDb } from './helpers.js';
import { call, createEvent, eventBody, startSession, UNKNOWN_ID, type Json, type Session } from './eventFixtures.js';
import { PERSON_ROLES_BEFORE_TASK066 } from './legacyCostTypes.js';

let s: Session;

beforeEach(async () => {
  await resetDb();
  s = await startSession();
});
afterEach(async () => {
  await s.app.close();
});
afterAll(async () => {
  await resetDb();
  await closeTestDb();
});

const FUTURE = '2099-05-01';
const PAST = '2020-05-01';

type Role = { key: string; nameFi: string; nameEn: string | null; sortOrder: number; active: boolean };
type RoleWithUsage = Role & { usage: { costLines: number; lineups: number; people: number } };

async function createRole(nameFi: string, nameEn?: string | null): Promise<Role> {
  const res = await call(s, 'POST', '/api/musician-roles', { nameFi, ...(nameEn !== undefined && { nameEn }) });
  expect(res.statusCode).toBe(201);
  return res.json<Role>();
}

async function listRoles(): Promise<RoleWithUsage[]> {
  const res = await call(s, 'GET', '/api/musician-roles');
  expect(res.statusCode).toBe(200);
  return res.json<RoleWithUsage[]>();
}

const setActive = async (key: string, active: boolean) => {
  const res = await call(s, 'PATCH', `/api/musician-roles/${key}`, { active });
  expect(res.statusCode).toBe(200);
};

/** The API's Person object (from the people list). */
async function personDto(id: string): Promise<Json> {
  const res = await call(s, 'GET', '/api/people?active=all');
  return res.json<Json[]>().find((p) => p.id === id);
}

const fieldsOf = (res: { json(): unknown }) => (res.json() as { error: { fields: Record<string, string> } }).error.fields;

async function addLine(eventId: string, body: Record<string, unknown>) {
  return call(s, 'POST', `/api/events/${eventId}/cost-lines`, body);
}

// ======================================================================== key generation
describe('role key generation', () => {
  it('transliterates ä/å → A, ö → O, uppercases and turns other characters into single underscores', () => {
    expect(roleKeyBase('Käyrätorvi')).toBe('KAYRATORVI');
    expect(roleKeyBase('Öljy å')).toBe('OLJY_A');
    expect(roleKeyBase('  Lead -- vocals!! ')).toBe('LEAD_VOCALS');
    expect(roleKeyBase('Café crème 2')).toBe('CAFE_CREME_2');
    expect(roleKeyBase('★★★')).toBe('ROLE');
    const long = roleKeyBase(`${'a'.repeat(39)} b`);
    expect(long).toBe('A'.repeat(39));
    expect(roleKeyBase('x'.repeat(60))).toHaveLength(40);
  });

  it('appends _2, _3… on collisions with roles, fixed cost types and removed role codes', () => {
    const none = new Set<string>();
    expect(generateRoleKey('Rooli', none)).toBe('ROOLI');
    expect(generateRoleKey('Rooli', new Set(['ROOLI']))).toBe('ROOLI_2');
    expect(generateRoleKey('Rooli', new Set(['ROOLI', 'ROOLI_2']))).toBe('ROOLI_3');
    for (const fixed of ['Sales', 'Office', 'Production', 'Fuel', 'Other', 'Other role', 'Lead fee']) {
      expect(generateRoleKey(fixed, none)).toMatch(/_2$/);
    }
    // Removed roles stay reserved (old history entries and files still use them)
    expect(generateRoleKey('Piano', none)).toBe('PIANO_2');
    expect(generateRoleKey('Horn 1', none)).toBe('HORN_1_2');
    // The base is shortened so the suffix fits in 40 characters
    const base = 'B'.repeat(40);
    const key = generateRoleKey(base, new Set([base]));
    expect(key).toBe(`${'B'.repeat(38)}_2`);
    expect(key).toHaveLength(40);
  });
});

// ======================================================================== GET / POST
describe('GET /api/musician-roles', () => {
  it('lists every role (incl. inactive) in order with usage counts', async () => {
    const { p1, p2, templateA } = s.world;
    expect(templateA).toBeDefined();
    let roles = await listRoles();
    expect(roles.map((r) => r.key)).toEqual([...PERSON_ROLES_BEFORE_TASK066]);
    expect(roles[0]).toEqual({ key: 'VOC', nameFi: 'Laulu', nameEn: 'Vocals', sortOrder: 0, active: true, usage: { costLines: 0, lineups: 1, people: 0 } });

    // Cost lines on all events incl. deleted ones; lineups count once each; people incl. inactive ones
    const event = await createEvent(s); // Template A: VOC + BASS lines
    const deleted = await createEvent(s, { lineupTemplateId: null, lineupName: 'Lineup X' });
    await addLine(deleted.id, { type: 'VOC', budgetedCents: 10000 });
    await testDb().event.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
    await addLine(event.id, { type: 'VOC', budgetedCents: 10000 });
    await call(s, 'PATCH', `/api/people/${p1.id}`, { roles: ['VOC', 'BASS'] });
    await call(s, 'PATCH', `/api/people/${p2.id}`, { roles: ['VOC'], active: false });
    await setActive('BASS', false);

    roles = await listRoles();
    const usage = Object.fromEntries(roles.map((r) => [r.key, r.usage]));
    expect(usage.VOC).toEqual({ costLines: 3, lineups: 1, people: 2 });
    expect(usage.BASS).toEqual({ costLines: 1, lineups: 1, people: 1 });
    expect(usage.DJ).toEqual({ costLines: 0, lineups: 0, people: 0 });
    expect(roles.find((r) => r.key === 'BASS')!.active).toBe(false);
  });
});

describe('POST /api/musician-roles', () => {
  it('creates an active role with a generated key, appended last', async () => {
    const res = await call(s, 'POST', '/api/musician-roles', { nameFi: '  Käyrätorvi ', nameEn: 'French horn' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ key: 'KAYRATORVI', nameFi: 'Käyrätorvi', nameEn: 'French horn', sortOrder: 13, active: true });
    expect((await createRole('Rooli 2', '')).nameEn).toBeNull();
    expect((await createRole('Rooli 3')).sortOrder).toBe(15);
    const roles = await listRoles();
    expect(roles.slice(-3).map((r) => r.key)).toEqual(['KAYRATORVI', 'ROOLI_2', 'ROOLI_3']);
    expect(roles.at(-1)!.usage).toEqual({ costLines: 0, lineups: 0, people: 0 });
  });

  it('avoids keys of existing roles and fixed cost types', async () => {
    expect((await createRole('Bass')).key).toBe('BASS_2'); // "Basso" has the key BASS
    expect((await createRole('Bass!')).key).toBe('BASS_3');
    expect((await createRole('Sales')).key).toBe('SALES_2');
    expect((await createRole('Other role')).key).toBe('OTHER_ROLE_2');
    expect((await createRole('Piano')).key).toBe('PIANO_2');
  });

  it('validates the names: REQUIRED, TOO_LONG, DUPLICATE (case-insensitive, also inactive roles)', async () => {
    const post = (payload: unknown) => call(s, 'POST', '/api/musician-roles', payload);
    expect(fieldsOf(await post({}))).toEqual({ nameFi: 'REQUIRED' });
    expect(fieldsOf(await post({ nameFi: '   ' }))).toEqual({ nameFi: 'REQUIRED' });
    expect(fieldsOf(await post({ nameFi: 'x'.repeat(61) }))).toEqual({ nameFi: 'TOO_LONG' });
    expect(fieldsOf(await post({ nameFi: 'Rooli', nameEn: 'x'.repeat(61) }))).toEqual({ nameEn: 'TOO_LONG' });
    expect((await post({ nameFi: 'x'.repeat(60), nameEn: 'y'.repeat(60) })).statusCode).toBe(201);
    const dup = await post({ nameFi: ' laulu ' });
    expect(dup.statusCode).toBe(400);
    expect(dup.json().error).toMatchObject({ code: 'VALIDATION_ERROR', fields: { nameFi: 'DUPLICATE' } });
    await setActive('DJ', false);
    expect(fieldsOf(await post({ nameFi: 'dj' }))).toEqual({ nameFi: 'DUPLICATE' });
    expect(await testDb().musicianRole.count()).toBe(14);
  });
});

// ======================================================================== PATCH / order / DELETE
describe('PATCH /api/musician-roles/{key}', () => {
  it('renames, clears the EN name and (de)activates; the key never changes', async () => {
    const role = await createRole('Rooli 1', 'Role 1');
    const res = await call(s, 'PATCH', `/api/musician-roles/${role.key}`, { nameFi: 'Rooli Y', nameEn: null, active: false, key: 'OTHER_KEY' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ key: 'ROOLI_1', nameFi: 'Rooli Y', nameEn: null, sortOrder: 13, active: false });
    expect((await call(s, 'PATCH', '/api/musician-roles/ROOLI_1', { active: true })).json().active).toBe(true);
    // No-op and same name in another case (not a duplicate of itself)
    expect((await call(s, 'PATCH', '/api/musician-roles/VOC', {})).json()).toMatchObject({ key: 'VOC', nameFi: 'Laulu' });
    expect((await call(s, 'PATCH', '/api/musician-roles/VOC', { nameFi: 'LAULU' })).json().nameFi).toBe('LAULU');
  });

  it('400 for invalid input (before 404), DUPLICATE for another role’s name, 404 for an unknown key', async () => {
    const patch = (key: string, payload: unknown) => call(s, 'PATCH', `/api/musician-roles/${key}`, payload);
    expect(fieldsOf(await patch('VOC', { nameFi: '' }))).toEqual({ nameFi: 'REQUIRED' });
    expect(fieldsOf(await patch('VOC', { nameFi: null }))).toEqual({ nameFi: 'REQUIRED' });
    expect(fieldsOf(await patch('VOC', { nameEn: 'x'.repeat(61) }))).toEqual({ nameEn: 'TOO_LONG' });
    expect(fieldsOf(await patch('VOC', { active: 'yes' }))).toEqual({ active: 'INVALID_VALUE' });
    expect(fieldsOf(await patch('VOC', { nameFi: 'basso' }))).toEqual({ nameFi: 'DUPLICATE' });
    expect((await patch('NOPE', { nameFi: '' })).statusCode).toBe(400);
    const missing = await patch('NOPE', { nameFi: 'Rooli' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('NOT_FOUND');
    expect((await patch('voc', { active: false })).statusCode).toBe(404); // keys are exact
  });
});

describe('PUT /api/musician-roles/order', () => {
  it('reorders every role; person roles and reference lists follow the new order', async () => {
    const { p1 } = s.world;
    await call(s, 'PATCH', `/api/people/${p1.id}`, { roles: ['DJ', 'VOC'] });
    const keys = [...PERSON_ROLES_BEFORE_TASK066].reverse();
    const res = await call(s, 'PUT', '/api/musician-roles/order', { keys });
    expect(res.statusCode).toBe(200);
    expect(res.json<Role[]>().map((r) => [r.key, r.sortOrder])).toEqual(keys.map((k, i) => [k, i]));
    expect((await listRoles()).map((r) => r.key)).toEqual(keys);

    expect((await personDto(p1.id)).roles).toEqual(['DJ', 'VOC']);
    const reference = (await call(s, 'GET', '/api/reference')).json();
    expect(reference.costTypes.personRoles).toEqual(keys);
    expect(reference.musicianRoles.map((r: Role) => r.key)).toEqual(keys);
  });

  it('keys: INVALID_VALUE unless every role key is listed exactly once', async () => {
    const all = [...PERSON_ROLES_BEFORE_TASK066];
    for (const keys of [all.slice(1), [...all, 'NOPE'], [...all.slice(1), 'VOC', 'VOC'], [...all.slice(1), 'voc'], 'VOC', [1, 2]]) {
      const res = await call(s, 'PUT', '/api/musician-roles/order', { keys });
      expect(res.statusCode).toBe(400);
      expect(fieldsOf(res)).toMatchObject({ keys: 'INVALID_VALUE' });
    }
    expect((await listRoles()).map((r) => r.key)).toEqual(all);
  });
});

describe('DELETE /api/musician-roles/{key}', () => {
  it('deletes an unused role (204); 404 for an unknown key', async () => {
    const role = await createRole('Rooli 1');
    expect((await call(s, 'DELETE', `/api/musician-roles/${role.key}`)).statusCode).toBe(204);
    expect(await testDb().musicianRole.findUnique({ where: { key: role.key } })).toBeNull();
    expect((await call(s, 'DELETE', `/api/musician-roles/${role.key}`)).statusCode).toBe(404);
    // Unused original roles can be deleted too
    expect((await call(s, 'DELETE', '/api/musician-roles/VIOLIN')).statusCode).toBe(204);
  });

  it('409 ROLE_IN_USE while a cost line (also on a deleted event), a lineup or a person uses it', async () => {
    const { p1 } = s.world;
    const del = (key: string) => call(s, 'DELETE', `/api/musician-roles/${key}`);
    const inUse = async (key: string, usage: Json) => {
      const res = await del(key);
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toMatchObject({ code: 'ROLE_IN_USE', details: { usage } });
    };

    const lineRole = await createRole('Rooli 1');
    const event = await createEvent(s, { lineupTemplateId: null, lineupName: 'Lineup X' });
    await addLine(event.id, { type: lineRole.key, budgetedCents: 10000 });
    await testDb().event.update({ where: { id: event.id }, data: { deletedAt: new Date() } });
    await inUse(lineRole.key, { costLines: 1, lineups: 0, people: 0 });

    const lineupRole = await createRole('Rooli 2');
    const lineup = await call(s, 'POST', '/api/lineup-templates', { name: 'Lineup Y', lines: [{ type: lineupRole.key, defaultCents: 10000 }] });
    expect(lineup.statusCode).toBe(201);
    await inUse(lineupRole.key, { costLines: 0, lineups: 1, people: 0 });

    const personRole = await createRole('Rooli 3');
    await call(s, 'PATCH', `/api/people/${p1.id}`, { roles: [personRole.key] });
    await setActive(personRole.key, false); // inactive does not make it deletable
    await inUse(personRole.key, { costLines: 0, lineups: 0, people: 1 });

    // Once nothing uses it any more, it can go
    await call(s, 'PATCH', `/api/people/${p1.id}`, { roles: [] });
    expect((await del(personRole.key)).statusCode).toBe(204);
  });

  it('waits for a transaction that is adding a use of the role, then sees the use (409)', async () => {
    const role = await createRole('Rooli 1');
    const event = await createEvent(s, { lineupTemplateId: null, lineupName: 'Lineup X' });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let signalLocked!: () => void;
    const locked = new Promise<void>((resolve) => (signalLocked = resolve));
    const adding = testDb().$transaction(async (tx) => {
      await lockRolesForUse(tx, [role.key]);
      signalLocked();
      await gate;
      await tx.costLine.create({ data: { eventId: event.id, type: role.key, budgetedCents: 10000 } });
    });
    await locked;
    const deleting = call(s, 'DELETE', `/api/musician-roles/${role.key}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await adding;
    const res = await deleting;
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details.usage).toEqual({ costLines: 1, lineups: 0, people: 0 });
  });
});

describe('access', () => {
  it('accountants get 403 on every musician role endpoint; reference data still has the roles', async () => {
    await testDb().partner.create({
      data: { email: 'accountant@example.com', role: 'ACCOUNTANT', person: { create: { name: 'Accountant A' } } },
    });
    const acc = { ...s, cookie: await login(s.app, 'accountant@example.com') };
    for (const [method, url, payload] of [
      ['GET', '/api/musician-roles', undefined],
      ['POST', '/api/musician-roles', { nameFi: 'Rooli' }],
      ['PATCH', '/api/musician-roles/VOC', { nameFi: 'Rooli' }],
      ['PUT', '/api/musician-roles/order', { keys: [] }],
      ['DELETE', '/api/musician-roles/DJ', undefined],
    ] as const) {
      const res = await call(acc, method, url, payload);
      expect(res.statusCode, `${method} ${url}`).toBe(403);
      expect(res.json().error.code).toBe('FORBIDDEN');
    }
    expect(await testDb().musicianRole.count()).toBe(13);
    expect((await call(acc, 'GET', '/api/reference')).json().musicianRoles).toHaveLength(13);
  });

  it('needs a session', async () => {
    expect((await s.app.inject({ method: 'GET', url: '/api/musician-roles' })).statusCode).toBe(401);
  });
});

// ======================================================================== validation of uses
describe('inactive roles: new uses rejected, existing uses kept', () => {
  it('cost lines: a new line needs an active role or a fixed type; existing lines stay editable', async () => {
    const event = await createEvent(s, { lineupTemplateId: null, lineupName: 'Lineup X' });
    const guitar = (await addLine(event.id, { type: 'GUITAR', personId: s.world.p1.id, budgetedCents: 30000 })).json();
    const line = (guitar.event.costLines as Json[]).find((l) => l.type === 'GUITAR');
    await setActive('GUITAR', false);

    expect(fieldsOf(await addLine(event.id, { type: 'GUITAR', budgetedCents: 10000 }))).toEqual({ type: 'INVALID_VALUE' });
    expect(fieldsOf(await addLine(event.id, { type: 'NOPE', budgetedCents: 10000 }))).toEqual({ type: 'INVALID_VALUE' });
    expect(fieldsOf(await addLine(event.id, { type: 'PIANO', budgetedCents: 10000 }))).toEqual({ type: 'INVALID_VALUE' });
    expect(fieldsOf(await addLine(event.id, { budgetedCents: 10000 }))).toEqual({ type: 'REQUIRED' });
    // A bad type is an input error: 400 before the unknown event's 404
    expect((await addLine(UNKNOWN_ID, { type: 'NOPE', budgetedCents: 10000 })).statusCode).toBe(400);
    // Fixed types are always fine
    expect((await addLine(event.id, { type: 'OTHER_ROLE', description: 'Role 1', budgetedCents: 10000 })).statusCode).toBe(200);

    // The existing GUITAR line keeps working: amount, person, load-in switch
    const edit = await call(s, 'PATCH', `/api/cost-lines/${line.id}`, { budgetedCents: 40000, joinsLoadIn: false });
    expect(edit.statusCode).toBe(200);
    expect((edit.json().event.costLines as Json[]).find((l) => l.id === line.id)).toMatchObject({
      type: 'GUITAR',
      budgetedCents: 30000,
      joinsLoadIn: false,
      loadInDeductionAppliedCents: 10000,
    });
    expect((await addLine(event.id, { type: 'GUITAR', budgetedCents: 10000 })).statusCode).toBe(400);
    await setActive('GUITAR', true);
    expect((await addLine(event.id, { type: 'GUITAR', budgetedCents: 10000 })).statusCode).toBe(200);
  });

  it('lineups: an inactive role only where the lineup already has it', async () => {
    const created = await call(s, 'POST', '/api/lineup-templates', {
      name: 'Lineup Y',
      lines: [
        { type: 'GUITAR', defaultCents: 10000 },
        { type: 'OFFICE', defaultCents: 10000 },
      ],
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id as string;
    await setActive('GUITAR', false);

    // New lineup with the inactive role
    const bad = await call(s, 'POST', '/api/lineup-templates', {
      name: 'Lineup Z',
      lines: [
        { type: 'VOC', defaultCents: 10000 },
        { type: 'GUITAR', defaultCents: 10000 },
      ],
    });
    expect(bad.statusCode).toBe(400);
    expect(fieldsOf(bad)).toEqual({ 'lines[1].type': 'INVALID_VALUE' });

    // Keeping the existing GUITAR line (amount changed, order changed) is fine
    const keep = await call(s, 'PATCH', `/api/lineup-templates/${id}`, {
      lines: [
        { type: 'OFFICE', defaultCents: 10000 },
        { type: 'GUITAR', defaultCents: 20000 },
        { type: 'VOC', defaultCents: 10000 },
      ],
    });
    expect(keep.statusCode).toBe(200);
    expect(keep.json().lines.map((l: { type: string }) => l.type)).toEqual(['OFFICE', 'GUITAR', 'VOC']);
    // A second GUITAR line would be a new use
    const more = await call(s, 'PATCH', `/api/lineup-templates/${id}`, {
      lines: [
        { type: 'GUITAR', defaultCents: 20000 },
        { type: 'GUITAR', defaultCents: 20000 },
      ],
    });
    expect(fieldsOf(more)).toEqual({ 'lines[1].type': 'INVALID_VALUE' });
    // Unknown keys: 400 even for an unknown lineup (validation before existence)
    expect(fieldsOf(await call(s, 'PATCH', `/api/lineup-templates/${UNKNOWN_ID}`, { lines: [{ type: 'NOPE', defaultCents: 0 }] }))).toEqual({
      'lines[0].type': 'INVALID_VALUE',
    });
  });

  it('events from a lineup: its lines become new cost lines, so an inactive role → lineupTemplateId: INVALID_VALUE', async () => {
    await setActive('BASS', false); // Template A has a BASS line
    const res = await call(s, 'POST', '/api/events', eventBody(s.world));
    expect(res.statusCode).toBe(400);
    expect(fieldsOf(res)).toEqual({ lineupTemplateId: 'INVALID_VALUE' });
    await setActive('BASS', true);
    expect((await call(s, 'POST', '/api/events', eventBody(s.world))).statusCode).toBe(201);
  });

  it('person roles: adding needs an active role; a role the person has may stay; OTHER_ROLE and fixed types are invalid', async () => {
    const { p1, p2 } = s.world;
    expect((await call(s, 'PATCH', `/api/people/${p1.id}`, { roles: ['GUITAR', 'VOC'] })).statusCode).toBe(200);
    await setActive('GUITAR', false);

    const keep = await call(s, 'PATCH', `/api/people/${p1.id}`, { roles: ['GUITAR', 'VOC', 'DJ'] });
    expect(keep.statusCode).toBe(200);
    expect(keep.json().person.roles).toEqual(['VOC', 'GUITAR', 'DJ']);
    expect(fieldsOf(await call(s, 'PATCH', `/api/people/${p2.id}`, { roles: ['GUITAR'] }))).toEqual({ roles: 'INVALID_VALUE' });
    for (const roles of [['OTHER_ROLE'], ['OFFICE'], ['NOPE'], ['VOC', 'VOC'], 'VOC']) {
      expect(fieldsOf(await call(s, 'PATCH', `/api/people/${p2.id}`, { roles }))).toEqual({ roles: 'INVALID_VALUE' });
    }
    // Removing the inactive role works; adding it back doesn't
    expect((await call(s, 'PATCH', `/api/people/${p1.id}`, { roles: ['VOC'] })).statusCode).toBe(200);
    expect((await call(s, 'PATCH', `/api/people/${p1.id}`, { roles: ['VOC', 'GUITAR'] })).statusCode).toBe(400);
  });

  it('?role= accepts any existing key, inactive too; anything else is INVALID_VALUE', async () => {
    const { p1 } = s.world;
    await call(s, 'PATCH', `/api/people/${p1.id}`, { roles: ['GUITAR'] });
    await setActive('GUITAR', false);
    const list = await call(s, 'GET', '/api/people?role=GUITAR');
    expect(list.statusCode).toBe(200);
    expect(list.json().map((p: { name: string }) => p.name)).toEqual(['Person 1']);
    for (const role of ['OTHER_ROLE', 'NOPE', 'guitar', '']) {
      const res = await call(s, 'GET', `/api/people?role=${role}`);
      expect(res.statusCode, role).toBe(400);
      expect(fieldsOf(res)).toEqual({ role: 'INVALID_VALUE' });
    }
  });

  it('reference: costTypes offer active roles only; musicianRoles lists all', async () => {
    await setActive('GUITAR', false);
    const role = await createRole('Rooli 1', 'Role 1');
    const ref = (await call(s, 'GET', '/api/reference')).json();
    const active = [...PERSON_ROLES_BEFORE_TASK066.filter((k) => k !== 'GUITAR'), role.key];
    expect(ref.costTypes.personRoles).toEqual(active);
    expect(ref.costTypes.musicianRoles).toEqual([...active, 'OTHER_ROLE']);
    expect(ref.costTypes.internalRoles).toEqual(['OFFICE', 'SALES', 'PRODUCTION']);
    expect(ref.musicianRoles).toHaveLength(14);
    expect(ref.musicianRoles.find((r: Role) => r.key === 'GUITAR')).toEqual({
      key: 'GUITAR',
      nameFi: 'Kitara',
      nameEn: 'Guitar',
      sortOrder: 4,
      active: false,
    });
    expect(ref.musicianRoles.at(-1)).toEqual({ key: 'ROOLI_1', nameFi: 'Rooli 1', nameEn: 'Role 1', sortOrder: 13, active: true });
  });
});

// ======================================================================== a new role end to end
describe('a newly created role behaves like every musician role', () => {
  it('person role, lineup line, cost line, staffing, double booking, load-in, gig count, My gigs, freelancer page', async () => {
    const { p1, a } = s.world;
    const horn = await createRole('Käyrätorvi', 'French horn');
    expect(horn.key).toBe('KAYRATORVI');

    // Person role + role filter
    expect((await call(s, 'PATCH', `/api/people/${p1.id}`, { roles: [horn.key, 'VOC'] })).json().person.roles).toEqual(['VOC', horn.key]);
    expect((await call(s, 'GET', `/api/people?role=${horn.key}`)).json().map((p: { id: string }) => p.id)).toEqual([p1.id]);

    // Lineup line → event: the line joins the load-in and the event is not fully staffed without a person
    const lineup = await call(s, 'POST', '/api/lineup-templates', {
      name: 'Lineup H',
      lines: [
        { type: horn.key, defaultCents: 30000 },
        { type: 'OFFICE', defaultCents: 10000 },
      ],
    });
    expect(lineup.statusCode).toBe(201);
    const event = await createEvent(s, { lineupTemplateId: lineup.json().id, startDate: FUTURE });
    const hornLine = (event.costLines as Json[]).find((l) => l.type === horn.key);
    expect(hornLine).toMatchObject({ personId: null, budgetedCents: 30000, joinsLoadIn: true });
    expect(event.notFullyStaffed).toBe(true);

    // Staffing + double booking: p1 on two overlapping events
    const staffed = await call(s, 'PATCH', `/api/cost-lines/${hornLine.id}`, { personId: p1.id });
    expect(staffed.json().event.notFullyStaffed).toBe(false);
    const other = await createEvent(s, { lineupTemplateId: null, lineupName: 'Lineup X', startDate: FUTURE });
    const added = await addLine(other.id, { type: horn.key, personId: p1.id, budgetedCents: 30000 });
    expect(added.statusCode).toBe(200);
    expect(added.json().warnings).toEqual([
      expect.objectContaining({ code: 'PERSON_DOUBLE_BOOKED', personId: p1.id, otherEventId: event.id }),
    ]);

    // Load-in switch
    const off = await call(s, 'PATCH', `/api/cost-lines/${hornLine.id}`, { joinsLoadIn: false });
    expect((off.json().event.costLines as Json[]).find((l) => l.id === hornLine.id)).toMatchObject({
      joinsLoadIn: false,
      budgetedCents: 20000,
      loadInDeductionAppliedCents: 10000,
    });

    // My gigs: partner A plays the role on an upcoming event
    await addLine(other.id, { type: horn.key, personId: a.personId, budgetedCents: 10000 });
    const mine = (await call(s, 'GET', '/api/me/events')).json();
    expect(mine.find((e: Json) => e.eventId === other.id).roles).toEqual([{ kind: 'MUSICIAN', type: horn.key, description: null }]);

    // Gig count: a played SOLD event with the role counts
    const played = await createEvent(s, { lineupTemplateId: null, lineupName: 'Lineup P', startDate: PAST });
    await addLine(played.id, { type: horn.key, personId: p1.id, budgetedCents: 30000 });
    expect((await personDto(p1.id)).eventCount).toBe(1);

    // Freelancer page: the line carries the role names; a fixed type has none
    await addLine(played.id, { type: 'OTHER_ROLE', description: 'Role 1', personId: p1.id, budgetedCents: 10000 });
    const link = (await call(s, 'GET', `/api/people/${p1.id}/freelancer-link`)).json().sharePath.slice(3);
    const view = (await s.app.inject({ method: 'GET', url: `/api/public/freelancers/${link}` })).json();
    const lines = view.lines.filter((l: Json) => l.eventStartDate === PAST);
    expect(lines.map((l: { type: string; typeNameFi: string | null; typeNameEn: string | null }) => [l.type, l.typeNameFi, l.typeNameEn])).toEqual([
      [horn.key, 'Käyrätorvi', 'French horn'],
      ['OTHER_ROLE', null, null],
    ]);
    const po = await s.app.inject({
      method: 'POST',
      url: `/api/public/freelancers/${link}/purchase-orders`,
      payload: { costLineIds: [lines[0].costLineId] },
    });
    expect(po.statusCode).toBe(201);
    expect(po.json().lines[0]).toMatchObject({ type: horn.key, typeNameFi: 'Käyrätorvi', typeNameEn: 'French horn' });
    // Renamed later: public pages show the current name
    await call(s, 'PATCH', `/api/musician-roles/${horn.key}`, { nameEn: null });
    const again = (await s.app.inject({ method: 'GET', url: `/api/public/freelancers/${link}` })).json();
    expect(again.purchaseOrders[0].lines[0]).toMatchObject({ typeNameFi: 'Käyrätorvi', typeNameEn: null });
  });
});

// ======================================================================== seed / import
describe('seed and import: musicianRoles', () => {
  const minimal = (extra: Record<string, unknown> = {}) => ({
    partners: [{ name: 'Partner A', email: 'partner.a@example.com' }],
    settings: { 'fees.load_in_deduction': 10000 },
    ...extra,
  });
  const importDoc = (doc: unknown, query = '') =>
    s.app.inject({
      method: 'POST',
      url: `/api/import${query}`,
      headers: { cookie: s.cookie, 'content-type': 'application/json' },
      payload: JSON.stringify(doc),
    });
  const importErrors = (res: { json(): unknown }) => (res.json() as { error: { details: { errors: string[] } } }).error.details.errors;

  it('upserts roles by key: new ones appended, names and active from the file, order = list order after unlisted ones', async () => {
    const doc = minimal({
      musicianRoles: [
        { key: 'ROLE_X', nameFi: 'Rooli X', nameEn: 'Role X' },
        { key: 'VOC', nameFi: 'Laulu', nameEn: 'Lead vocals', active: false },
      ],
      people: [{ name: 'Person 9', roles: ['ROLE_X', 'VOC'] }],
      lineupTemplates: [{ name: 'Lineup S', lines: [{ type: 'ROLE_X', defaultCents: 10000 }] }],
    });
    const res = await importDoc(doc);
    expect(res.statusCode).toBe(200);
    expect(res.json().summary).not.toHaveProperty('musicianRoles'); // ImportSummary shape unchanged

    const roles = await listRoles();
    expect(roles.map((r) => r.key)).toEqual([...PERSON_ROLES_BEFORE_TASK066.filter((k) => k !== 'VOC'), 'ROLE_X', 'VOC']);
    expect(roles.map((r) => r.sortOrder)).toEqual(roles.map((_, i) => i));
    expect(roles.find((r) => r.key === 'VOC')).toMatchObject({ nameEn: 'Lead vocals', active: false });
    expect(roles.find((r) => r.key === 'ROLE_X')).toMatchObject({ nameFi: 'Rooli X', active: true, usage: { costLines: 0, lineups: 1, people: 1 } });
    const person = await testDb().person.findFirstOrThrow({ where: { name: 'Person 9' } });
    expect(person.roles).toEqual(['ROLE_X', 'VOC']); // the new order

    // Re-run with other values: the file wins; a role left out of the file is untouched
    await importDoc(minimal({ musicianRoles: [{ key: 'ROLE_X', nameFi: 'Rooli Y' }] }));
    const after = await listRoles();
    expect(after.find((r) => r.key === 'ROLE_X')).toMatchObject({ nameFi: 'Rooli Y', nameEn: null, active: true });
    expect(after.find((r) => r.key === 'VOC')).toMatchObject({ active: false });
    expect(after.at(-1)!.key).toBe('ROLE_X');
  });

  it('rejects unknown role keys anywhere, reserved and duplicate role keys, duplicate names; nothing is loaded', async () => {
    const doc = minimal({
      musicianRoles: [
        { key: 'ROLE_X', nameFi: 'Rooli X' },
        { key: 'ROLE_X', nameFi: 'Rooli Z' },
        { key: 'SALES', nameFi: 'Myynti' },
        { key: 'PIANO', nameFi: 'Piano' },
        { key: 'ROLE_Y', nameFi: 'rooli x' },
      ],
      people: [{ name: 'Person 9', roles: ['NOPE_1'] }],
      lineupTemplates: [{ name: 'Lineup S', lines: [{ type: 'NOPE_2', defaultCents: 10000 }] }],
      events: [
        {
          startDate: '2026-05-01',
          venue: 'Venue X',
          lineupName: 'Lineup X',
          seller: 'partner.a@example.com',
          producer: 'partner.a@example.com',
          priceCents: 100000,
          costLines: [{ type: 'NOPE_3', budgetedCents: 10000 }],
        },
      ],
    });
    const res = await importDoc(doc, '?dryRun=true');
    expect(res.statusCode).toBe(400);
    const errors = importErrors(res);
    for (const expected of [
      'musicianRoles: duplicate key ROLE_X',
      'musicianRoles: duplicate nameFi "rooli x"',
      'musicianRoles.2.key: SALES',
      'musicianRoles.3.key: PIANO',
      'people.0.roles.0: unknown musician role NOPE_1',
      'lineupTemplates.0.lines.0.type: unknown musician role NOPE_2',
      'events.0.costLines.0.type: unknown musician role NOPE_3',
    ]) {
      expect(errors.some((e) => e.startsWith(expected)), expected).toBe(true);
    }
    expect(await testDb().musicianRole.count()).toBe(13);
    expect(await testDb().person.count({ where: { name: 'Person 9' } })).toBe(0);

    // A key defined in the file (or already in the database, also inactive) is fine
    await setActive('DJ', false);
    const ok = await importDoc(
      minimal({ musicianRoles: [{ key: 'ROLE_X', nameFi: 'Rooli X' }], people: [{ name: 'Person 9', roles: ['ROLE_X', 'DJ'] }] }),
    );
    expect(ok.statusCode).toBe(200);
  });

  it('a FI name another role already has is a validation error', async () => {
    const res = await importDoc(minimal({ musicianRoles: [{ key: 'ROLE_X', nameFi: 'LAULU' }] }));
    expect(res.statusCode).toBe(400);
    expect(importErrors(res)).toEqual(['musicianRoles.0.nameFi: "LAULU" is already the name of another role']);
    expect(await testDb().musicianRole.count()).toBe(13);
  });

  it('the seed command checks role references against the database inside the load', async () => {
    await resetDb();
    const doc = minimal({ people: [{ name: 'Person 9', roles: ['ROLE_X'] }] });
    await expect(loadSeed(testDb(), doc)).rejects.toBeInstanceOf(SeedValidationError);
    await testDb().musicianRole.create({ data: { key: 'ROLE_X', nameFi: 'Rooli X', sortOrder: 13 } });
    await loadSeed(testDb(), doc);
    expect((await testDb().person.findFirstOrThrow({ where: { name: 'Person 9' } })).roles).toEqual(['ROLE_X']);
  });

  it('a reset restores the original roles', async () => {
    await createRole('Rooli 1');
    await setActive('VOC', false);
    await call(s, 'PUT', '/api/musician-roles/order', { keys: [...PERSON_ROLES_BEFORE_TASK066, 'ROOLI_1'].reverse() });
    await resetDb();
    const roles = await testDb().musicianRole.findMany({ orderBy: { sortOrder: 'asc' } });
    expect(roles.map((r) => [r.key, r.sortOrder, r.active])).toEqual(PERSON_ROLES_BEFORE_TASK066.map((k, i) => [k, i, true]));
  });
});
