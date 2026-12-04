import { Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useMe } from '../lib/auth';

/** Overview search: a number opens that work item; text opens the board filtered by it. */
export function HeaderSearch() {
  const me = useMe();
  const navigate = useNavigate();
  const { projectId } = useParams();
  const [search, setSearch] = useState('');

  function onSearch(e: FormEvent) {
    e.preventDefault();
    const q = search.trim();
    const pid = projectId ?? me.projects[0]?.id;
    if (!q || !pid) return;
    const asId = /^#?(\d{1,10})$/.exec(q);
    // Search text travels in router state, not the URL.
    if (asId) navigate(`/projects/${encodeURIComponent(pid)}/work-items/${asId[1]}`);
    else navigate(`/projects/${encodeURIComponent(pid)}/board`, { state: { search: q } });
    setSearch('');
  }

  return (
    <form role="search" onSubmit={onSearch}>
      <label className="flex h-9 w-56 cursor-text items-center gap-2 rounded-lg border border-line bg-card px-3 text-muted-foreground focus-within:border-line-strong focus-within:ring-1 focus-within:ring-line-strong">
        <Search aria-hidden className="size-4 shrink-0" strokeWidth={1.75} />
        <span className="sr-only">Search work items by id or title</span>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          maxLength={200}
          placeholder="Search stories or #id"
          className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted-foreground"
        />
      </label>
    </form>
  );
}
