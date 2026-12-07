// Client-side owner sort of the Tasks list (api-contract "Tasks sort by owner", TASK-210).
import type { Partner, Task } from '../../api/types';
import type { SortDir } from '../../components/excelTableState';
import { partnerShortName } from '../../components/partnerBadgeClass';

/** `null` = the API order (overdue first, then due date, then created). */
export type TaskSort = SortDir | null;

/** Per-viewer UI state, remembered in this browser. */
export const TASK_SORT_STORAGE_KEY = 'instaglamour.tasks.sort';

export function readTaskSort(): TaskSort {
  try {
    const value = window.localStorage.getItem(TASK_SORT_STORAGE_KEY);
    return value === 'asc' || value === 'desc' ? value : null;
  } catch {
    return null;
  }
}

export function storeTaskSort(sort: TaskSort): void {
  try {
    if (sort) window.localStorage.setItem(TASK_SORT_STORAGE_KEY, sort);
    else window.localStorage.removeItem(TASK_SORT_STORAGE_KEY);
  } catch {
    // Storage unavailable (private mode): the choice lasts for this page view only.
  }
}

/** Header click: default → A–Ö → Ö–A → default. */
export function nextTaskSort(sort: TaskSort): TaskSort {
  return sort === null ? 'asc' : sort === 'asc' ? 'desc' : null;
}

/** Finnish collation (å, ä, ö after z), case-insensitive. */
const collator = new Intl.Collator('fi', { numeric: true, sensitivity: 'base' });

/**
 * Sorted copy by the owner's name as shown (first name, or the full name when two partners share
 * it; then the full name). Tasks of one owner keep the API order; an owner missing from the
 * reference data sorts last in both directions. `null` returns the API order unchanged.
 */
export function sortTasks(tasks: readonly Task[], sort: TaskSort, partners: readonly Partner[]): Task[] {
  if (!sort) return [...tasks];
  const names = new Map(partners.map((p) => [p.id, p.name]));
  const sign = sort === 'asc' ? 1 : -1;
  const keyed = tasks.map((task, index) => {
    const full = names.get(task.ownerId);
    return { task, index, full, shown: full === undefined ? undefined : partnerShortName(full, partners) };
  });
  return keyed
    .sort((a, b) => {
      if (a.full === undefined || b.full === undefined) {
        if (a.full !== b.full) return a.full === undefined ? 1 : -1;
        return a.index - b.index;
      }
      return (
        (collator.compare(a.shown!, b.shown!) || collator.compare(a.full, b.full)) * sign || a.index - b.index
      );
    })
    .map((x) => x.task);
}
