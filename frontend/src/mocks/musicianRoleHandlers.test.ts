// Role configuration mocks follow the contract ("Role configuration — musician roles become
// data"), so the UI behaves like the backend. Synthetic data only (BR-090).
import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiError } from '../api/client';
import { costLinesApi, lineupsApi, musicianRolesApi, peopleApi, referenceApi } from '../api/endpoints';
import { addMockEvent } from '../test/eventFixtures';
import { ACCOUNTANT_EMAIL, signInMock } from '../test/renderApp';
import { db } from './data';
import { seedMusicianRoles } from './musicianRoleSeed';

async function apiError(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    return error as ApiError;
  }
  throw new Error('expected an error');
}

const SEED_KEYS = seedMusicianRoles().map((r) => r.key);
const person = (name: string) => db.events.people.find((p) => p.name === name)!;

describe('musician role mocks', () => {
  beforeEach(() => {
    signInMock();
  });

  it('lists every role (incl. inactive) in order with usage counts; reference has the roles and the active keys', async () => {
    const list = await musicianRolesApi.list();
    expect(list.map((r) => r.key)).toEqual(SEED_KEYS);
    expect(list.map((r) => r.sortOrder)).toEqual(SEED_KEYS.map((_, i) => i + 1));
    const voc = list.find((r) => r.key === 'VOC')!;
    expect(voc).toMatchObject({ nameFi: 'Laulu', nameEn: 'Vocals', active: true });
    expect(voc.usage).toEqual({
      costLines: db.events.costLines.filter((l) => l.type === 'VOC').length,
      lineups: 2,
      people: db.events.people.filter((p) => p.roles.includes('VOC')).length,
    });

    await musicianRolesApi.update('BASS', { active: false });
    const reference = await referenceApi.get();
    expect(reference.musicianRoles.map((r) => r.key)).toEqual(SEED_KEYS);
    expect(reference.musicianRoles.find((r) => r.key === 'BASS')!.active).toBe(false);
    expect(reference.costTypes.personRoles).toEqual(SEED_KEYS.filter((k) => k !== 'BASS'));
    expect(reference.costTypes.musicianRoles).toEqual([...SEED_KEYS.filter((k) => k !== 'BASS'), 'OTHER_ROLE']);
  });

  it('creates a role: key from the FI name (ä/ö/å, symbols, collisions with roles and fixed types), active, last', async () => {
    const a = await musicianRolesApi.create({ nameFi: '  Hääsoitto & Ölö-bändi ', nameEn: '' });
    expect(a).toEqual({ key: 'HAASOITTO_OLO_BANDI', nameFi: 'Hääsoitto & Ölö-bändi', nameEn: null, sortOrder: 14, active: true });
    // "Bass" (no FI duplicate of "Basso") → key BASS taken → BASS_2.
    expect((await musicianRolesApi.create({ nameFi: 'Bass' })).key).toBe('BASS_2');
    // A fixed type key is never reused.
    expect((await musicianRolesApi.create({ nameFi: 'Office' })).key).toBe('OFFICE_2');
    expect((await musicianRolesApi.create({ nameFi: 'x'.repeat(60) })).key).toHaveLength(40);
    expect((await musicianRolesApi.list()).at(-1)!.usage).toEqual({ costLines: 0, lineups: 0, people: 0 });
  });

  it('validates names: REQUIRED, TOO_LONG, DUPLICATE (case-insensitive, also on rename); unknown key → 404', async () => {
    expect((await apiError(musicianRolesApi.create({ nameFi: ' ' }))).fields).toEqual({ nameFi: 'REQUIRED' });
    expect((await apiError(musicianRolesApi.create({ nameFi: 'x'.repeat(61) }))).fields).toEqual({ nameFi: 'TOO_LONG' });
    expect((await apiError(musicianRolesApi.create({ nameFi: 'Role Q', nameEn: 'x'.repeat(61) }))).fields).toEqual({
      nameEn: 'TOO_LONG',
    });
    expect((await apiError(musicianRolesApi.create({ nameFi: 'BASSO' }))).fields).toEqual({ nameFi: 'DUPLICATE' });
    expect((await apiError(musicianRolesApi.update('DJ', { nameFi: 'kitara' }))).fields).toEqual({ nameFi: 'DUPLICATE' });
    // Renaming keeps the key; its own name in another case is fine.
    expect(await musicianRolesApi.update('DJ', { nameFi: 'dj', nameEn: null })).toMatchObject({ key: 'DJ', nameFi: 'dj', nameEn: null });
    expect((await apiError(musicianRolesApi.update('NOPE', { active: false }))).status).toBe(404);
    expect((await apiError(musicianRolesApi.remove('NOPE'))).status).toBe(404);
  });

  it('PUT order needs every key exactly once', async () => {
    const reversed = [...SEED_KEYS].reverse();
    const result = await musicianRolesApi.reorder({ keys: reversed });
    expect(result.map((r) => r.key)).toEqual(reversed);
    expect(result.map((r) => r.sortOrder)).toEqual(reversed.map((_, i) => i + 1));
    for (const keys of [reversed.slice(1), [...reversed, 'VOC'], [...reversed.slice(1), 'NOPE']]) {
      expect((await apiError(musicianRolesApi.reorder({ keys }))).fields).toEqual({ keys: 'INVALID_VALUE' });
    }
  });

  it('DELETE: 204 when unused, 409 ROLE_IN_USE when a cost line, lineup or person uses it', async () => {
    const role = await musicianRolesApi.create({ nameFi: 'Role Q' });
    await musicianRolesApi.remove(role.key);
    expect((await musicianRolesApi.list()).some((r) => r.key === role.key)).toBe(false);

    const used = await musicianRolesApi.create({ nameFi: 'Role R' });
    await peopleApi.update(person('Person 9').id, { roles: [used.key] });
    expect((await apiError(musicianRolesApi.remove(used.key))).code).toBe('ROLE_IN_USE');
    await peopleApi.update(person('Person 9').id, { roles: [] });
    const event = addMockEvent();
    await costLinesApi.create(event.id, { type: used.key, personId: null, description: null, budgetedCents: 0 });
    const error = await apiError(musicianRolesApi.remove(used.key));
    expect([error.status, error.code]).toEqual([409, 'ROLE_IN_USE']);
    expect((await musicianRolesApi.list()).find((r) => r.key === used.key)!.usage.costLines).toBe(1);
  });

  it('new uses need an active role; existing uses of an inactive role are kept', async () => {
    const event = addMockEvent();
    await musicianRolesApi.update('DJ', { active: false });
    const line = { personId: null, description: null, budgetedCents: 0 };
    expect((await apiError(costLinesApi.create(event.id, { type: 'DJ', ...line }))).fields).toEqual({ type: 'INVALID_VALUE' });
    expect((await apiError(costLinesApi.create(event.id, { type: 'NOPE', ...line }))).fields).toEqual({ type: 'INVALID_VALUE' });
    await costLinesApi.create(event.id, { type: 'FUEL', ...line });

    // Person 8 has DJ (seed): keeping it is fine, adding it to someone else is not.
    const p8 = person('Person 8');
    expect(p8.roles).toContain('DJ');
    const kept = await peopleApi.update(p8.id, { roles: [...p8.roles, 'BASS'] });
    expect(kept.person.roles).toContain('DJ');
    expect((await apiError(peopleApi.update(person('Person 9').id, { roles: ['DJ'] }))).fields).toEqual({ roles: 'INVALID_VALUE' });
    // ?role= accepts inactive keys too.
    expect((await peopleApi.list('all', undefined, 'DJ')).map((p) => p.name)).toContain('Person 8');

    // Lineups: Template C already has DJ (kept); Template A can't get it.
    const templateC = db.reference.lineupTemplates.find((l) => l.name === 'Template C')!;
    await lineupsApi.update(templateC.id, { lines: [...templateC.lines, { type: 'FUEL', description: null, defaultCents: 0 }] });
    const templateA = db.reference.lineupTemplates.find((l) => l.name === 'Template A')!;
    const error = await apiError(
      lineupsApi.update(templateA.id, { lines: [...templateA.lines, { type: 'DJ', description: null, defaultCents: 0 }] }),
    );
    expect(error.fields).toEqual({ [`lines[${templateA.lines.length}].type`]: 'INVALID_VALUE' });
  });

  it('accountants get 403', async () => {
    signInMock(ACCOUNTANT_EMAIL);
    expect((await apiError(musicianRolesApi.list())).status).toBe(403);
    expect((await apiError(musicianRolesApi.create({ nameFi: 'Role Q' }))).status).toBe(403);
  });
});
