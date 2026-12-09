/**
 * Hot days (docs/api-contract.md "Hot days count gigs, not offers (owner request 2026-12-09)"; TASK-070) and
 * manual hot-day marks ("Manual hot-day marks (owner request 2026-12-09)"; TASK-071).
 * Partners only: not on the accountant allowlist (auth/accountantAccess.ts), so an accountant gets 403.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { dateFromIso, isIsoDate } from '../domain/dates.js';
import { parseInput, validationError, zodErrorToFields, type FieldCode } from '../http/errors.js';
import {
  clearHotDayMark,
  findEventHotDays,
  findHotDayMarks,
  findOfferHotDays,
  HOT_DAY_KINDS,
  HOT_DAYS_MAX_RANGE_DAYS,
  setHotDayMark,
} from '../hotDays/hotDays.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Missing or empty → REQUIRED; anything else that is not a real `YYYY-MM-DD` date → INVALID_VALUE.
const dateParam = z.string().min(1).refine(isIsoDate, { message: 'INVALID_VALUE' });

const rangeQuery = z.object({ from: dateParam, to: dateParam });

const hotDaysQuery = rangeQuery.extend({
  // Optional; empty, repeated or unknown → INVALID_VALUE.
  kind: z.enum(HOT_DAY_KINDS, { message: 'INVALID_VALUE' }).default('events'),
});

// Missing/null → REQUIRED; anything but a JSON boolean → INVALID_VALUE. Unknown keys are ignored.
const markBody = z.object({ hot: z.boolean() });

type DateParams = { Params: { date: string } };

/** `from > to` or a span over the limit: reported on `to`. */
function checkSpan(from: string, to: string): void {
  const spanDays = (dateFromIso(to).getTime() - dateFromIso(from).getTime()) / DAY_MS;
  if (spanDays < 0 || spanDays > HOT_DAYS_MAX_RANGE_DAYS) throw validationError({ to: 'INVALID_VALUE' });
}

export function hotDayRoutes(app: FastifyInstance, deps: AppDeps): void {
  const { db } = deps;

  app.get('/api/hot-days', async (request) => {
    const { from, to, kind } = parseInput(hotDaysQuery, request.query);
    checkSpan(from, to);
    return kind === 'offers' ? findOfferHotDays(db, from, to) : findEventHotDays(db, from, to);
  });

  // Static route: takes precedence over `/api/hot-days/:date` in the router.
  app.get('/api/hot-days/marks', async (request) => {
    const { from, to } = parseInput(rangeQuery, request.query);
    checkSpan(from, to);
    return findHotDayMarks(db, from, to);
  });

  app.put<DateParams>('/api/hot-days/:date', async (request) => {
    const partner = request.requirePartner();
    // Path and body errors are reported together.
    const fields: Record<string, FieldCode> = {};
    if (!isIsoDate(request.params.date)) fields.date = 'INVALID_VALUE';
    const body = markBody.safeParse(request.body ?? {}, { reportInput: true });
    if (!body.success) Object.assign(fields, zodErrorToFields(body.error));
    if (Object.keys(fields).length > 0 || !body.success) throw validationError(fields);
    return setHotDayMark(db, request.params.date, body.data.hot, partner.id);
  });

  app.delete<DateParams>('/api/hot-days/:date', async (request, reply) => {
    if (!isIsoDate(request.params.date)) throw validationError({ date: 'INVALID_VALUE' });
    await clearHotDayMark(db, request.params.date);
    return reply.status(204).send();
  });
}
