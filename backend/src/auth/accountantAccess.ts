/**
 * Accountant access (docs/api-contract.md "Accountant role", 2026-12-06; TASK-064): an ACCOUNTANT
 * session may call only the allowlisted routes below; everything else is 403 FORBIDDEN. This is the
 * single place the rule lives — routes do not check the role themselves.
 *
 * - Decided by the matched route pattern (`routeOptions.url`) and method, before the body is parsed
 *   and before any route validation, so a forbidden call never reaches a handler. Unknown routes
 *   (no matched pattern) are left alone and stay 404.
 * - `/api/auth/*`, the public routes and the healthcheck never resolve a session (see app.ts), so
 *   they are not affected.
 * - `PATCH /api/invoice-rows/{id}` is allowed with `status` only: any other body key → 403, checked
 *   after body parsing (preValidation) but still before the handler's own validation.
 * - Partners are never affected.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { forbidden } from '../http/errors.js';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Exact (method, route pattern) pairs an accountant may call. */
const ALLOWED_ROUTES: ReadonlySet<string> = new Set(
  (
    [
      ['GET', '/api/me'],
      ['PATCH', '/api/me'],
      ['GET', '/api/reference'],
      ['GET', '/api/invoice-rows'],
      ['PATCH', '/api/invoice-rows/:id'],
      // Needed to create a purchase order by hand.
      ['GET', '/api/people'],
      ['GET', '/api/people/:id/po-eligible-lines'],
    ] as const satisfies readonly (readonly [Method, string])[]
  ).map(([method, url]) => `${method} ${url}`),
);

/** Every partner purchase-order endpoint (list, get, create, pay, unpay, cancel, history, events). */
const PURCHASE_ORDERS_PREFIX = '/api/purchase-orders';

/** The only body key an accountant may send to `PATCH /api/invoice-rows/{id}`. */
const INVOICE_ROW_PATCH = 'PATCH /api/invoice-rows/:id';
const INVOICE_ROW_ACCOUNTANT_KEYS: ReadonlySet<string> = new Set(['status']);

const isAccountant = (request: FastifyRequest) => request.partner?.role === 'ACCOUNTANT';

/** `METHOD /pattern` of the matched route (HEAD is answered by the GET route), or null for unknown routes. */
function routeKey(request: FastifyRequest): string | null {
  const url = request.routeOptions.url;
  if (url === undefined) return null;
  const method = request.method === 'HEAD' ? 'GET' : request.method;
  return `${method} ${url}`;
}

export function isAccountantAllowed(method: string, url: string): boolean {
  return ALLOWED_ROUTES.has(`${method} ${url}`) || url === PURCHASE_ORDERS_PREFIX || url.startsWith(`${PURCHASE_ORDERS_PREFIX}/`);
}

/**
 * Register the guard. Must be added after the session hook (it reads `request.partner`); Fastify
 * runs hooks of the same kind in registration order.
 */
export function registerAccountantGuard(app: FastifyInstance): void {
  app.addHook('onRequest', (request, _reply, done) => {
    if (!isAccountant(request)) return done();
    const key = routeKey(request);
    if (key === null) return done(); // unknown route → 404 as usual
    const [method, url] = key.split(' ', 2) as [string, string];
    done(isAccountantAllowed(method, url) ? undefined : forbidden('Not available to an accountant'));
  });

  app.addHook('preValidation', (request, _reply, done) => {
    if (!isAccountant(request) || routeKey(request) !== INVOICE_ROW_PATCH) return done();
    const body: unknown = request.body;
    // Not an object: the handler answers 400 as for anyone.
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return done();
    const onlyStatus = Object.keys(body).every((k) => INVOICE_ROW_ACCOUNTANT_KEYS.has(k));
    done(onlyStatus ? undefined : forbidden('An accountant may change only the status of an invoice row'));
  });
}
