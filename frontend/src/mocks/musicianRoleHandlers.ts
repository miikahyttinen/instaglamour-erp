// Mock handlers for docs/api-contract.md → "Role configuration — musician roles become data".
// Partners only (an accountant gets 403 from accountantGuard.ts). Roles live in
// db.reference.musicianRoles (musicianRoleStore.ts). Synthetic data only (BR-090).
import { http, HttpResponse } from 'msw';
import type { FieldCode } from '../api/enums';
import type {
  MusicianRole,
  MusicianRoleCreate,
  MusicianRoleOrder,
  MusicianRoleUpdate,
  MusicianRoleWithUsage,
} from '../api/types';
import { db } from './data';
import { allRoles, findRole, ROLE_NAME_MAX, roleKeyFrom, roleUsage } from './musicianRoleStore';
import { currentPartner, errorResponse, unauthenticated, validationError } from './util';

type Fields = Record<string, FieldCode>;

async function readJson<T>(request: Request): Promise<Partial<T>> {
  try {
    const body: unknown = await request.json();
    return typeof body === 'object' && body !== null ? (body as Partial<T>) : {};
  } catch {
    return {};
  }
}

const toRole = (r: MusicianRole): MusicianRole => ({ ...r });
const notFound = () => errorResponse(404, 'NOT_FOUND', 'Role not found');

/** nameFi: required, ≤ 60, unique among all roles (case-insensitive). */
function checkNameFi(fields: Fields, value: unknown, exceptKey?: string): string | undefined {
  if (value != null && typeof value !== 'string') {
    fields.nameFi = 'INVALID_VALUE';
    return undefined;
  }
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) fields.nameFi = 'REQUIRED';
  else if (name.length > ROLE_NAME_MAX) fields.nameFi = 'TOO_LONG';
  else if (allRoles().some((r) => r.key !== exceptKey && r.nameFi.toLowerCase() === name.toLowerCase())) {
    fields.nameFi = 'DUPLICATE';
  }
  return name;
}

/** nameEn: optional, ≤ 60; empty → null. */
function checkNameEn(fields: Fields, value: unknown): string | null {
  if (value != null && typeof value !== 'string') {
    fields.nameEn = 'INVALID_VALUE';
    return null;
  }
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length > ROLE_NAME_MAX) fields.nameEn = 'TOO_LONG';
  return name || null;
}

/** Re-numbers `sortOrder` 1…n in list order. */
function renumber() {
  allRoles().forEach((r, i) => {
    r.sortOrder = i + 1;
  });
}

export const musicianRoleHandlers = [
  http.get('/api/musician-roles', () => {
    if (!currentPartner()) return unauthenticated();
    const body: MusicianRoleWithUsage[] = allRoles().map((r) => ({ ...r, usage: roleUsage(r.key) }));
    return HttpResponse.json(body);
  }),

  http.post('/api/musician-roles', async ({ request }) => {
    if (!currentPartner()) return unauthenticated();
    const body = await readJson<MusicianRoleCreate>(request);
    const fields: Fields = {};
    const nameFi = checkNameFi(fields, body.nameFi);
    const nameEn = checkNameEn(fields, body.nameEn);
    if (Object.keys(fields).length > 0) return validationError(fields);
    const role: MusicianRole = {
      key: roleKeyFrom(nameFi!),
      nameFi: nameFi!,
      nameEn,
      sortOrder: allRoles().length + 1,
      active: true,
    };
    allRoles().push(role);
    renumber();
    return HttpResponse.json(toRole(role), { status: 201 });
  }),

  // Before `/:key`, so "order" is not taken for a key.
  http.put('/api/musician-roles/order', async ({ request }) => {
    if (!currentPartner()) return unauthenticated();
    const body = await readJson<MusicianRoleOrder>(request);
    const keys = body.keys;
    const current = allRoles().map((r) => r.key);
    const valid =
      Array.isArray(keys) &&
      keys.length === current.length &&
      new Set(keys).size === keys.length &&
      keys.every((k) => typeof k === 'string' && current.includes(k));
    if (!valid) return validationError({ keys: 'INVALID_VALUE' });
    db.reference.musicianRoles = keys.map((k) => findRole(k)!);
    renumber();
    return HttpResponse.json(allRoles().map(toRole));
  }),

  http.patch('/api/musician-roles/:key', async ({ request, params }) => {
    if (!currentPartner()) return unauthenticated();
    const role = findRole(String(params.key));
    if (!role) return notFound();
    const body = await readJson<MusicianRoleUpdate>(request);
    const fields: Fields = {};
    const nameFi = body.nameFi === undefined ? undefined : checkNameFi(fields, body.nameFi, role.key);
    const nameEn = body.nameEn === undefined ? undefined : checkNameEn(fields, body.nameEn);
    if (body.active !== undefined && typeof body.active !== 'boolean') fields.active = 'INVALID_VALUE';
    if (Object.keys(fields).length > 0) return validationError(fields);
    if (nameFi !== undefined) role.nameFi = nameFi;
    if (nameEn !== undefined) role.nameEn = nameEn;
    if (body.active !== undefined) role.active = body.active;
    return HttpResponse.json(toRole(role));
  }),

  http.delete('/api/musician-roles/:key', ({ params }) => {
    if (!currentPartner()) return unauthenticated();
    const key = String(params.key);
    if (!findRole(key)) return notFound();
    const usage = roleUsage(key);
    if (usage.costLines + usage.lineups + usage.people > 0) {
      return errorResponse(409, 'ROLE_IN_USE', 'Role in use');
    }
    db.reference.musicianRoles = allRoles().filter((r) => r.key !== key);
    renumber();
    return new HttpResponse(null, { status: 204 });
  }),
];
