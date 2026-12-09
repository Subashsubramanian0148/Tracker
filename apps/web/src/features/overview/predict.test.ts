import { describe, expect, it } from 'vitest';
import type { WorkItemSummary } from '@ado-metrics/shared';
import { predictDelays } from './predict';

const NOW = new Date('2026-12-09T10:00:00Z').getTime();
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

const item = (over: Partial<WorkItemSummary>): WorkItemSummary =>
  ({
    id: 1,
    type: 'Task',
    title: 'T',
    state: 'Active',
    stateCategory: 'InProgress',
    assignedTo: { id: 'a', displayName: 'Asha K' },
    internalTask: false,
    createdDate: daysAgo(2),
    changedDate: daysAgo(0),
    activatedDate: daysAgo(2),
    completedDate: null,
    dueDate: null,
    cycleTimeDays: null,
    ...over,
  }) as WorkItemSummary;

const finished = [3, 4, 5].map((d, i) =>
  item({ id: 100 + i, stateCategory: 'Completed', cycleTimeDays: d }),
);

describe('predictDelays', () => {
  it('flags a quiet, old task and explains why', () => {
    const old = item({ id: 2, activatedDate: daysAgo(12) });
    const [r] = predictDelays([{ item: old, days: 3 }], [...finished, old], NOW);
    expect(r?.level).toBe('high');
    expect(r?.reasons[0]).toMatch(/No update for 3 days/);
    expect(r?.reasons.join(' ')).toMatch(/similar tasks took about 4/);
  });

  it('ignores fresh tasks and ones already delayed', () => {
    const fresh = item({ id: 3 });
    const late = item({ id: 4, activatedDate: daysAgo(20) });
    const out = predictDelays(
      [
        { item: fresh, days: 0 },
        { item: late, days: 5 },
      ],
      [...finished, fresh, late],
      NOW,
    );
    expect(out).toEqual([]);
  });
});
