/**
 * Musician roles (api-contract "Role configuration — musician roles become data", 2026-12-07;
 * TASK-066): GET/POST /api/musician-roles, PATCH/DELETE /api/musician-roles/{key},
 * PUT /api/musician-roles/order. Partners only (accountants get 403 from the allowlist guard).
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { flag, optionalText, requiredText } from '../events/schemas.js';
import { inTransaction } from '../events/store.js';
import { AppError, notFound, parseInput, validationError } from '../http/errors.js';
import {
  findRoleByNameFi,
  generateRoleKey,
  isUnused,
  loadMusicianRoles,
  loadRoleUsage,
  lockMusicianRoleWrites,
  NO_USAGE,
  ROLE_NAME_MAX,
  roleOrderBy,
  toMusicianRoleDto,
  type MusicianRoleWithUsage,
} from '../musicianRoles/store.js';
import { isUniqueViolation } from './budgetCategories.js';

type KeyParams = { Params: { key: string } };

const createBody = z.object({ nameFi: requiredText(ROLE_NAME_MAX), nameEn: optionalText(ROLE_NAME_MAX) });
const patchBody = z.object({
  nameFi: requiredText(ROLE_NAME_MAX).optional(),
  nameEn: optionalText(ROLE_NAME_MAX),
  active: flag.optional(),
});
/** Any problem with `keys` (not a list of strings, missing/extra/duplicate key) → `keys: INVALID_VALUE`. */
const orderBody = z.object({
  keys: z.custom<string[]>((v) => Array.isArray(v) && v.every((k) => typeof k === 'string'), { message: 'INVALID_VALUE' }),
});

const duplicateName = () => validationError({ nameFi: 'DUPLICATE' }, 'A role with this name already exists');
const roleNotFound = () => notFound('Musician role not found');

/** A unique violation (FI name index, or a key taken meanwhile) becomes 400 nameFi: DUPLICATE. */
async function asDuplicateError<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (isUniqueViolation(err)) throw duplicateName();
    throw err;
  }
}

export function musicianRoleRoutes(app: FastifyInstance, deps: AppDeps): void {
  const { db } = deps;

  app.get('/api/musician-roles', async (): Promise<MusicianRoleWithUsage[]> => {
    const [roles, usage] = await Promise.all([loadMusicianRoles(db), loadRoleUsage(db)]);
    return roles.map((r) => ({ ...toMusicianRoleDto(r), usage: usage.get(r.key) ?? NO_USAGE }));
  });

  app.post('/api/musician-roles', async (request, reply) => {
    request.requirePartner();
    const body = parseInput(createBody, request.body);
    const created = await asDuplicateError(() =>
      inTransaction(db, async (tx) => {
        await lockMusicianRoleWrites(tx);
        if (await findRoleByNameFi(tx, body.nameFi)) throw duplicateName();
        const roles = await tx.musicianRole.findMany({ select: { key: true, sortOrder: true } });
        const key = generateRoleKey(body.nameFi, new Set(roles.map((r) => r.key)));
        const sortOrder = roles.reduce((max, r) => Math.max(max, r.sortOrder), -1) + 1;
        return tx.musicianRole.create({
          data: { key, nameFi: body.nameFi, nameEn: body.nameEn ?? null, sortOrder, active: true },
        });
      }),
    );
    return reply.status(201).send(toMusicianRoleDto(created));
  });

  // Registered before the `:key` routes; keys are uppercase, so "order" is never a key.
  app.put('/api/musician-roles/order', async (request) => {
    request.requirePartner();
    const { keys } = parseInput(orderBody, request.body);
    const roles = await inTransaction(db, async (tx) => {
      await lockMusicianRoleWrites(tx);
      const current = await tx.musicianRole.findMany({ orderBy: roleOrderBy });
      const known = new Set(current.map((r) => r.key));
      const valid = keys.length === current.length && new Set(keys).size === keys.length && keys.every((k) => known.has(k));
      if (!valid) throw validationError({ keys: 'INVALID_VALUE' }, 'keys must list every role key exactly once');
      const byKey = new Map(current.map((r) => [r.key, r]));
      for (const [sortOrder, key] of keys.entries()) {
        if (byKey.get(key)!.sortOrder !== sortOrder) await tx.musicianRole.update({ where: { key }, data: { sortOrder } });
      }
      return tx.musicianRole.findMany({ orderBy: roleOrderBy });
    });
    return roles.map(toMusicianRoleDto);
  });

  app.patch<KeyParams>('/api/musician-roles/:key', async (request) => {
    request.requirePartner();
    const body = parseInput(patchBody, request.body);
    const { key } = request.params;
    const updated = await asDuplicateError(() =>
      inTransaction(db, async (tx) => {
        await lockMusicianRoleWrites(tx);
        const role = await tx.musicianRole.findUnique({ where: { key } });
        if (!role) throw roleNotFound();
        const data = {
          ...(body.nameFi !== undefined && body.nameFi !== role.nameFi && { nameFi: body.nameFi }),
          ...(body.nameEn !== undefined && body.nameEn !== role.nameEn && { nameEn: body.nameEn }),
          ...(body.active !== undefined && body.active !== role.active && { active: body.active }),
        };
        if (data.nameFi !== undefined && (await findRoleByNameFi(tx, data.nameFi, key))) throw duplicateName();
        if (Object.keys(data).length === 0) return role;
        return tx.musicianRole.update({ where: { key }, data });
      }),
    );
    return toMusicianRoleDto(updated);
  });

  app.delete<KeyParams>('/api/musician-roles/:key', async (request, reply) => {
    request.requirePartner();
    const { key } = request.params;
    await inTransaction(db, async (tx) => {
      await lockMusicianRoleWrites(tx);
      // Row lock: a transaction adding a use of this role (key-share lock) and the delete wait for each other.
      const locked = await tx.$queryRaw<{ key: string }[]>`SELECT "key" FROM "musician_role" WHERE "key" = ${key} FOR UPDATE`;
      if (locked.length === 0) throw roleNotFound();
      const usage = (await loadRoleUsage(tx)).get(key) ?? NO_USAGE;
      if (!isUnused(usage)) {
        throw new AppError('ROLE_IN_USE', 'The role is in use; deactivate it instead', undefined, { usage });
      }
      await tx.musicianRole.delete({ where: { key } });
    });
    return reply.status(204).send();
  });
}
