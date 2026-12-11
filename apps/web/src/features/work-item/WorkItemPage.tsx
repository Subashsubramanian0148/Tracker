import type { WorkItemDetail } from '@ado-metrics/shared';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { isApiError } from '../../api/client';
import { useWorkItem } from '../../api/workItems';
import { NotFoundPage } from '../../app/ErrorPages';
import { useProject } from '../../app/projectContext';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { canAddDelayReason, useMe } from '../../lib/auth';
import { typeShortCode } from '../../lib/format';
import { StoryBody } from '../overview/StorySheet';
import { DelayReasonForm } from './DelayReasonForm';
import { DelayReasonHistory } from './DelayReasonHistory';

export function WorkItemPage() {
  const { project } = useProject();
  const params = useParams();
  const id = Number(params.id);
  const valid = Number.isInteger(id) && id > 0 && id <= 2_147_483_647;
  const query = useWorkItem(project.id, valid ? id : 0);
  const location = useLocation();

  // Deep link from the Delays page: jump to the delay-reason form once content exists.
  useEffect(() => {
    if (location.hash === '#delay-reason' && query.data) {
      const el = document.getElementById('delay-reason');
      el?.scrollIntoView({ block: 'start' });
      el?.focus({ preventScroll: true });
    }
  }, [location.hash, query.data]);

  if (!valid) return <NotFoundPage title="Work item not found" />;
  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    if (isApiError(query.error) && query.error.status === 404) {
      return (
        <NotFoundPage
          title="Work item not found"
          description="It may have been deleted, moved to another project, or not synced yet."
        />
      );
    }
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }
  return <Detail item={query.data} projectId={project.id} />;
}

function Detail({ item, projectId }: { item: WorkItemDetail; projectId: string }) {
  const me = useMe();
  const location = useLocation();
  // The delay-reason form stays closed until asked for (or deep-linked).
  const [formOpen, setFormOpen] = useState(location.hash === '#delay-reason');
  const canAdd = canAddDelayReason(me.user, item.assignedTo);
  const base = `/projects/${encodeURIComponent(projectId)}`;
  // Delay reasons matter once something is late or already explained.
  const showDelay = item.isDelayed || item.delayReasons.length > 0;

  return (
    <article aria-label="Story" className="flex flex-col gap-5">
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
        <Link
          to={`${base}/board`}
          className="inline-flex items-center gap-2 text-muted-foreground hover:text-ink"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Board
        </Link>
        <span aria-hidden className="text-muted-foreground">
          /
        </span>
        <span className="truncate font-medium text-ink">
          {typeShortCode(item.type)} · {item.id}
        </span>
      </nav>

      {/* Same content as the Overview's story slide-out. */}
      <div className="overflow-hidden rounded-xl border border-line bg-card">
        <StoryBody
          projectId={projectId}
          id={item.id}
          problem={item.isDelayed ? 'Delayed' : null}
          uxEngineer={null}
          page
        />
      </div>

      {showDelay ? (
        <section
          id="delay-reason"
          tabIndex={-1}
          aria-labelledby="delay-reason-title"
          className="scroll-mt-4 rounded-xl border border-line bg-card px-6 py-5 outline-none"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="delay-reason-title" className="text-sm font-semibold">
              Why it was late
            </h2>
            {canAdd && !formOpen ? (
              <button
                type="button"
                onClick={() => setFormOpen(true)}
                className="text-sm font-medium text-blue-600 hover:underline"
              >
                Add a reason
              </button>
            ) : null}
          </div>
          <DelayReasonHistory reasons={item.delayReasons} />
          {canAdd && formOpen ? (
            <div className="mt-4 rounded-2xl bg-sidebar p-5">
              <DelayReasonForm projectId={projectId} workItemId={item.id} />
            </div>
          ) : null}
        </section>
      ) : null}
    </article>
  );
}

function DetailSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-5">
      <span className="sr-only">Loading work item…</span>
      <Skeleton className="h-48" />
      <Skeleton className="h-28" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    </div>
  );
}
