import type { WorkItemDetail, WorkItemSummary } from '@ado-metrics/shared';
import { useQueries } from '@tanstack/react-query';
import { api, seg } from '../../api/client';
import { qk } from '../../api/queryKeys';

/** No update for this many working days counts as stalled (and, for the report, as a slip). */
export const STALL_DAYS = 4;

const DAY = 86_400_000;

/** Mon–Fri days from `from` to `to`, not counting the start day. */
export function workingDaysBetween(from: number, to: number): number {
  if (to <= from) return 0;
  const start = new Date(from);
  start.setHours(0, 0, 0, 0);
  const end = new Date(to);
  end.setHours(0, 0, 0, 0);
  let days = 0;
  for (let t = start.getTime() + DAY; t <= end.getTime(); t += DAY) {
    const d = new Date(t).getDay();
    if (d !== 0 && d !== 6) days++;
  }
  return days;
}

/** Working days since the item's last update. The one age measure used everywhere. */
export const daysWaiting = (item: WorkItemSummary, now: number) =>
  workingDaysBetween(new Date(item.changedDate).getTime(), now);

/** In the In Progress category; backlog states never count. */
export const isInProgress = (i: WorkItemSummary) => i.stateCategory === 'InProgress';

/** AI design work isn't tagged in Azure DevOps; the team names it "AI…" (AI_Figma, AI-First Design). */
export const isAiDesign = (i: WorkItemSummary) => /^AI(?![a-z])/.test(i.title.trim());

export type CauseGroup = 'Upstream' | 'Capacity' | 'Still working' | 'Other' | 'Cause not recorded';
export const GROUP_ORDER: CauseGroup[] = [
  'Upstream',
  'Capacity',
  'Still working',
  'Other',
  'Cause not recorded',
];

/** Maps a team-picked reason to its report group. */
export function groupOf(reason: string): CauseGroup {
  const r = reason.toLowerCase();
  if (
    /\bba\b|business analyst|requirement|dev|review|feedback|client|approval|depend|upstream|waiting/.test(
      r,
    )
  )
    return 'Upstream';
  if (/leave|pulled|priority|other work|capacity|sick|holiday/.test(r)) return 'Capacity';
  if (/still working|in progress|working on/.test(r)) return 'Still working';
  return 'Other';
}

export interface Cause {
  group: CauseGroup;
  /** The picked reason, e.g. "Waiting on BA"; null when none recorded. */
  reason: string | null;
  note: string | null;
  /** Unconfirmed guess from the data; never counted. */
  likely: string | null;
}

/** The team's latest reason, else "Cause not recorded" with a grey guess. */
export function causeOf(detail: WorkItemDetail | undefined): Cause {
  const r = detail?.delayReasons
    .filter((x) => !x.supersededAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (r)
    return {
      group: groupOf(r.category.name),
      reason: r.category.name,
      note: r.comment || null,
      likely: null,
    };
  return { group: 'Cause not recorded', reason: null, note: null, likely: likelyOf(detail) };
}

function likelyOf(detail: WorkItemDetail | undefined): string | null {
  if (!detail) return null;
  const lastBlocked = detail.changes.filter((c) => c.field.toLowerCase() === 'blocked').at(-1);
  if (lastBlocked?.newValue === 'Yes') return 'blocked in Azure DevOps';
  if (/review/i.test(detail.state) || /review/i.test(detail.boardColumn ?? ''))
    return 'waiting on review';
  if (/test|qa/i.test(detail.state) || /test|qa/i.test(detail.boardColumn ?? ''))
    return 'waiting on testing';
  const last = detail.comments.filter((c) => !c.ignored && c.author).at(-1);
  if (last && /\bBA\b|requirement|clarif/i.test(last.text)) return 'waiting on BA';
  if (last && /\bdev\b|developer|backend|api/i.test(last.text)) return 'waiting on dev';
  const lastAssign = detail.changes.filter((c) => c.kind === 'ASSIGNEE').at(-1);
  if (lastAssign && lastAssign.changedAt >= detail.changedDate) return 'pulled to other work';
  return null;
}

/** Details for a list of items, fetched in parallel and shared with the work-item page cache. */
export function useDetails(projectId: string, ids: number[]) {
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: qk.workItem(projectId, id),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        api.get<WorkItemDetail>(
          `/projects/${seg(projectId)}/work-items/${seg(id)}`,
          undefined,
          signal,
        ),
      staleTime: 5 * 60_000,
    })),
    combine: (results) => ({
      byId: new Map(results.flatMap((r, i) => (r.data ? [[ids[i]!, r.data] as const] : []))),
      pending: results.some((r) => r.isPending),
      error: results.find((r) => r.error)?.error ?? null,
    }),
  });
}
