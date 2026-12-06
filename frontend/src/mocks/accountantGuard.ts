// Mock of the server-side accountant allowlist (api-contract "Accountant role"). One handler in
// front of every other: for an accountant session, any route outside the allowlist answers
// 403 FORBIDDEN before the route's own handler (and its validation) runs. Partners and requests
// without a session fall through untouched. Public link endpoints (/api/public/…) never use the
// session and are not checked.
import { http } from 'msw';
import { currentPartner, errorResponse } from './util';

const ID = '[^/]+';

/** [method or '*', path pattern] an accountant may call. */
const ALLOWED: [string, RegExp][] = [
  ['*', /^\/api\/auth(\/.*)?$/],
  ['GET', /^\/api\/me$/],
  ['PATCH', /^\/api\/me$/],
  ['GET', /^\/api\/reference$/],
  ['GET', /^\/api\/invoice-rows$/],
  // PATCH /api/invoice-rows/{id}: only `status` (checked on the body below).
  ['PATCH', new RegExp(`^/api/invoice-rows/${ID}$`)],
  ['*', /^\/api\/purchase-orders(\/.*)?$/],
  ['GET', /^\/api\/people$/],
  ['GET', new RegExp(`^/api/people/${ID}/po-eligible-lines$`)],
];

/** True when an accountant may call `method path` (body rules aside). */
export function accountantMayCall(method: string, path: string): boolean {
  return ALLOWED.some(([m, re]) => (m === '*' || m === method.toUpperCase()) && re.test(path));
}

const forbidden = () => errorResponse(403, 'FORBIDDEN', 'Not allowed for an accountant');

/** Only `status` may be sent by an accountant on an invoice row. */
async function onlyStatus(request: Request): Promise<boolean> {
  try {
    const body: unknown = await request.clone().json();
    return typeof body === 'object' && body !== null && Object.keys(body).every((k) => k === 'status');
  } catch {
    return false;
  }
}

export const accountantGuardHandlers = [
  http.all('/api/*', async ({ request }) => {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/public/')) return undefined;
    const me = currentPartner();
    if (me?.role !== 'ACCOUNTANT') return undefined;
    if (!accountantMayCall(request.method, path)) return forbidden();
    if (request.method === 'PATCH' && path.startsWith('/api/invoice-rows/') && !(await onlyStatus(request))) {
      return forbidden();
    }
    return undefined;
  }),
];
