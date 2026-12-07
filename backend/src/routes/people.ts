/** People endpoints (docs/api-contract.md "People"; UC-014, BR-024). */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { isoFromDate } from '../domain/dates.js';
import { notFound, parseInput, validationError } from '../http/errors.js';
import { requiredText, yearString } from '../events/schemas.js';
import { compareCostLines, costLinePurchaseOrderInclude, toCostLineDto } from '../events/serialize.js';
import { inTransaction, isUuid, yearDateRange } from '../events/store.js';
import { currentSessionTokenHash } from '../auth/session.js';
import { isAllowedEmail } from '../auth/allowedEmail.js';
import { ACTIVE_PARTNER_WHERE, grantPartner, normalizeEmail, revokePartner } from '../partners/store.js';
import { PARTNER_COLORS, PARTNER_ROLES } from '../domain/enums.js';
import { lockRolesForUse } from '../musicianRoles/store.js';
import { toPersonDtoWithCount, toPersonDtos } from '../people/store.js';
import { personInclude } from '../serializers.js';

type IdParams = { Params: { id: string } };

const listQuery = z.object({
  active: z.enum(['true', 'false', 'all'], { message: 'INVALID_VALUE' }).default('true'),
  /**
   * UC-032: true = has an active partner, false = doesn't (never a partner or removed). TASK-064:
   * "partner" = role PARTNER, so an active accountant counts as `false`.
   */
  partner: z.enum(['true', 'false'], { message: 'INVALID_VALUE' }).optional(),
  /**
   * TASK-027: people whose roles include this role. TASK-066: any existing musician role key, also an
   * inactive one; anything else (incl. OTHER_ROLE) → INVALID_VALUE (checked against the table).
   */
  role: z.string({ message: 'INVALID_VALUE' }).optional(),
});
const createBody = z.object({ name: requiredText() });
/**
 * A whole-list replacement: musician role keys (OTHER_ROLE is not a person role), no duplicates. Each
 * key must be an active role, or one the person already has (TASK-066); any problem → `roles: INVALID_VALUE`.
 */
const rolesInput = z.custom<string[]>(
  (v) => Array.isArray(v) && v.every((r) => typeof r === 'string') && new Set(v).size === v.length,
  { message: 'INVALID_VALUE' },
);
const updateBody = z.object({
  name: requiredText().optional(),
  active: z.boolean().optional(),
  roles: rolesInput.optional(),
});
const costLinesQuery = z.object({ year: yearString.optional() });
const partnerBody = z.object({
  email: requiredText(),
  /** TASK-064: default PARTNER; the same call changes an existing one's role. */
  role: z.enum(PARTNER_ROLES, { message: 'INVALID_VALUE' }).default('PARTNER'),
});
/** TASK-065: `color` is required (null clears it); any other value → INVALID_VALUE. */
const partnerColorBody = z.object({
  color: z
    .enum(PARTNER_COLORS, { error: (issue) => (issue.input === undefined ? 'REQUIRED' : 'INVALID_VALUE') })
    .nullable(),
});

type PersonWarning = { code: 'DUPLICATE_NAME' };

