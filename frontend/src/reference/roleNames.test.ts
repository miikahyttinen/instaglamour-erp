import { describe, expect, it } from 'vitest';
import { isConfiguredRole, isMusicianRole } from '../api/enums';
import type { MusicianRole } from '../api/types';
import i18n from '../i18n';
import { costTypeName, publicTypeName, roleName, withCurrentRoles } from './roleNames';

// Synthetic roles only (BR-090).
const roles: MusicianRole[] = [
  { key: 'ROLE_A', nameFi: 'Rooli A', nameEn: 'Role A', sortOrder: 1, active: true },
  { key: 'ROLE_B', nameFi: 'Rooli B', nameEn: null, sortOrder: 2, active: false },
  { key: 'ROLE_C', nameFi: 'Rooli C', nameEn: '  ', sortOrder: 3, active: true },
];

describe('role names (TASK-211)', () => {
  it('roleName: FI / EN by language, EN falls back to FI, unknown key → the key', () => {
    expect(roleName(roles, 'ROLE_A', 'fi')).toBe('Rooli A');
    expect(roleName(roles, 'ROLE_A', 'en')).toBe('Role A');
    expect(roleName(roles, 'ROLE_B', 'en')).toBe('Rooli B');
    expect(roleName(roles, 'ROLE_C', 'en')).toBe('Rooli C');
    expect(roleName(roles, 'ROLE_X', 'fi')).toBe('ROLE_X');
    expect(roleName(undefined, 'ROLE_A', 'fi')).toBe('ROLE_A');
  });

  it('costTypeName: fixed types from i18n, roles from data (inactive too), legacy history codes, else the key', () => {
    const fi = i18n.getFixedT('fi');
    const en = i18n.getFixedT('en');
    expect(costTypeName(fi, roles, 'OTHER_ROLE', 'fi')).toBe('Oma rooli');
    expect(costTypeName(en, roles, 'PRODUCTION', 'en')).toBe('Production');
    expect(costTypeName(fi, roles, 'FUEL', 'fi')).toBe('Polttoaine');
    expect(costTypeName(fi, roles, 'ROLE_B', 'fi')).toBe('Rooli B');
    expect(costTypeName(en, roles, 'ROLE_A', 'en')).toBe('Role A');
    expect(costTypeName(fi, roles, 'PIANO', 'fi')).toBe('Piano');
    expect(costTypeName(fi, roles, 'ROLE_X', 'fi')).toBe('ROLE_X');
    expect(costTypeName(fi, undefined, 'BASS', 'fi')).toBe('BASS');
  });

  it('withCurrentRoles: offered keys plus current (inactive / unknown) values, in configured order', () => {
    expect(withCurrentRoles(['ROLE_A', 'ROLE_C'], [], roles)).toEqual(['ROLE_A', 'ROLE_C']);
    expect(withCurrentRoles(['ROLE_A', 'ROLE_C'], ['ROLE_B'], roles)).toEqual(['ROLE_A', 'ROLE_B', 'ROLE_C']);
    expect(withCurrentRoles(['ROLE_A'], ['ROLE_X', 'ROLE_A'], roles)).toEqual(['ROLE_A', 'ROLE_X']);
    expect(withCurrentRoles(['ROLE_A', 'OTHER_ROLE'], ['ROLE_B'], roles)).toEqual(['ROLE_A', 'ROLE_B', 'OTHER_ROLE']);
  });

  it('publicTypeName: typeNameFi/En on the line, else the fixed type label', () => {
    const t = i18n.getFixedT('en');
    expect(publicTypeName(t, { type: 'ROLE_Q', typeNameFi: 'Rooli Q', typeNameEn: 'Role Q' }, 'en')).toBe('Role Q');
    expect(publicTypeName(t, { type: 'ROLE_Q', typeNameFi: 'Rooli Q', typeNameEn: null }, 'en')).toBe('Rooli Q');
    expect(publicTypeName(t, { type: 'ROLE_Q', typeNameFi: 'Rooli Q', typeNameEn: 'Role Q' }, 'fi')).toBe('Rooli Q');
    expect(publicTypeName(t, { type: 'OTHER_ROLE', typeNameFi: null, typeNameEn: null }, 'en')).toBe('Custom role');
    expect(publicTypeName(t, { type: 'ROLE_Q', typeNameFi: null, typeNameEn: null }, 'en')).toBe('ROLE_Q');
  });

  it('every non-fixed type is a musician role; OTHER_ROLE is musician but not a configured (person) role', () => {
    expect(isMusicianRole('ROLE_NEW')).toBe(true);
    expect(isMusicianRole('OTHER_ROLE')).toBe(true);
    expect(isMusicianRole('SALES')).toBe(false);
    expect(isMusicianRole('FUEL')).toBe(false);
    expect(isConfiguredRole('ROLE_NEW')).toBe(true);
    expect(isConfiguredRole('OTHER_ROLE')).toBe(false);
    expect(isConfiguredRole('OFFICE')).toBe(false);
  });
});
