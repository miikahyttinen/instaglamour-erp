import { http, HttpResponse } from 'msw';
import type { FieldCode } from '../api/enums';
import { LANGUAGES } from '../api/enums';
import type { DevLoginRequest, ReferenceData, UpdateMeRequest } from '../api/types';
import { accountantGuardHandlers } from './accountantGuard';
import { budgetCategoryHandlers, budgetHandlers } from './budgetHandlers';
import { clientHandlers } from './clientHandlers';
import { db, setMockSession } from './data';
import { freelancerHandlers } from './freelancerHandlers';
import { costLineHandlers, eventHandlers, invoiceRowHandlers } from './eventHandlers';
import { hotDaysHandlers } from './hotDaysHandlers';
import { hoursHandlers } from './hoursHandlers';
import { importHandlers } from './importHandlers';
import { lineupHandlers } from './lineupHandlers';
import { musicianRoleHandlers } from './musicianRoleHandlers';
import { roleCostTypes } from './musicianRoleStore';
import { myEventsHandlers } from './myEventsHandlers';
import { offerHandlers } from './offerHandlers';
import { parameterHandlers } from './parameterHandlers';
import { peopleHandlers } from './peopleHandlers';
import { publicOfferHandlers } from './publicOfferHandlers';
import { purchaseOrderHandlers } from './purchaseOrderHandlers';
import { referencesHandlers } from './referencesHandlers';
import { tasksHandlers } from './tasksHandlers';
import { currentPartner, errorResponse, unauthenticated } from './util';

// Mock handlers per contract section. Each section has a handler array included in
// `handlers`: auth and reference here, the features in <feature>Handlers.ts (eventHandlers.ts
// also has cost lines and invoice rows), registered in navigation order. Mock state is in
// `db` (data.ts).

export const authHandlers = [
  http.post('/api/auth/dev-login', async ({ request }) => {
    const body = (await request.json()) as Partial<DevLoginRequest>;
    const email = body.email?.trim().toLowerCase();
    if (!email) return errorResponse(400, 'VALIDATION_ERROR', 'Email required', { email: 'REQUIRED' });
    const partner = db.partners.find((p) => p.active && p.email.toLowerCase() === email);
    if (!partner) return errorResponse(403, 'FORBIDDEN', 'Not a partner');
    setMockSession(partner.id);
    return HttpResponse.json(partner);
  }),

  http.post('/api/auth/logout', () => {
    setMockSession(null);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get('/api/me', () => {
    const me = currentPartner();
    return me ? HttpResponse.json(me) : unauthenticated();
  }),

  http.patch('/api/me', async ({ request }) => {
    const me = currentPartner();
    if (!me) return unauthenticated();
    const body = (await request.json()) as UpdateMeRequest;
    const fields: Record<string, FieldCode> = {};
    if (body.language !== undefined && !(LANGUAGES as readonly string[]).includes(body.language)) {
      fields.language = 'INVALID_VALUE';
    }
    if (body.selectedYear !== undefined && !Number.isInteger(body.selectedYear)) {
      fields.selectedYear = 'INVALID_VALUE';
    }
    if (Object.keys(fields).length > 0) {
      return errorResponse(400, 'VALIDATION_ERROR', 'Invalid input', fields);
    }
    if (body.language !== undefined) me.language = body.language;
    if (body.selectedYear !== undefined) me.selectedYear = body.selectedYear;
    return HttpResponse.json(me);
  }),
];

export const referenceHandlers = [
  http.get('/api/reference', () => {
    if (!currentPartner()) return unauthenticated();
    const body: ReferenceData = {
      partners: db.partners,
      ...db.reference,
      musicianRoles: db.reference.musicianRoles.map((r) => ({ ...r })),
      costTypes: { ...roleCostTypes(), ...db.reference.costTypes },
      // Active lineups only, without the store-only fields.
      lineupTemplates: db.reference.lineupTemplates
        .filter((l) => l.active)
        .map(({ id, name, lines }) => ({ id, name, lines: lines.map((line) => ({ ...line })) })),
    };
    return HttpResponse.json(body);
  }),
];

export const handlers = [
  // First: an accountant session gets 403 on everything outside its allowlist.
  ...accountantGuardHandlers,
  ...authHandlers,
  ...publicOfferHandlers,
  ...freelancerHandlers,
  ...referenceHandlers,
  ...offerHandlers,
  ...hotDaysHandlers,
  ...referencesHandlers,
  ...myEventsHandlers,
  ...eventHandlers,
  ...costLineHandlers,
  ...invoiceRowHandlers,
  ...purchaseOrderHandlers,
  ...clientHandlers,
  ...peopleHandlers,
  ...tasksHandlers,
  ...hoursHandlers,
  ...budgetHandlers,
  ...budgetCategoryHandlers,
  ...lineupHandlers,
  ...musicianRoleHandlers,
  ...parameterHandlers,
  ...importHandlers,
];
