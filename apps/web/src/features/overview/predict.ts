import type { WorkItemSummary } from '@ado-metrics/shared';
import { STALL_DAYS, workingDaysBetween } from './stalls';

const DAY = 86_400_000;

export type Risk = {
  item: WorkItemSummary;
  /** 0–100: how likely the task is to become delayed soon. */
  score: number;
  level: 'high' | 'medium';
  /** Plain-English reasons, strongest first. */
  reasons: string[];
};

/** Middle value of a list (0 when empty). */
function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] ?? 0) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
}

/**
 * Early delay prediction. Looks at open tasks that are not yet delayed and scores how
 * likely each is to slip, from four signals the board already has:
 *  - quiet time: working days since the last update, against the 4-day delay line
 *  - age: days in progress, against how long similar finished tasks usually took
 *  - due date: sprint end close by while the task is still early
 *  - load: the person has more open work than the team average
 * A simple, explainable rule set: every point of score comes with a reason.
 */
export function predictDelays(
  open: { item: WorkItemSummary; days: number }[],
  allItems: WorkItemSummary[],
  now: number,
): Risk[] {
  // Typical time to finish, per task type, from finished work (fall back to all types).
  const finished = allItems.filter((i) => i.cycleTimeDays != null && i.cycleTimeDays > 0);
  const typical = new Map<string, number>();
  for (const type of new Set(finished.map((i) => i.type))) {
    const days = finished.filter((i) => i.type === type).map((i) => i.cycleTimeDays as number);
    if (days.length >= 3) typical.set(type, median(days));
  }
  const typicalAll = median(finished.map((i) => i.cycleTimeDays as number));

  const perPerson = new Map<string, number>();
  for (const o of open) {
    const k = o.item.assignedTo?.id ?? 'none';
    perPerson.set(k, (perPerson.get(k) ?? 0) + 1);
  }
  const avgLoad = perPerson.size ? open.length / perPerson.size : 0;

  const risks: Risk[] = [];
  for (const { item, days } of open) {
    if (days >= STALL_DAYS || item.internalTask) continue;
    let score = 0;
    const reasons: { w: number; text: string }[] = [];

    // 1. Quiet time: 2 days → some risk, 3 days → about to cross the line.
    if (days >= 2) {
      const w = days >= STALL_DAYS - 1 ? 35 : 20;
      score += w;
      reasons.push({ w, text: `No update for ${days} days` });
    }

    // 2. Age against similar finished tasks.
    const started = item.activatedDate ?? item.createdDate;
    const age = started ? (now - new Date(started).getTime()) / DAY : 0;
    const usual = typical.get(item.type) ?? typicalAll;
    if (usual > 0 && age > usual) {
      const w = age > usual * 1.5 ? 30 : 18;
      score += w;
      reasons.push({
        w,
        text: `Open ${Math.round(age)} days; similar tasks took about ${Math.round(usual)}`,
      });
    }

    // 3. Sprint end close by.
    if (item.dueDate) {
      const left = workingDaysBetween(now, new Date(item.dueDate).getTime());
      const due = new Date(item.dueDate).getTime();
      if (due >= now && left <= 3) {
        const w = left <= 1 ? 25 : 15;
        score += w;
        reasons.push({
          w,
          text:
            left === 0
              ? 'Sprint ends today'
              : `Sprint ends in ${left} working day${left === 1 ? '' : 's'}`,
        });
      }
    }

    // 4. Person is stretched.
    const load = perPerson.get(item.assignedTo?.id ?? 'none') ?? 0;
    if (item.assignedTo && avgLoad > 0 && load >= Math.max(3, avgLoad * 1.5)) {
      score += 12;
      reasons.push({ w: 12, text: `${load} open tasks (team average ${avgLoad.toFixed(1)})` });
    }

    if (!item.assignedTo) {
      score += 15;
      reasons.push({ w: 15, text: 'Nobody assigned' });
    }

    score = Math.min(95, score);
    if (score < 30) continue;
    risks.push({
      item,
      score,
      level: score >= 55 ? 'high' : 'medium',
      reasons: reasons.sort((a, b) => b.w - a.w).map((r) => r.text),
    });
  }
  return risks.sort((a, b) => b.score - a.score);
}
