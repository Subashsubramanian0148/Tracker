import { WorkItemProcessor } from '../metrics/work-item-processor.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import {
  SCOPE_CHANGE_KINDS,
  type ChangeKind,
  type Paged,
  type StateCategory,
  type WorkItemDetail,
  type CommentSignal,
  type WorkItemListQuery,
  type WorkItemSummary,
} from '@ado-metrics/shared';
import { AdoClient } from '../ado/ado.client';
import type { AdoChildItem } from '../ado/ado.schemas';
import { htmlToPlain, normalizeRevision, type NormalizedRevision } from '../ado/fields';
import { commentSignals } from '../metrics/engine/comment-signals';
import { ScopeService, type PersonVisibility } from '../common/scope.service';
import type { SessionUser } from '../common/session.types';
import type { Prisma } from '../generated/prisma/client';
import { sprintsSpanned, type SprintWindow } from '../metrics/engine/delays';
import { round } from '../metrics/engine/stats';
import { PrismaService } from '../prisma/prisma.service';
import { isInternalTask, toDelayReason, toSummary, type WorkItemRow } from './mappers';
import { SPRINT_SEPARATOR } from './mappers';
import { BACKLOG_TYPES } from '../metrics/engine/delays';

const SORT_FIELD = {
  changedDate: 'changedDate',
  cycleTime: 'cycleTimeHours',
  leadTime: 'leadTimeHours',
  id: 'id',
} as const;

/** Prisma only accepts `nulls` ordering on nullable columns. */
const NULLABLE_SORT = new Set<string>(['cycleTimeHours', 'leadTimeHours']);

function sortBy(field: string, order: 'asc' | 'desc'): Prisma.WorkItemOrderByWithRelationInput {
  return { [field]: NULLABLE_SORT.has(field) ? { sort: order, nulls: 'last' } : order };
}

const SCOPE_KINDS: ReadonlySet<string> = new Set(SCOPE_CHANGE_KINDS);

const CURRENT_REASON_COUNT = {
  _count: { select: { delayReasons: { where: { supersededAt: null } } } },
} as const;

/**
 * The business analysts. Anyone can create a story (UX engineers often do), so the creator is
 * only the BA when they are on this list. Matched on the start of the display name.
 */
const BA_NAMES = ['dhikshitha', 'swarubini'];
const isBa = (name: string | null | undefined) =>
  !!name && BA_NAMES.some((n) => name.toLowerCase().startsWith(n));

