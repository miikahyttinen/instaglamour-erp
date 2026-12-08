/**
 * Hot days (docs/api-contract.md "Hot days (owner request 2026-12-08)"; TASK-069).
 * Partners only: not on the accountant allowlist (auth/accountantAccess.ts), so an accountant gets 403.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { dateFromIso, isIsoDate } from '../domain/dates.js';
import { parseInput, validationError } from '../http/errors.js';
import { findHotDays, HOT_DAYS_MAX_RANGE_DAYS } from '../offers/hotDays.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Missing or empty → REQUIRED; anything else that is not a real `YYYY-MM-DD` date → INVALID_VALUE.
const dateParam = z.string().min(1).refine(isIsoDate, { message: 'INVALID_VALUE' });

const hotDaysQuery = z.object({ from: dateParam, to: dateParam });

export function hotDayRoutes(app: FastifyInstance, deps: AppDeps): void {
  const { db } = deps;

  app.get('/api/hot-days', async (request) => {
    const { from, to } = parseInput(hotDaysQuery, request.query);
    // `from > to` or a span over the limit: reported on `to`.
    const spanDays = (dateFromIso(to).getTime() - dateFromIso(from).getTime()) / DAY_MS;
    if (spanDays < 0 || spanDays > HOT_DAYS_MAX_RANGE_DAYS) throw validationError({ to: 'INVALID_VALUE' });
    return findHotDays(db, from, to);
  });
}