export function peopleRoutes(app: FastifyInstance, deps: AppDeps): void {
  const { db } = deps;

  const requirePerson = async (id: string) => {
    const person = isUuid(id) ? await db.person.findUnique({ where: { id }, include: personInclude }) : null;
    if (!person) throw notFound('Person not found');
    return person;
  };

  /** Duplicate = case-insensitive exact name match with another person (warning only). */
  const duplicateWarnings = async (name: string, exceptId?: string): Promise<PersonWarning[]> => {
    const count = await db.person.count({
      where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId && { id: { not: exceptId } }) },
    });
    return count > 0 ? [{ code: 'DUPLICATE_NAME' }] : [];
  };

  app.get('/api/people', async (request) => {
    const { active, partner, role } = parseInput(listQuery, request.query);
    if (role !== undefined && !(await db.musicianRole.findUnique({ where: { key: role }, select: { key: true } }))) {
      throw validationError({ role: 'INVALID_VALUE' });
    }
    const people = await db.person.findMany({
      where: {
        ...(active !== 'all' && { active: active === 'true' }),
        ...(partner === 'true' && { partner: { is: ACTIVE_PARTNER_WHERE } }),
        ...(partner === 'false' && { NOT: { partner: { is: ACTIVE_PARTNER_WHERE } } }),
        ...(role && { roles: { has: role } }),
      },
      include: personInclude,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return toPersonDtos(db, people);
  });

  app.post('/api/people', async (request, reply) => {
    const { name } = parseInput(createBody, request.body);
    const warnings = await duplicateWarnings(name);
    const person = await db.person.create({ data: { name }, include: personInclude });
    return reply.status(201).send({ person: await toPersonDtoWithCount(db, person), warnings });
  });

  app.patch<IdParams>('/api/people/:id', async (request) => {
    const body = parseInput(updateBody, request.body);
    const person = await requirePerson(request.params.id);
    const warnings = body.name === undefined ? [] : await duplicateWarnings(body.name, person.id);

    const data: { name?: string; active?: boolean; roles?: string[] } = {};
    if (body.name !== undefined && body.name !== person.name) data.name = body.name;
    if (body.active !== undefined && body.active !== person.active) data.active = body.active;
    const updated = await inTransaction(db, async (tx) => {
      if (body.roles !== undefined) {
        // TASK-066: adding a role needs an active one; a role the person already has may stay even
        // if it has been made inactive since. The row locks keep the roles from being deleted meanwhile.
        const roles = await lockRolesForUse(tx, body.roles);
        const held = new Set(person.roles);
        if (!body.roles.every((k) => roles.isActive(k) || (roles.has(k) && held.has(k)))) {
          throw validationError({ roles: 'INVALID_VALUE' });
        }
        // A set: the same roles in another order are a no-op (stored in the configured order). People
        // have no change history, so a roles change is not logged (contract).
        const next = roles.sortKeys(body.roles);
        if (next.length !== held.size || !next.every((k) => held.has(k))) data.roles = next;
      }
      return Object.keys(data).length > 0 ? tx.person.update({ where: { id: person.id }, data, include: personInclude }) : person;
    });
    return { person: await toPersonDtoWithCount(db, updated), warnings };
  });

  /** UC-032 / BR-110: make (or keep) the person an active partner with this email. */
  app.put<IdParams>('/api/people/:id/partner', async (request) => {
    const me = request.requirePartner();
    const body = parseInput(partnerBody, request.body);
    const email = normalizeEmail(body.email);
    if (!z.email().safeParse(email).success || !isAllowedEmail(deps.config, email)) {
      throw validationError({ email: 'INVALID_VALUE' });
    }
    if (!isUuid(request.params.id)) throw notFound('Person not found');
    await grantPartner(db, {
      personId: request.params.id,
      email,
      role: body.role,
      actorId: me.id,
      keepTokenHash: currentSessionTokenHash(request),
    });
    return toPersonDtoWithCount(db, await requirePerson(request.params.id));
  });

  /**
   * TASK-065: set / clear the badge colour of the person's sign-in user. Any role, active or not; only
   * `color` is written (email, role, active and sessions untouched). Accountants get 403 from the
   * accountant guard (not allowlisted). Order: validation (400) → existence (404).
   */
  app.patch<IdParams>('/api/people/:id/partner', async (request) => {
    request.requirePartner();
    const { color } = parseInput(partnerColorBody, request.body);
    const person = await requirePerson(request.params.id);
    if (!person.partner) throw notFound('Person is not a partner');
    if (person.partner.color === color) return toPersonDtoWithCount(db, person);
    await db.partner.update({ where: { id: person.partner.id }, data: { color } });
    return toPersonDtoWithCount(db, await requirePerson(person.id));
  });

  /** UC-032 A2 / BR-111, BR-112: deactivate the partner and revoke all its sessions. */
  app.delete<IdParams>('/api/people/:id/partner', async (request) => {
    const me = request.requirePartner();
    if (!isUuid(request.params.id)) throw notFound('Person not found');
    await revokePartner(db, { personId: request.params.id, actorId: me.id });
    return toPersonDtoWithCount(db, await requirePerson(request.params.id));
  });

  /**
   * The person's cost lines on non-deleted events (UC-014 A2). With `year`: that year, in event order.
   * Without: all years, newest event first (lines within an event keep their usual order).
   */
  app.get<IdParams>('/api/people/:id/cost-lines', async (request) => {
    const { year } = parseInput(costLinesQuery, request.query);
    const person = await requirePerson(request.params.id);
    const lines = await db.costLine.findMany({
      where: {
        personId: person.id,
        event: { deletedAt: null, ...(year !== undefined && { startDate: yearDateRange(year) }) },
      },
      include: { event: true, ...costLinePurchaseOrderInclude },
    });
    const eventDir = year === undefined ? -1 : 1;
    lines.sort(
      (a, b) =>
        eventDir *
          (a.event.startDate.getTime() - b.event.startDate.getTime() ||
            a.event.createdAt.getTime() - b.event.createdAt.getTime() ||
            (a.event.id < b.event.id ? -1 : a.event.id > b.event.id ? 1 : 0)) || compareCostLines(a, b),
    );

    // Same rules as the event economics: budgeted = Σ budgeted (BR-001), actual = Σ actual of paid lines (BR-002).
    let budgetedCents = 0;
    let actualCents = 0;
    for (const line of lines) {
      budgetedCents += line.budgetedCents;
      if (line.paidAt !== null) actualCents += line.actualCents ?? 0;
    }

    return {
      lines: lines.map(({ event, ...line }) => ({
        costLine: toCostLineDto(line),
        eventId: event.id,
        eventStartDate: isoFromDate(event.startDate),
        eventLineupName: event.lineupName,
        eventVenue: event.venue,
        eventStatus: event.status,
      })),
      totals: { budgetedCents, actualCents },
    };
  });
}
