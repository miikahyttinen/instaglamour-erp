// Seed of the configured musician roles = the 13 roles that existed as a code list, with their
// former UI labels (generic instrument names, no business data). No imports from the mock db, so
// data.ts and tests can use it without import cycles.
import type { RoleKey } from '../api/enums';
import type { MusicianRole } from '../api/types';

const SEED: [key: RoleKey, nameFi: string, nameEn: string][] = [
  ['VOC', 'Laulu', 'Vocals'],
  ['BACKING_VOC', 'Taustalaulu', 'Backing vocals'],
  ['VOC_KEYS', 'Laulu & koskettimet', 'Vocal & Keys'],
  ['BASS', 'Basso', 'Bass'],
  ['GUITAR', 'Kitara', 'Guitar'],
  ['DRUMS', 'Rummut', 'Drums'],
  ['KEYS', 'Koskettimet', 'Keys'],
  ['MIX', 'Miksaus', 'Mixing'],
  ['SAX', 'Saksofoni', 'Saxophone'],
  ['TRUMPET', 'Trumpetti', 'Trumpet'],
  ['TROMBONE', 'Pasuuna', 'Trombone'],
  ['VIOLIN', 'Viulu', 'Violin'],
  ['DJ', 'DJ', 'DJ'],
];

/** The seeded roles (migration state): all active, in the former code-list order. */
export function seedMusicianRoles(): MusicianRole[] {
  return SEED.map(([key, nameFi, nameEn], i) => ({ key, nameFi, nameEn, sortOrder: i + 1, active: true }));
}
