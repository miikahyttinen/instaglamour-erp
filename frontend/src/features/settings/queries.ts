import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { rootKeys } from '../../api/cache';
import { lineupsApi, musicianRolesApi, parametersApi } from '../../api/endpoints';
import type { RoleKey } from '../../api/enums';
import type {
  Id,
  LineupTemplate,
  LineupTemplateCreate,
  LineupTemplateUpdate,
  MusicianRole,
  MusicianRoleCreate,
  MusicianRoleUpdate,
  MusicianRoleWithUsage,
  Parameter,
} from '../../api/types';
import { referenceKey } from '../../reference/useReference';

export const lineupKeys = {
  list: rootKeys.lineups,
};

export const musicianRoleKeys = {
  list: rootKeys.musicianRoles,
};

export const parameterKeys = {
  list: rootKeys.parameters,
};

/** Puts a changed lineup into the cached list and refetches the reference (active lineups). */
function applyLineup(queryClient: QueryClient, lineup: LineupTemplate) {
  queryClient.setQueryData<LineupTemplate[]>(lineupKeys.list, (prev) => {
    if (!prev) return [lineup];
    return prev.some((l) => l.id === lineup.id)
      ? prev.map((l) => (l.id === lineup.id ? lineup : l))
      : [...prev, lineup];
  });
  return queryClient.invalidateQueries({ queryKey: referenceKey });
}

/** All lineups (active first, then by name). There is no single-lineup GET: pages pick from this. */
export function useLineups() {
  return useQuery({ queryKey: lineupKeys.list, queryFn: lineupsApi.list });
}

export function useCreateLineup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: LineupTemplateCreate) => lineupsApi.create(body),
    onSuccess: (lineup) => applyLineup(queryClient, lineup),
  });
}

export function useUpdateLineup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: LineupTemplateUpdate }) => lineupsApi.update(id, body),
    onSuccess: (lineup) => applyLineup(queryClient, lineup),
  });
}

export function useDeleteLineup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => lineupsApi.remove(id),
    onSuccess: (_data, id) => {
      queryClient.setQueryData<LineupTemplate[]>(lineupKeys.list, (prev) => prev?.filter((l) => l.id !== id));
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: lineupKeys.list }),
        queryClient.invalidateQueries({ queryKey: referenceKey }),
      ]);
    },
    // LINEUP_IN_USE: a gig was linked meanwhile; refresh the gig counts.
    onError: () => queryClient.invalidateQueries({ queryKey: lineupKeys.list }),
  });
}

/** Settings → Parameters, in registry order. */
export function useParameters() {
  return useQuery({ queryKey: parameterKeys.list, queryFn: parametersApi.list });
}

/**
 * Saves one parameter value. The reference data (`settings.*`) is refetched so the gig page and
 * new cost lines use the new value right away.
 */
export function useUpdateParameter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ key, value }: { key: string; value: number }) => parametersApi.update(key, { value }),
    onSuccess: (parameter) => {
      queryClient.setQueryData<Parameter[]>(parameterKeys.list, (prev) =>
        prev?.map((p) => (p.key === parameter.key ? parameter : p)),
      );
      return queryClient.invalidateQueries({ queryKey: referenceKey });
    },
  });
}

// ---------- Roles tab (api-contract "Role configuration") ----------

/** All roles incl. inactive, in configured order, with usage counts. */
export function useMusicianRoleList() {
  return useQuery({ queryKey: musicianRoleKeys.list, queryFn: musicianRolesApi.list });
}

/**
 * Puts changed roles (without usage) into the cached list, keeping each row's usage and, with
 * `reorder`, the new order; then refetches the reference (role names / active roles everywhere).
 */
function applyRoles(queryClient: QueryClient, roles: MusicianRole[], reorder = false) {
  queryClient.setQueryData<MusicianRoleWithUsage[]>(musicianRoleKeys.list, (prev) => {
    if (!prev) return prev;
    const usageOf = (key: RoleKey) =>
      prev.find((r) => r.key === key)?.usage ?? { costLines: 0, lineups: 0, people: 0 };
    if (reorder) return roles.map((r) => ({ ...r, usage: usageOf(r.key) }));
    const changed = new Map(roles.map((r) => [r.key, r]));
    const next = prev.map((r) => {
      const role = changed.get(r.key);
      return role ? { ...role, usage: r.usage } : r;
    });
    const added = roles.filter((r) => !prev.some((p) => p.key === r.key)).map((r) => ({ ...r, usage: usageOf(r.key) }));
    return [...next, ...added];
  });
  return queryClient.invalidateQueries({ queryKey: referenceKey });
}

export function useCreateMusicianRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: MusicianRoleCreate) => musicianRolesApi.create(body),
    onSuccess: (role) => applyRoles(queryClient, [role]),
  });
}

export function useUpdateMusicianRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ key, body }: { key: RoleKey; body: MusicianRoleUpdate }) => musicianRolesApi.update(key, body),
    onSuccess: (role) => applyRoles(queryClient, [role]),
  });
}

/** Saves the whole order (`keys` = every role key once). */
export function useReorderMusicianRoles() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (keys: RoleKey[]) => musicianRolesApi.reorder({ keys }),
    onSuccess: (roles) => applyRoles(queryClient, roles, true),
    // INVALID_VALUE: the list changed meanwhile (another partner); reload it.
    onError: () => queryClient.invalidateQueries({ queryKey: musicianRoleKeys.list }),
  });
}

export function useDeleteMusicianRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (key: RoleKey) => musicianRolesApi.remove(key),
    onSuccess: (_data, key) => {
      queryClient.setQueryData<MusicianRoleWithUsage[]>(musicianRoleKeys.list, (prev) =>
        prev?.filter((r) => r.key !== key),
      );
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: musicianRoleKeys.list }),
        queryClient.invalidateQueries({ queryKey: referenceKey }),
      ]);
    },
    // ROLE_IN_USE: the role got used meanwhile; refresh the usage counts.
    onError: () => queryClient.invalidateQueries({ queryKey: musicianRoleKeys.list }),
  });
}
