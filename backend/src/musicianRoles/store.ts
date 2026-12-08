/**
 * Musician roles as data (api-contract "Role configuration — musician roles become data",
 * 2026-12-07; TASK-066). The table `musician_role` is the only list of musician (person) roles;
 * everything that used the former code lists (PERSON_ROLES / MUSICIAN_ROLES) reads it from here.
 *
 * - A type is valid for a NEW use (new cost line, lineup line, person role, event lines copied from a
 *   lineup) when it is a fixed type or an ACTIVE role; existing uses of an inactive role stay valid.
 * - Role writes (create, rename, reorder, delete, seed upsert) hold one advisory lock; a use takes a
 *   key-share row lock on the roles it uses (`lockRolesForUse`), so a role can't be deleted while a
 *   transaction is adding a use of it.
 */
import { isFixedCostType, OTHER_ROLE, RESERVED_ROLE_KEYS, ROLE_KEY_MAX } from '../domain/enums.js';
import type { MusicianRole, Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../events/store.js';
import { validationError, type FieldCode } from '../http/errors.js';

export const ROLE_NAME_MAX = 60;

/** Advisory lock held by every musician role write (names, keys and order are checked under it). */
export const MUSICIAN_ROLE_LOCK = 'musician_role:write';

/** api-contract `MusicianRole`. */
export interface MusicianRoleDto {
  key: string;
  nameFi: string;
  nameEn: string | null;
  sortOrder: number;
  active: boolean;
}

export interface RoleUsage {
  /** Cost lines with this type, on all events incl. deleted ones. */
  costLines: number;
  /** Lineups with at least one line of this type. */
  lineups: number;
  /** People whose roles contain this key (active or not). */
  people: number;
}

export type MusicianRoleWithUsage = MusicianRoleDto & { usage: RoleUsage };

/**
 * The roles the migration 20261207130000_musician_roles created (keys, the UI's former FI/EN labels,
 * order). Used only to restore the table when all data is emptied (`npm run db:reset`, tests);
 * after that the table is managed in the app and the seed.
 */
export const INITIAL_MUSICIAN_ROLES: readonly { key: string; nameFi: string; nameEn: string }[] = [
  { key: 'VOC', nameFi: 'Laulu', nameEn: 'Vocals' },
  { key: 'BACKING_VOC', nameFi: 'Taustalaulu', nameEn: 'Backing vocals' },
  { key: 'VOC_KEYS', nameFi: 'Laulu & koskettimet', nameEn: 'Vocal & Keys' },
  { key: 'BASS', nameFi: 'Basso', nameEn: 'Bass' },
  { key: 'GUITAR', nameFi: 'Kitara', nameEn: 'Guitar' },
  { key: 'DRUMS', nameFi: 'Rummut', nameEn: 'Drums' },
  { key: 'KEYS', nameFi: 'Koskettimet', nameEn: 'Keys' },
  { key: 'MIX', nameFi: 'Miksaus', nameEn: 'Mixing' },
  { key: 'SAX', nameFi: 'Saksofoni', nameEn: 'Saxophone' },
  { key: 'TRUMPET', nameFi: 'Trumpetti', nameEn: 'Trumpet' },
  { key: 'TROMBONE', nameFi: 'Pasuuna', nameEn: 'Trombone' },
  { key: 'VIOLIN', nameFi: 'Viulu', nameEn: 'Violin' },
  { key: 'DJ', nameFi: 'DJ', nameEn: 'DJ' },
];

/** Delete all roles and recreate INITIAL_MUSICIAN_ROLES (only after every use was deleted). */
export async function restoreInitialMusicianRoles(tx: Prisma.TransactionClient): Promise<void> {
  await tx.musicianRole.deleteMany();
  await tx.musicianRole.createMany({ data: INITIAL_MUSICIAN_ROLES.map((r, sortOrder) => ({ ...r, sortOrder, active: true })) });
}

export function toMusicianRoleDto(r: MusicianRole): MusicianRoleDto {
  return { key: r.key, nameFi: r.nameFi, nameEn: r.nameEn, sortOrder: r.sortOrder, active: r.active };
}

export const roleOrderBy = [{ sortOrder: 'asc' }, { key: 'asc' }] as const satisfies Prisma.MusicianRoleOrderByWithRelationInput[];

export function loadMusicianRoles(db: Tx): Promise<MusicianRole[]> {
  return db.musicianRole.findMany({ orderBy: roleOrderBy });
}

/** All roles (incl. inactive) in configured order, with lookups. */
export class RoleCatalog {
  private readonly byKey: ReadonlyMap<string, MusicianRole>;
  private readonly position: ReadonlyMap<string, number>;

  constructor(readonly roles: readonly MusicianRole[]) {
    this.byKey = new Map(roles.map((r) => [r.key, r]));
    this.position = new Map(roles.map((r, i) => [r.key, i]));
  }

  get(key: string): MusicianRole | undefined {
    return this.byKey.get(key);
  }

  /** The key is a configured role (active or not). */
  has(key: unknown): key is string {
    return typeof key === 'string' && this.byKey.has(key);
  }

  isActive(key: unknown): boolean {
    return typeof key === 'string' && this.byKey.get(key)?.active === true;
  }

  /** Active role keys in configured order: what new choices offer. */
  activeKeys(): string[] {
    return this.roles.filter((r) => r.active).map((r) => r.key);
  }

  /** A type a NEW use may have: a fixed type or an active role. */
  isUsableType(type: unknown): boolean {
    return isFixedCostType(type) || this.isActive(type);
  }

  /**
   * Person roles as the contract shows them: unique, in configured order. Keys that are not roles
   * (never expected: every write is validated) keep their place after the roles.
   */
  sortKeys(keys: readonly string[]): string[] {
    const unique = [...new Set(keys)];
    const known = unique.filter((k) => this.position.has(k)).sort((a, b) => this.position.get(a)! - this.position.get(b)!);
    return [...known, ...unique.filter((k) => !this.position.has(k))];
  }

  /** Public role names of a type (FreelancerLine, PublicPurchaseOrder): null for fixed / unknown types. */
  typeNames(type: string): { typeNameFi: string | null; typeNameEn: string | null } {
    const role = type === OTHER_ROLE ? undefined : this.byKey.get(type);
    return { typeNameFi: role?.nameFi ?? null, typeNameEn: role?.nameEn ?? null };
  }
}

export async function loadRoleCatalog(db: Tx): Promise<RoleCatalog> {
  return new RoleCatalog(await loadMusicianRoles(db));
}

/**
 * Inside a transaction that adds uses of these types: key-share lock their role rows (a concurrent
 * DELETE waits, and then sees the use) and return the roles as they are now. Fixed types are ignored.
 */
export async function lockRolesForUse(tx: Prisma.TransactionClient, types: readonly string[]): Promise<RoleCatalog> {
  const keys = [...new Set(types.filter((t) => !isFixedCostType(t)))];
  if (keys.length === 0) return new RoleCatalog([]);
  const rows = await tx.$queryRaw<MusicianRole[]>`
    SELECT "key", "name_fi" AS "nameFi", "name_en" AS "nameEn", "sort_order" AS "sortOrder", "active",
           "created_at" AS "createdAt", "updated_at" AS "updatedAt"
    FROM "musician_role" WHERE "key" = ANY(${keys}::text[])
    ORDER BY "sort_order", "key"
    FOR KEY SHARE`;
  return new RoleCatalog(rows);
}

/**
 * Inside a transaction adding uses of these types: throws 400 with `fieldFor(type)` → INVALID_VALUE
 * for every type that is neither fixed nor an active role (after locking the roles, see above).
 */
export async function assertTypesUsable(
  tx: Prisma.TransactionClient,
  types: readonly string[],
  fieldFor: (type: string, index: number) => string,
): Promise<void> {
  const roles = await lockRolesForUse(tx, types);
  const fields: Record<string, FieldCode> = {};
  types.forEach((t, i) => {
    if (!roles.isUsableType(t)) fields[fieldFor(t, i)] = 'INVALID_VALUE';
  });
  if (Object.keys(fields).length > 0) throw validationError(fields);
}

/** Read-only check (no lock) of one type for a new use: a fixed type or an active role. */
export async function isUsableType(db: Tx, type: string): Promise<boolean> {
  if (isFixedCostType(type)) return true;
  const role = await db.musicianRole.findUnique({ where: { key: type }, select: { active: true } });
  return role?.active === true;
}

/** Serialise role writes (names, keys and order are checked under this lock). */
export async function lockMusicianRoleWrites(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${MUSICIAN_ROLE_LOCK}, 0))`;
}

/** FI names compare trimmed and case-insensitively (as the index "musician_role_name_fi_lower_key"). */
export const roleNameKey = (name: string) => name.trim().toLowerCase();

/** The role whose FI name equals `name` (case-insensitive, trimmed), other than `exceptKey`. */
export async function findRoleByNameFi(db: Tx, name: string, exceptKey: string | null = null): Promise<{ key: string } | null> {
  const rows = await db.$queryRaw<{ key: string }[]>`
    SELECT "key" FROM "musician_role"
    WHERE lower(btrim("name_fi")) = lower(btrim(${name}))
      AND (${exceptKey}::text IS NULL OR "key" <> ${exceptKey}::text)
    LIMIT 1`;
  return rows[0] ?? null;
}

/**
 * The key part generated from a FI name: ä/å → A, ö → O (other accents dropped), uppercase,
 * non-alphanumerics → `_` (collapsed, trimmed), at most 40 characters. A name with no usable
 * character gives `ROLE`.
 */
export function roleKeyBase(nameFi: string): string {
  const base = nameFi
    .replace(/[äÄåÅ]/g, 'A')
    .replace(/[öÖ]/g, 'O')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return base.slice(0, ROLE_KEY_MAX).replace(/_+$/, '') || 'ROLE';
}

/**
 * A new role's key: `roleKeyBase(nameFi)`, or with `_2`, `_3`… appended (the base shortened to stay
 * within 40) when it collides with an existing role key (`taken`), a fixed cost type or a removed
 * legacy role code.
 */
export function generateRoleKey(nameFi: string, taken: ReadonlySet<string>): string {
  const base = roleKeyBase(nameFi);
  const free = (key: string) => !taken.has(key) && !RESERVED_ROLE_KEYS.has(key);
  if (free(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `_${n}`;
    const key = `${base.slice(0, ROLE_KEY_MAX - suffix.length).replace(/_+$/, '')}${suffix}`;
    if (free(key)) return key;
  }
}

/** Usage counts per role key (missing keys → all 0). */
export async function loadRoleUsage(db: Tx): Promise<Map<string, RoleUsage>> {
  // One after the other: `db` may be a transaction.
  const costLines = await db.$queryRaw<{ key: string; n: number }[]>`
    SELECT cl."type" AS "key", COUNT(*)::int AS "n"
    FROM "cost_line" AS cl JOIN "musician_role" AS r ON r."key" = cl."type"
    GROUP BY cl."type"`;
  const lineups = await db.$queryRaw<{ key: string; n: number }[]>`
    SELECT ll."type" AS "key", COUNT(DISTINCT ll."template_id")::int AS "n"
    FROM "lineup_line" AS ll JOIN "musician_role" AS r ON r."key" = ll."type"
    GROUP BY ll."type"`;
  const people = await db.$queryRaw<{ key: string; n: number }[]>`
    SELECT pr."key", COUNT(DISTINCT p."id")::int AS "n"
    FROM "person" AS p CROSS JOIN LATERAL unnest(p."roles") AS pr("key")
    JOIN "musician_role" AS r ON r."key" = pr."key"
    GROUP BY pr."key"`;
  const usage = new Map<string, RoleUsage>();
  const entry = (key: string) => {
    let u = usage.get(key);
    if (!u) usage.set(key, (u = { costLines: 0, lineups: 0, people: 0 }));
    return u;
  };
  for (const r of costLines) entry(r.key).costLines = r.n;
  for (const r of lineups) entry(r.key).lineups = r.n;
  for (const r of people) entry(r.key).people = r.n;
  return usage;
}

export const NO_USAGE: RoleUsage = { costLines: 0, lineups: 0, people: 0 };

export const isUnused = (u: RoleUsage) => u.costLines === 0 && u.lineups === 0 && u.people === 0;
