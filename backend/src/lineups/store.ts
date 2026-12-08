/**
 * Lineups (api-contract "Lineups and settings page", owner decision 2026-11-06): the cost templates
 * of new events. Shapes, validation and the shared name rule (unique case-insensitively, trimmed).
 */
import { z } from 'zod';
import { DESCRIPTION_REQUIRED_TYPES, isFixedCostType, type CostType } from '../domain/enums.js';
import type { LineupLineInput } from '../domain/costLines.js';
import type { LineupLine, LineupTemplate, Prisma } from '../generated/prisma/client.js';
import { flag, money, optionalText, requiredText } from '../events/schemas.js';
import type { Tx } from '../events/store.js';
import { validationError, zodErrorToFields, type FieldCode } from '../http/errors.js';
import { lockRolesForUse } from '../musicianRoles/store.js';

/** Most lines one lineup may have. */
export const MAX_LINEUP_LINES = 100;

/** Advisory lock held while a lineup name is checked and written (no two lineups with the same name). */
export const LINEUP_NAME_LOCK = 'lineup_template:name';

export const lineupLineSchema = z
  .object({
    /** A fixed type or a musician role key (TASK-066; checked against the table by `assertLineupLineTypes`). */
    type: z.string(),
    description: optionalText(),
    defaultCents: money,
  })
  .superRefine((line, ctx) => {
    if (DESCRIPTION_REQUIRED_TYPES.has(line.type) && !line.description) {
      ctx.addIssue({ code: 'custom', path: ['description'], message: 'DESCRIPTION_REQUIRED' });
    }
  })
  .transform((l): LineupLineInput => ({ type: l.type, description: l.description ?? null, defaultCents: l.defaultCents }));

/** More than MAX_LINEUP_LINES lines → `lines: TOO_LONG` (contract clarification). */
const lines = z.array(lineupLineSchema).max(MAX_LINEUP_LINES, { message: 'TOO_LONG' });

export const lineupCreateBody = z.object({ name: requiredText(), lines: lines.optional() });
export const lineupPatchBody = z.object({ name: requiredText().optional(), active: flag.optional(), lines: lines.optional() });

/** api-contract `LineupLine`. */
export interface LineupLineDto {
  type: CostType;
  description: string | null;
  defaultCents: number;
}

/** api-contract `LineupTemplate`. */
export interface LineupTemplateDto {
  id: string;
  name: string;
  active: boolean;
  lines: LineupLineDto[];
  eventCount: number;
}

export const lineupInclude = {
  lines: { orderBy: { position: 'asc' } },
  _count: { select: { events: true } },
} satisfies Prisma.LineupTemplateInclude;

export type LineupWithLines = LineupTemplate & { lines: LineupLine[]; _count: { events: number } };

export function toLineupLineDto(l: Pick<LineupLine, 'type' | 'description' | 'defaultCents'>): LineupLineDto {
  return { type: l.type, description: l.description, defaultCents: l.defaultCents };
}

export function toLineupTemplateDto(t: LineupWithLines): LineupTemplateDto {
  return { id: t.id, name: t.name, active: t.active, lines: t.lines.map(toLineupLineDto), eventCount: t._count.events };
}

/** Serialise lineup writes that check names (the database index is case-sensitive only). */
export async function lockLineupNames(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${LINEUP_NAME_LOCK}, 0))`;
}

/** The lineup with this name compared case-insensitively and trimmed, other than `exceptId`. */
export async function findLineupByName(db: Tx, name: string, exceptId: string | null = null): Promise<{ id: string } | null> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT "id"::text FROM "lineup_template"
    WHERE lower(btrim("name")) = lower(btrim(${name}))
      AND (${exceptId}::uuid IS NULL OR "id" <> ${exceptId}::uuid)
    ORDER BY "created_at", "id"
    LIMIT 1`;
  return rows[0] ?? null;
}

const lineTypeField = (index: number) => `lines[${index}].type`;

/**
 * Before the lineup is looked up (400 comes before 404): every line type must be a fixed type or an
 * existing musician role, else `lines[<index>].type: INVALID_VALUE`. No lock; see assertLineupLineTypes.
 */
export async function assertLineupLineTypesKnown(db: Tx, lines: readonly LineupLineInput[]): Promise<void> {
  const keys = [...new Set(lines.map((l) => l.type).filter((t) => !isFixedCostType(t)))];
  const known = new Set(
    keys.length > 0 ? (await db.musicianRole.findMany({ where: { key: { in: keys } }, select: { key: true } })).map((r) => r.key) : [],
  );
  const fields: Record<string, FieldCode> = {};
  lines.forEach((l, i) => {
    if (!isFixedCostType(l.type) && !known.has(l.type)) fields[lineTypeField(i)] = 'INVALID_VALUE';
  });
  if (Object.keys(fields).length > 0) throw validationError(fields);
}

/**
 * TASK-066, inside the write transaction (role rows key-share locked): a line's type must be a fixed
 * type or an active role. An inactive role is kept only as often as the lineup already has it
 * (`existing` = its current lines; replacing the list keeps those lines, it doesn't add new uses).
 */
export async function assertLineupLineTypes(
  tx: Prisma.TransactionClient,
  lines: readonly LineupLineInput[],
  existing: readonly { type: string }[],
): Promise<void> {
  const roles = await lockRolesForUse(
    tx,
    lines.map((l) => l.type),
  );
  const kept = new Map<string, number>();
  for (const l of existing) kept.set(l.type, (kept.get(l.type) ?? 0) + 1);
  const fields: Record<string, FieldCode> = {};
  lines.forEach((l, i) => {
    if (roles.isUsableType(l.type)) return;
    const left = kept.get(l.type) ?? 0;
    if (roles.has(l.type) && left > 0) {
      kept.set(l.type, left - 1);
      return;
    }
    fields[lineTypeField(i)] = 'INVALID_VALUE';
  });
  if (Object.keys(fields).length > 0) throw validationError(fields);
}

/** Replace a lineup's lines with `lines` (in order). */
export async function replaceLineupLines(tx: Prisma.TransactionClient, templateId: string, lines: readonly LineupLineInput[]): Promise<void> {
  await tx.lineupLine.deleteMany({ where: { templateId } });
  if (lines.length > 0) {
    await tx.lineupLine.createMany({
      data: lines.map((l, position) => ({ templateId, position, type: l.type, description: l.description, defaultCents: l.defaultCents })),
    });
  }
}

/**
 * Parse a lineup body; 400 VALIDATION_ERROR with line errors keyed `lines[<index>].<field>`
 * (e.g. `lines[2].description: DESCRIPTION_REQUIRED`), as the contract specifies.
 */
export function parseLineupBody<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input ?? {}, { reportInput: true });
  if (result.success) return result.data;
  const fields: Record<string, FieldCode> = {};
  for (const [key, code] of Object.entries(zodErrorToFields(result.error))) {
    fields[key.replace(/^lines\.(\d+)(?=\.|$)/, 'lines[$1]')] = code;
  }
  throw validationError(fields);
}
