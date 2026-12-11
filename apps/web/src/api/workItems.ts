import type {
  WhyStuckSuggestion,
  CreateDelayReasonBody,
  DelayReason,
  Paged,
  TeamAiSummary,
  WorkItemAiSummary,
  WorkItemDetail,
  WorkItemSummary,
} from '@ado-metrics/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, seg } from './client';
import { qk } from './queryKeys';

export interface WorkItemFilters {
  teamId?: string;
  type?: string;
  stateCategory?: string;
  iterationPath?: string;
  delayed?: boolean;
  search?: string;
  sort?: 'changedDate' | 'cycleTime' | 'leadTime' | 'id';
  order?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export function useWorkItems(projectId: string, filters: WorkItemFilters, enabled = true) {
  const params = {
    teamId: filters.teamId,
    type: filters.type,
    stateCategory: filters.stateCategory,
    iterationPath: filters.iterationPath,
    delayed: filters.delayed === undefined ? undefined : String(filters.delayed),
    search: filters.search,
    sort: filters.sort,
    order: filters.order,
    page: filters.page ?? 1,
    pageSize: filters.pageSize ?? 200,
  };
  return useQuery({
    queryKey: qk.workItems(projectId, params),
    queryFn: ({ signal }) =>
      api.get<Paged<WorkItemSummary>>(`/projects/${seg(projectId)}/work-items`, params, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Every story as it was at a past moment (the Overview's month filter). Off when `at` is null. */
export function useWorkItemsAsOf(projectId: string, at: string | null, teamId?: string) {
  return useQuery({
    queryKey: ['workItemsAsOf', projectId, at, teamId ?? null],
    queryFn: ({ signal }) =>
      api.get<WorkItemSummary[]>(
        `/projects/${seg(projectId)}/work-items/as-of`,
        { at: at!, teamId },
        signal,
      ),
    enabled: !!at,
    // The past does not change: keep it for the session.
    staleTime: Infinity,
  });
}

/** The first day with change history, so the month filter knows how far back to go. */
export function useHistoryStart(projectId: string) {
  return useQuery({
    queryKey: ['historyStart', projectId],
    queryFn: ({ signal }) =>
      api.get<{ from: string | null }>(
        `/projects/${seg(projectId)}/work-items/history-start`,
        undefined,
        signal,
      ),
    staleTime: 60 * 60_000,
  });
}

export function useWorkItem(projectId: string, id: number, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.workItem(projectId, id),
    queryFn: ({ signal }) =>
      api.get<WorkItemDetail>(
        `/projects/${seg(projectId)}/work-items/${seg(id)}`,
        undefined,
        signal,
      ),
    enabled: Number.isInteger(id) && id > 0 && (opts?.enabled ?? true),
  });
}

function useRefreshItem(projectId: string, workItemId: number) {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: qk.workItem(projectId, workItemId) }),
      qc.invalidateQueries({ queryKey: qk.delaysAll(projectId) }),
      qc.invalidateQueries({ queryKey: qk.workItemsAll(projectId) }),
      qc.invalidateQueries({ queryKey: qk.projects }),
    ]);
}

/** "Not a signal": a tagged comment stops counting (or counts again). */
export function useIgnoreComment(projectId: string, workItemId: number) {
  const refresh = useRefreshItem(projectId, workItemId);
  return useMutation({
    mutationFn: ({ commentId, ignored }: { commentId: number; ignored: boolean }) => {
      const path = `/projects/${seg(projectId)}/work-items/${seg(workItemId)}/comments/${seg(commentId)}/ignore`;
      return ignored ? api.put<void>(path) : api.delete<void>(path);
    },
    onSuccess: refresh,
  });
}

/** "Not really late": pass a reason to dismiss, or null to undo. */
export function useDismissDelay(projectId: string, workItemId: number) {
  const refresh = useRefreshItem(projectId, workItemId);
  return useMutation({
    mutationFn: (reason: string | null) => {
      const path = `/projects/${seg(projectId)}/work-items/${seg(workItemId)}/dismissal`;
      return reason ? api.put<void>(path, { reason }) : api.delete<void>(path);
    },
    onSuccess: refresh,
  });
}

export function useCreateDelayReason(projectId: string, workItemId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateDelayReasonBody) =>
      api.post<DelayReason>(
        `/projects/${seg(projectId)}/work-items/${seg(workItemId)}/delay-reasons`,
        body,
      ),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.workItem(projectId, workItemId) }),
        qc.invalidateQueries({ queryKey: qk.delaysAll(projectId) }),
        qc.invalidateQueries({ queryKey: qk.workItemsAll(projectId) }),
        qc.invalidateQueries({ queryKey: qk.projects }),
      ]);
    },
  });
}

/** Whether AI summaries are set up on the server (a Groq key is configured). */
export function useSummaryEnabled(projectId: string) {
  return useQuery({
    queryKey: ['summary-enabled', projectId],
    queryFn: ({ signal }) =>
      api.get<{ enabled: boolean }>(
        `/projects/${seg(projectId)}/work-items/summary-enabled`,
        undefined,
        signal,
      ),
    staleTime: Infinity,
  });
}

/** Asks the AI why a delayed item is stuck. Saves nothing. */
export function useWhyStuck(projectId: string, workItemId: number) {
  return useMutation({
    mutationFn: () =>
      api.post<WhyStuckSuggestion>(
        `/projects/${seg(projectId)}/work-items/${seg(workItemId)}/why-stuck`,
        {},
      ),
  });
}

/** Asks for an AI summary of the story, its tasks and its parent. */
export function useAiSummary(projectId: string, workItemId: number) {
  return useMutation({
    mutationFn: () =>
      api.post<WorkItemAiSummary>(
        `/projects/${seg(projectId)}/work-items/${seg(workItemId)}/summary`,
        {},
      ),
  });
}

/** Asks for an AI summary of the team's work, from the facts shown on the Overview page. */
export function useTeamSummary(projectId: string) {
  return useMutation({
    mutationFn: (facts: string) =>
      api.post<TeamAiSummary>(`/projects/${seg(projectId)}/work-items/team-summary`, { facts }),
  });
}

/** People assigned to each open Feature's child items (live from ADO), keyed by feature id. */
export function useFeatureOwners(projectId: string) {
  return useQuery({
    queryKey: ['featureOwners', projectId],
    queryFn: ({ signal }) =>
      api.get<Record<number, { id: string; displayName: string }[]>>(
        `/projects/${seg(projectId)}/work-items/feature-owners`,
        undefined,
        signal,
      ),
    staleTime: 5 * 60_000,
  });
}

/**
 * Adds Features to a team's stories. A Feature owned by someone outside the team is credited
 * to a team member working on one of its child items; with no team member on it, it is left out.
 */
export function mergeFeatures(
  stories: WorkItemSummary[],
  features: WorkItemSummary[],
  owners: Record<number, { id: string; displayName: string }[]> | undefined,
): WorkItemSummary[] {
  const members = new Set(stories.flatMap((s) => (s.assignedTo ? [s.assignedTo.id] : [])));
  const out = [...stories];
  for (const f of features) {
    if (f.assignedTo && members.has(f.assignedTo.id)) {
      out.push(f);
      continue;
    }
    const child = owners?.[f.id]?.find((p) => members.has(p.id));
    if (child) out.push({ ...f, assignedTo: { id: child.id, displayName: child.displayName } });
  }
  return out;
}
