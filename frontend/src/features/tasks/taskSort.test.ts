import { describe, expect, it } from 'vitest';
import type { Partner, Task } from '../../api/types';
import { nextTaskSort, sortTasks } from './taskSort';

const partner = (id: string, name: string) => ({ id, name }) as Partner;
const task = (id: string, ownerId: string) => ({ id, ownerId }) as Task;
const ids = (tasks: Task[]) => tasks.map((t) => t.id);

// Synthetic names only (BR-090).
const partners = [partner('p1', 'Beta Aaa'), partner('p2', 'Alpha Zed'), partner('p3', 'Örjan X'), partner('p4', 'Zeta Y')];

describe('owner sort of the Tasks list (TASK-210)', () => {
  it('cycles default → A–Ö → Ö–A → default', () => {
    expect(nextTaskSort(null)).toBe('asc');
    expect(nextTaskSort('asc')).toBe('desc');
    expect(nextTaskSort('desc')).toBeNull();
  });

  it('sorts by the name as shown (first name), Finnish order, stable within one owner', () => {
    const list = [task('t1', 'p1'), task('t2', 'p3'), task('t3', 'p2'), task('t4', 'p1'), task('t5', 'p4')];
    expect(ids(sortTasks(list, 'asc', partners))).toEqual(['t3', 't1', 't4', 't5', 't2']);
    expect(ids(sortTasks(list, 'desc', partners))).toEqual(['t2', 't5', 't1', 't4', 't3']);
    expect(ids(sortTasks(list, null, partners))).toEqual(['t1', 't2', 't3', 't4', 't5']);
  });

  it('partners sharing a first name sort by the full name', () => {
    const same = [partner('a', 'Gamma Two'), partner('b', 'Gamma One')];
    expect(ids(sortTasks([task('t1', 'a'), task('t2', 'b')], 'asc', same))).toEqual(['t2', 't1']);
  });

  it('an owner missing from the reference data sorts last in both directions', () => {
    const list = [task('t1', 'unknown'), task('t2', 'p1'), task('t3', 'p2')];
    expect(ids(sortTasks(list, 'asc', partners))).toEqual(['t3', 't2', 't1']);
    expect(ids(sortTasks(list, 'desc', partners))).toEqual(['t2', 't3', 't1']);
  });

  it('returns a copy (the cached list is not reordered)', () => {
    const list = [task('t1', 'p1'), task('t2', 'p2')];
    sortTasks(list, 'asc', partners);
    expect(ids(list)).toEqual(['t1', 't2']);
  });
});