@Injectable()
export class WorkItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ScopeService,
    private readonly ado: AdoClient,
    private readonly processor: WorkItemProcessor,
  ) {}

  /** The work item's page in Azure DevOps. */
  async adoUrl(projectId: string, id: number): Promise<string> {
    const project = await this.prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      select: { name: true },
    });
    return this.ado.workItemUrl(project.name, id);
  }

  private featureOwnersCache = new Map<string, { at: number; data: FeatureOwners }>();
  private liveChildrenCache = new Map<string, { at: number; data: AdoChildItem[] }>();

  /**
   * Adds the children the sync doesn't have: it mirrors only the team's areas, so tasks owned by
   * other teams (e.g. dev or QA tasks under a Feature) are read live from ADO, cached 5 minutes.
   * If ADO can't be reached, the synced children are returned as they are.
   */
  private async withLiveChildren(
    projectId: string,
    id: number,
    synced: WorkItemSummary[],
    sprints: ReadonlyMap<string, SprintWindow>,
    vis: PersonVisibility,
  ): Promise<WorkItemSummary[]> {
    const key = `${projectId}:${id}`;
    const hit = this.liveChildrenCache.get(key);
    let live: AdoChildItem[];
    if (hit && Date.now() - hit.at < 5 * 60_000) live = hit.data;
    else {
      try {
        live = await this.ado.childItems(projectId, id);
      } catch {
        return synced;
      }
      this.liveChildrenCache.set(key, { at: Date.now(), data: live });
    }
    const have = new Set(synced.map((c) => c.id));
    const missing = live.filter((c) => !have.has(c.id));
    if (!missing.length) return synced;

    const states = await this.prisma.workItemTypeState.findMany({
      where: { projectId },
      select: { workItemType: true, state: true, category: true },
    });
    const categoryOf = new Map(states.map((s) => [`${s.workItemType}|${s.state}`, s.category]));
    const extra = missing
      .filter(
        (c) =>
          categoryOf.get(`${c.fields['System.WorkItemType']}|${c.fields['System.State']}`) !==
          'Removed',
      )
      .map((c): WorkItemSummary => {
        const f = c.fields;
        const type = f['System.WorkItemType'] ?? 'Task';
        const state = f['System.State'] ?? '';
        const iterationPath = f['System.IterationPath'] ?? null;
        const internal = isInternalTask(iterationPath);
        const due = internal
          ? undefined
          : iterationPath
            ? sprints.get(iterationPath)?.finishDate
            : undefined;
        const category = (categoryOf.get(`${type}|${state}`) ??
          guessCategory(state)) as StateCategory;
        const who = f['System.AssignedTo'];
        return {
          id: c.id,
          projectId,
          type,
          title: f['System.Title'] ?? `#${c.id}`,
          state,
          stateCategory: category,
          boardColumn: null,
          assignedTo: who
            ? this.scope.personRef(
                { id: who.id, displayName: who.displayName, uniqueName: who.uniqueName ?? '' },
                vis,
              )
            : null,
          iterationPath,
          iterationFromParent: false,
          internalTask: internal,
          areaPath: f['System.AreaPath'] ?? null,
          effort: null,
          tags: [],
          parentId: id,
          createdDate:
            f['System.CreatedDate'] ?? f['System.ChangedDate'] ?? new Date(0).toISOString(),
          changedDate:
            f['System.ChangedDate'] ?? f['System.CreatedDate'] ?? new Date(0).toISOString(),
          activatedDate: f['Microsoft.VSTS.Common.ActivatedDate'] ?? null,
          completedDate:
            category === 'Completed' ? (f['Microsoft.VSTS.Common.ClosedDate'] ?? null) : null,
          dueDate: due?.toISOString() ?? null,
          cycleTimeDays: null,
          leadTimeDays: null,
          isDelayed: false,
          delayFlags: [],
          hasDelayReason: false,
        };
      });
    return [...synced, ...extra].sort((a, b) => a.id - b.id);
  }

  /**
   * For each open Feature in the project: the people assigned to its child items, read live
   * from ADO because children often sit in another team's area that we do not sync.
   * Cached for 10 minutes per project.
   */
  async featureOwners(projectId: string): Promise<FeatureOwners> {
    const hit = this.featureOwnersCache.get(projectId);
    if (hit && Date.now() - hit.at < 10 * 60_000) return hit.data;
    const features = await this.prisma.workItem.findMany({
      where: {
        projectId,
        isDeleted: false,
        type: 'Feature',
        stateCategory: { notIn: ['Completed', 'Removed'] },
      },
      select: { id: true },
    });
    const data: FeatureOwners = {};
    for (const f of features) {
      data[f.id] = await this.ado.childAssignees(projectId, f.id).catch(() => []);
    }
    this.featureOwnersCache.set(projectId, { at: Date.now(), data });
    return data;
  }

  async list(
    projectId: string,
    q: WorkItemListQuery,
    user: SessionUser,
  ): Promise<Paged<WorkItemSummary>> {
    const searchId = q.search && /^\d{1,10}$/.test(q.search) ? Number(q.search) : null;
    const where: Prisma.WorkItemWhereInput = {
      AND: [
        { projectId, isDeleted: false },
        q.stateCategory
          ? { stateCategory: q.stateCategory }
          : { stateCategory: { not: 'Removed' } },
        // Like the Azure DevOps board: backlog items only, not their Tasks or parent Features.
        q.type ? { type: q.type } : { type: { in: [...BACKLOG_TYPES] } },
        q.iterationPath
          ? {
              OR: [
                { iterationPath: q.iterationPath },
                // Children with no sprint of their own count in their parent's sprint.
                {
                  parentIterationPath: q.iterationPath,
                  iterationPath: { not: { contains: SPRINT_SEPARATOR } },
                },
              ],
            }
          : {},
        q.delayed === undefined ? {} : { isDelayed: q.delayed },
        q.search
          ? {
              OR: [
                { title: { contains: q.search, mode: 'insensitive' } },
                ...(searchId ? [{ id: searchId }] : []),
              ],
            }
          : {},
        await this.scope.teamWhere(projectId, q.teamId),
      ],
    };
    const [total, rows] = await Promise.all([
      this.prisma.workItem.count({ where }),
      this.prisma.workItem.findMany({
        where,
        include: CURRENT_REASON_COUNT,
        orderBy: [sortBy(SORT_FIELD[q.sort], q.order), { id: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      page: q.page,
      pageSize: q.pageSize,
      total,
      items: await this.summaries(projectId, rows, user),
    };
  }

  /** The first day we have change history for, so the Overview knows how far back it can go. */
  async historyStart(projectId: string): Promise<{ from: string | null }> {
    const first = await this.prisma.workItemRevision.findFirst({
      where: { projectId, rev: { gt: 1 } },
      orderBy: { changedDate: 'asc' },
      select: { changedDate: true },
    });
    return { from: first?.changedDate.toISOString() ?? null };
  }

  /**
   * Every backlog item and Feature as it was at `at`, rebuilt from the saved Azure DevOps
   * revisions: the last revision on or before `at` gives its title, state, assignee, column and
   * sprint; the state history gives when it started and finished. Items made after `at`, or
   * removed by then, are left out. Delay reasons are today's, so a past delay still shows why.
   */
  async asOf(
    projectId: string,
    at: Date,
    teamId: string | undefined,
    user: SessionUser,
  ): Promise<WorkItemSummary[]> {
    const rows = await this.prisma.workItem.findMany({
      where: {
        AND: [
          { projectId, isDeleted: false, createdDate: { lte: at } },
          { type: { in: [...BACKLOG_TYPES, 'Feature'] } },
          await this.scope.teamWhere(projectId, teamId),
        ],
      },
      include: CURRENT_REASON_COUNT,
    });
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [revisions, segments] = await Promise.all([
      this.prisma.workItemRevision.findMany({
        where: { projectId, workItemId: { in: ids }, changedDate: { lte: at } },
        orderBy: [{ workItemId: 'asc' }, { rev: 'desc' }],
        distinct: ['workItemId'],
      }),
      this.prisma.stateSegment.findMany({
        where: { projectId, workItemId: { in: ids }, enteredAt: { lte: at } },
        orderBy: { enteredAt: 'asc' },
      }),
    ]);
    const lastRev = new Map(revisions.map((r) => [r.workItemId, r]));
    const segsBy = new Map<number, typeof segments>();
    const categoryOf = new Map<string, string>();
    for (const sg of segments) {
      segsBy.set(sg.workItemId, [...(segsBy.get(sg.workItemId) ?? []), sg]);
      categoryOf.set(sg.state, sg.category);
    }
    for (const r of rows) if (!categoryOf.has(r.state)) categoryOf.set(r.state, r.stateCategory);

    type Fields = {
      title?: string;
      state?: string;
      type?: string;
      boardColumn?: string | null;
      iterationPath?: string | null;
      areaPath?: string | null;
      effort?: number | null;
      tags?: string[];
      parentId?: number | null;
      isDeleted?: boolean;
      assignedTo?: { id?: string; displayName?: string } | null;
    };
    const past = rows.flatMap((r) => {
      const rev = lastRev.get(r.id);
      const f = (rev?.fields ?? {}) as Fields;
      if (f.isDeleted) return [];
      const segs = segsBy.get(r.id) ?? [];
      const seg = segs.at(-1);
      const state = f.state ?? seg?.state ?? r.state;
      const category = categoryOf.get(state) ?? seg?.category ?? r.stateCategory;
      if (category === 'Removed') return [];
      const activated = segs.find((x) => x.category === 'InProgress')?.enteredAt ?? null;
      const completed = category === 'Completed' ? (seg?.enteredAt ?? r.completedDate) : null;
      const hours = (a: Date | null, b: Date | null) =>
        a && b ? (b.getTime() - a.getTime()) / 3_600_000 : null;
      // The same finish as today keeps today's working-day figure; otherwise count the hours.
      const sameFinish = completed && r.completedDate?.getTime() === completed.getTime();
      return [
        {
          ...r,
          type: f.type ?? r.type,
          title: f.title ?? r.title,
          state,
          stateCategory: category,
          boardColumn: f.boardColumn ?? null,
          iterationPath: f.iterationPath ?? r.iterationPath,
          areaPath: f.areaPath ?? r.areaPath,
          effort: f.effort ?? null,
          tags: f.tags ?? r.tags,
          parentId: f.parentId ?? r.parentId,
          assignedToId: f.assignedTo === undefined ? r.assignedToId : (f.assignedTo?.id ?? null),
          changedDate: rev?.changedDate ?? seg?.enteredAt ?? r.createdDate,
          activatedDate: activated,
          completedDate: completed,
          cycleTimeHours: sameFinish ? r.cycleTimeHours : hours(activated, completed),
          leadTimeHours: sameFinish ? r.leadTimeHours : hours(r.createdDate, completed),
          isDelayed: false,
          delayFlags: [],
        },
      ];
    });
    return this.summaries(projectId, past, user);
  }

  /**
   * A work item read straight from Azure DevOps, for items the sync doesn't keep. Read-only:
   * state history, comments, links and children are all live; nothing is stored. Throws the same
   * 404 as a missing item when ADO doesn't have it or it belongs to another project.
   */
  private async liveDetail(
    projectId: string,
    id: number,
    user: SessionUser,
  ): Promise<WorkItemDetail> {
    const notFound = () => new NotFoundException('Work item not found');
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { name: true },
    });
    if (!project) throw notFound();
    const raw = await this.ado.listWorkItemRevisions(projectId, id).catch(() => null);
    const latestRaw = raw?.[raw.length - 1];
    // Same 404 for "missing" and "in another project" prevents cross-project id probing.
    if (!raw?.length || latestRaw?.fields['System.TeamProject'] !== project.name) throw notFound();
    const revs = raw
      .map(normalizeRevision)
      .filter((r): r is NormalizedRevision => r !== null)
      .sort((a, b) => a.rev - b.rev);
    const latest = revs[revs.length - 1];
    if (!latest || latest.snapshot.isDeleted) throw notFound();
    const snap = latest.snapshot;

    const [vis, states, iterations, relations, comments] = await Promise.all([
      this.scope.personVisibility(user, projectId),
      this.prisma.workItemTypeState.findMany({
        where: { projectId, workItemType: snap.type },
        select: { state: true, category: true },
      }),
      this.prisma.iteration.findMany({
        where: { projectId, startDate: { not: null }, finishDate: { not: null } },
      }),
      this.ado.listRelations(projectId, id).catch(() => ({ parentId: null, attachments: [] })),
      this.ado.listComments(projectId, id).catch(() => []),
    ]);
    const sprints = new Map<string, SprintWindow>(
      iterations.map((it) => [
        it.path,
        { path: it.path, startDate: it.startDate!, finishDate: it.finishDate! },
      ]),
    );
    const categoryOf = (state: string) =>
      (states.find((x) => x.state === state)?.category as StateCategory | undefined) ??
      guessCategory(state);
    const ref = (p: { id: string; displayName: string; uniqueName: string } | null) =>
      this.scope.personRef(p, vis);

    // State history: a new segment each time the state changes.
    const stateTimeline: WorkItemDetail['stateTimeline'] = [];
    for (const r of revs) {
      const last = stateTimeline[stateTimeline.length - 1];
      if (last?.state === r.snapshot.state) continue;
      const at = r.changedDate.toISOString();
      if (last) {
        last.exitedAt = at;
        last.durationHours = round((Date.parse(at) - Date.parse(last.enteredAt)) / 3_600_000)!;
      }
      stateTimeline.push({
        state: r.snapshot.state,
        category: categoryOf(r.snapshot.state),
        enteredAt: at,
        exitedAt: null,
        durationHours: 0,
      });
    }
    const open = stateTimeline[stateTimeline.length - 1];
    if (open) open.durationHours = round((Date.now() - Date.parse(open.enteredAt)) / 3_600_000)!;
    const timeInState = new Map<
      string,
      { state: string; category: StateCategory; hours: number }
    >();
    for (const seg of stateTimeline) {
      const t = timeInState.get(seg.state) ?? {
        state: seg.state,
        category: seg.category,
        hours: 0,
      };
      t.hours = round(t.hours + seg.durationHours)!;
      timeInState.set(seg.state, t);
    }
    const category = categoryOf(snap.state);
    const activated = stateTimeline.find((x) => x.category === 'InProgress')?.enteredAt ?? null;
    const completed =
      category === 'Completed' ? (open?.enteredAt ?? latest.changedDate.toISOString()) : null;

    // Who changed the assignee or the Blocked flag, for the activity list.
    const changes: WorkItemDetail['changes'] = [];
    for (let i = 1; i < revs.length; i++) {
      const [a, b] = [revs[i - 1]!, revs[i]!];
      const base = {
        rev: b.rev,
        changedAt: b.changedDate.toISOString(),
        changedBy: ref(b.changedBy),
        afterWorkStarted: !!activated && b.changedDate.toISOString() >= activated,
        isScopeChange: false,
      };
      if ((a.snapshot.assignedTo?.id ?? null) !== (b.snapshot.assignedTo?.id ?? null))
        changes.push({
          ...base,
          kind: 'ASSIGNEE',
          field: 'Assigned To',
          oldValue: a.snapshot.assignedTo?.displayName ?? null,
          newValue: b.snapshot.assignedTo?.displayName ?? null,
        });
      if (a.snapshot.blocked !== b.snapshot.blocked)
        changes.push({
          ...base,
          kind: 'BLOCKED',
          field: 'Blocked',
          oldValue: a.snapshot.blocked ? 'Yes' : 'No',
          newValue: b.snapshot.blocked ? 'Yes' : 'No',
        });
    }

    // The parent: from our copy when synced, else its title from ADO.
    let story: WorkItemDetail['story'] = null;
    if (relations.parentId) {
      const synced = await this.prisma.workItem.findFirst({
        where: { id: relations.parentId, projectId },
        select: { id: true, title: true, type: true },
      });
      const text = synced ? null : await this.ado.getWorkItemText(projectId, relations.parentId);
      const p =
        synced ??
        (text?.title ? { id: relations.parentId, title: text.title, type: text.type ?? '' } : null);
      if (p) story = { ...p, createdBy: null };
    }

    const iterationPath = snap.iterationPath;
    const internal = isInternalTask(iterationPath);
    const due = internal || !iterationPath ? undefined : sprints.get(iterationPath)?.finishDate;
    return {
      id,
      projectId,
      type: snap.type,
      title: snap.title,
      state: snap.state,
      stateCategory: category,
      boardColumn: snap.boardColumn ?? null,
      assignedTo: ref(snap.assignedTo),
      iterationPath,
      iterationFromParent: false,
      internalTask: internal,
      areaPath: snap.areaPath,
      effort: snap.effort,
      tags: snap.tags,
      parentId: relations.parentId,
      createdDate: snap.createdDate,
      changedDate: latest.changedDate.toISOString(),
      activatedDate: activated,
      completedDate: completed,
      dueDate: due?.toISOString() ?? null,
      cycleTimeDays: null,
      leadTimeDays: null,
      isDelayed: false,
      delayFlags: [],
      hasDelayReason: false,
      description: latest.descriptionText,
      acceptanceCriteria: latest.acceptanceCriteriaText,
      url: this.ado.workItemUrl(project.name, id),
      stateTimeline,
      timeInState: [...timeInState.values()],
      changes,
      estimate: {
        effort: snap.effort,
        initialEffort: revs.find((r) => r.snapshot.effort != null)?.snapshot.effort ?? null,
        originalEstimateHours: snap.originalEstimate,
        completedWorkHours: snap.completedWork,
        remainingWorkHours: snap.remainingWork,
        estimateVsActualRatio: null,
      },
      blockedHours: 0,
      reopenCount: 0,
      sprintsSpanned: iterationPath ? [iterationPath] : [],
      delayReasons: [],
      children: await this.withLiveChildren(projectId, id, [], sprints, vis),
      comments: comments.flatMap((c) => {
        const text = htmlToPlain(c.text);
        if (!text) return [];
        return [
          {
            id: c.id,
            author: c.createdBy
              ? ref({
                  id: c.createdBy.id,
                  displayName: c.createdBy.displayName,
                  uniqueName: c.createdBy.uniqueName.toLowerCase(),
                })
              : null,
            createdAt: new Date(c.createdDate).toISOString(),
            text,
            signals: commentSignals(text),
            ignored: false,
          },
        ];
      }),
      commentDelayDays: 0,
      dismissal: null,
      attachments: relations.attachments,
      createdBy: ref(revs[0]?.changedBy ?? null),
      story,
      ba: null,
      reachedUxAt: null,
    };
  }

  async summaries(
    projectId: string,
    rows: (WorkItemRow & { assignedToId: string | null; _count: { delayReasons: number } })[],
    user: SessionUser,
    visibility?: PersonVisibility,
  ): Promise<WorkItemSummary[]> {
    const [people, sprints, vis] = await Promise.all([
      this.scope.peopleById(rows.map((r) => r.assignedToId)),
      this.scope.sprints(projectId),
      visibility ? Promise.resolve(visibility) : this.scope.personVisibility(user, projectId),
    ]);
    return rows.map((r) =>
      toSummary(
        r,
        this.scope.personRef(r.assignedToId ? people.get(r.assignedToId) : null, vis),
        sprints,
        r._count.delayReasons > 0,
      ),
    );
  }

  async detail(projectId: string, id: number, user: SessionUser): Promise<WorkItemDetail> {
    const item = await this.prisma.workItem.findFirst({
      where: { id, projectId, isDeleted: false },
      include: {
        ...CURRENT_REASON_COUNT,
        project: { select: { name: true } },
        segments: { orderBy: { enteredAt: 'asc' } },
        intervals: { orderBy: { enteredAt: 'asc' } },
        changes: { orderBy: [{ changedAt: 'asc' }, { id: 'asc' }] },
        delayReasons: { include: { category: true }, orderBy: { createdAt: 'desc' } },
        comments: { orderBy: { createdAt: 'asc' } },
        signalOverrides: { select: { commentId: true } },
        dismissal: true,
        attachments: { orderBy: { name: 'asc' } },
      },
    });
    // Not synced: the sync keeps only the team's own areas, so items in another team's area
    // (e.g. a BA task under a UX story) are read live from Azure DevOps instead.
    if (!item) return this.liveDetail(projectId, id, user);

    const children = await this.prisma.workItem.findMany({
      where: { projectId, parentId: id, isDeleted: false },
      include: CURRENT_REASON_COUNT,
      orderBy: { id: 'asc' },
      take: 200,
    });

    const vis = await this.scope.personVisibility(user, projectId);
    // Creator and first assignment come from the revision history.
    const revs = await this.prisma.workItemRevision.findMany({
      where: { workItemId: id, projectId },
      orderBy: { rev: 'asc' },
      select: { rev: true, changedDate: true, changedById: true, fields: true },
    });
    // Reached the UX team: the first revision already in the item's (team) area path.
    const reachedUx = revs.find(
      (r) => (r.fields as { areaPath?: string | null } | null)?.areaPath === item.areaPath,
    );
    const parent = item.parentId
      ? await this.prisma.workItem.findFirst({
          where: { id: item.parentId, projectId, isDeleted: false },
          select: { id: true, title: true, type: true },
        })
      : null;
    const parentFirst = parent
      ? await this.prisma.workItemRevision.findFirst({
          where: { workItemId: parent.id, projectId },
          orderBy: { rev: 'asc' },
          select: { changedById: true },
        })
      : null;
    // Creators of the item and of up to four items above it, nearest first.
    const creatorIds: (string | null)[] = [revs[0]?.changedById ?? null];
    for (let pid = item.parentId, depth = 0; pid && depth < 4; depth++) {
      const up = await this.prisma.workItem.findFirst({
        where: { id: pid, projectId, isDeleted: false },
        select: { parentId: true },
      });
      if (!up) break;
      const first = await this.prisma.workItemRevision.findFirst({
        where: { workItemId: pid, projectId },
        orderBy: { rev: 'asc' },
        select: { changedById: true },
      });
      creatorIds.push(first?.changedById ?? null);
      pid = up.parentId;
    }
    const people = await this.scope.peopleById([
      item.assignedToId,
      ...item.changes.map((c) => c.changedById),
      ...creatorIds,
    ]);
    const personOf = (pid: string | null | undefined) =>
      this.scope.personRef(pid ? people.get(pid) : null, vis);
    const [summary] = await this.summaries(projectId, [item], user, vis);
    const iterations = await this.prisma.iteration.findMany({
      where: { projectId, startDate: { not: null }, finishDate: { not: null } },
    });
    const sprints = new Map<string, SprintWindow>(
      iterations.map((it) => [
        it.path,
        { path: it.path, startDate: it.startDate!, finishDate: it.finishDate! },
      ]),
    );

    const timeInState = new Map<
      string,
      { state: string; category: StateCategory; hours: number }
    >();
    for (const s of item.segments) {
      const t = timeInState.get(s.state) ?? {
        state: s.state,
        category: s.category as StateCategory,
        hours: 0,
      };
      t.hours += s.durationHours;
      timeInState.set(s.state, t);
    }

    const estimateHours = item.originalEstimate ?? item.initialRemaining;
    const ratio =
      estimateHours && estimateHours > 0 && item.completedWork !== null
        ? item.completedWork / estimateHours
        : null;

    return {
      ...summary!,
      description: item.description,
      acceptanceCriteria: item.acceptanceCriteria,
      url: this.ado.workItemUrl(item.project.name, item.id),
      stateTimeline: item.segments.map((s) => ({
        state: s.state,
        category: s.category as StateCategory,
        enteredAt: s.enteredAt.toISOString(),
        exitedAt: s.exitedAt?.toISOString() ?? null,
        durationHours: round(s.durationHours)!,
      })),
      timeInState: [...timeInState.values()].map((t) => ({ ...t, hours: round(t.hours)! })),
      changes: item.changes.map((c) => ({
        rev: c.rev,
        changedAt: c.changedAt.toISOString(),
        changedBy: this.scope.personRef(c.changedById ? people.get(c.changedById) : null, vis),
        kind: c.kind as ChangeKind,
        field: c.field,
        oldValue: c.oldValue,
        newValue: c.newValue,
        afterWorkStarted: c.afterWorkStarted,
        isScopeChange: c.afterWorkStarted && SCOPE_KINDS.has(c.kind),
      })),
      estimate: {
        effort: item.effort,
        initialEffort: item.initialEffort,
        originalEstimateHours: item.originalEstimate,
        completedWorkHours: item.completedWork,
        remainingWorkHours: item.remainingWork,
        estimateVsActualRatio: round(ratio),
      },
      blockedHours: round(item.blockedHours)!,
      reopenCount: item.reopenCount,
      sprintsSpanned: sprintsSpanned(item, sprints),
      delayReasons: item.delayReasons.map(toDelayReason),
      children: await this.withLiveChildren(
        projectId,
        id,
        await this.summaries(projectId, children, user, vis),
        sprints,
        vis,
      ),
      comments: item.comments.map((c) => ({
        id: c.commentId,
        author: this.scope.personRef(
          c.authorId
            ? { id: c.authorId, displayName: c.authorName, uniqueName: c.authorUniqueName }
            : null,
          vis,
        ),
        createdAt: c.createdAt.toISOString(),
        text: c.text,
        signals: c.signals as CommentSignal[],
        ignored: item.signalOverrides.some((o) => o.commentId === c.commentId),
      })),
      commentDelayDays: round(item.commentDelayHours / 24)!,
      dismissal: item.dismissal
        ? {
            reason: item.dismissal.reason,
            by: item.dismissal.dismissedByName,
            at: item.dismissal.createdAt.toISOString(),
          }
        : null,
      attachments: item.attachments.map((a) => ({
        name: a.name,
        url: a.url,
        sizeBytes: a.sizeBytes,
      })),
      createdBy: personOf(revs[0]?.changedById),
      story: parent ? { ...parent, createdBy: personOf(parentFirst?.changedById) } : null,
      // The nearest creator up the chain who is a known BA; none if no BA wrote any of it.
      ba: personOf(creatorIds.find((pid) => pid && isBa(people.get(pid)?.displayName))),
      reachedUxAt: (reachedUx ?? revs[0])?.changedDate.toISOString() ?? null,
    };
  }

  /** Marks (or un-marks) a tagged comment as not a real signal, then re-scores the project. */
  async setCommentIgnored(
    projectId: string,
    id: number,
    commentId: number,
    ignored: boolean,
    user: SessionUser,
  ) {
    await this.assertExists(projectId, id);
    if (ignored) {
      await this.prisma.commentSignalOverride.upsert({
        where: { workItemId_commentId: { workItemId: id, commentId } },
        create: {
          workItemId: id,
          commentId,
          projectId,
          ignoredById: user.id,
          ignoredByName: user.displayName,
        },
        update: {},
      });
    } else {
      await this.prisma.commentSignalOverride.deleteMany({ where: { workItemId: id, commentId } });
    }
    await this.processor.recomputeDelays(projectId);
  }

  /** Records (or clears) the team's call that the item wasn't really late. */
  async setDismissal(projectId: string, id: number, reason: string | null, user: SessionUser) {
    await this.assertExists(projectId, id);
    if (reason) {
      const data = { reason, dismissedById: user.id, dismissedByName: user.displayName };
      await this.prisma.delayDismissal.upsert({
        where: { workItemId: id },
        create: { workItemId: id, projectId, ...data },
        update: data,
      });
    } else {
      await this.prisma.delayDismissal.deleteMany({ where: { workItemId: id } });
    }
    await this.processor.recomputeDelays(projectId);
  }

  private async assertExists(projectId: string, id: number) {
    const found = await this.prisma.workItem.count({ where: { id, projectId, isDeleted: false } });
    if (!found) throw new NotFoundException('Work item not found');
  }
}

export type FeatureOwners = Record<number, { id: string; displayName: string }[]>;

/** A state's category when ADO's state list doesn't have it (e.g. another team's custom state). */
function guessCategory(state: string): StateCategory {
  const s = state.toLowerCase();
  if (s === 'removed') return 'Removed';
  if (['done', 'closed', 'completed'].includes(s)) return 'Completed';
  if (s === 'resolved') return 'Resolved';
  if (['new', 'to do', 'proposed', 'approved'].includes(s)) return 'Proposed';
  return 'InProgress';
}
