import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Copy,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { AppView, Course } from '../types';
import { formatHumanDuration, formatRelativeTime, getCourseProgress } from '../lib/utils';
import { apiUrl } from '../lib/api';

interface CatalogViewProps {
  mode: AppView;
  courses: Course[];
  onOpenCourse: (courseId: string) => void;
  onNewCourse: () => void;
  onDuplicateCourse: (courseId: string) => void;
  onToggleArchive: (courseId: string) => void;
  onDeleteCourse: (courseId: string) => void;
}

export function CatalogView({
  mode,
  courses,
  onOpenCourse,
  onNewCourse,
  onDuplicateCourse,
  onToggleArchive,
  onDeleteCourse,
}: CatalogViewProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'recent-access' | 'recent-added' | 'progress-desc' | 'progress-asc' | 'title'>('recent-access');
  const [showArchived, setShowArchived] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = courses.filter((c) => {
      if (mode !== 'courses' && c.archived) return false;
      if (mode === 'courses' && !showArchived && c.archived) return false;
      if (mode === 'courses' && showArchived && !c.archived) return false;
      const p = getCourseProgress(c);
      if (mode === 'in-progress' && p.status !== 'in-progress') return false;
      if (mode === 'completed' && p.status !== 'completed') return false;
      if (q && !c.title.toLowerCase().includes(q) && !c.channel.toLowerCase().includes(q)) return false;
      return true;
    });
    if (sortBy === 'recent-added') list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    else if (sortBy === 'progress-desc') list.sort((a, b) => getCourseProgress(b).pct - getCourseProgress(a).pct);
    else if (sortBy === 'progress-asc') list.sort((a, b) => getCourseProgress(a).pct - getCourseProgress(b).pct);
    else if (sortBy === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else list.sort((a, b) => (b.lastAccessedAt || 0) - (a.lastAccessedAt || 0));
    return list;
  }, [courses, mode, search, sortBy, showArchived]);

  return (
    <main className="page-enter flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search courses by title or channel..."
            className="w-full pl-10 pr-4 py-2 rounded-full surface-card border border-theme text-xs sm:text-sm focus-accent"
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {mode === 'courses' && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`px-3.5 py-2 rounded-full border text-xs font-semibold transition ${
                showArchived ? 'bg-accent border-transparent' : 'surface-card border-theme text-muted hover:text-primary'
              }`}
            >
              {showArchived ? 'Viewing Archived' : 'Archived'}
            </button>
          )}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort courses"
            className="px-3.5 py-2 rounded-full surface-card border border-theme text-xs font-semibold focus-accent"
          >
            <option value="recent-access">Recently Accessed</option>
            <option value="recent-added">Recently Added</option>
            <option value="progress-desc">Highest Progress</option>
            <option value="progress-asc">Lowest Progress</option>
            <option value="title">Title A–Z</option>
          </select>
          <div className="inline-flex p-0.5 rounded-full surface-card border border-theme">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-full transition ${viewMode === 'grid' ? 'bg-accent' : 'text-muted'}`}
              aria-label="Grid view"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-full transition ${viewMode === 'list' ? 'bg-accent' : 'text-muted'}`}
              aria-label="List view"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={onNewCourse}
            className="px-4 py-2 rounded-full bg-accent text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Course</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-3xl surface-card border p-12 text-center flex flex-col items-center gap-3">
          <p className="text-sm font-semibold">No courses here yet</p>
          <p className="text-xs text-muted max-w-sm">
            {mode === 'completed'
              ? 'Courses you finish 100% will appear here.'
              : mode === 'in-progress'
                ? 'Start completing lessons in any course to track active progress here.'
                : 'Add a YouTube link to create your first structured course.'}
          </p>
          <button
            type="button"
            onClick={onNewCourse}
            className="mt-1 px-4 py-2 rounded-full bg-accent text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Course</span>
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((c) => {
            const p = getCourseProgress(c);
            return (
              <article key={c.id} className="rounded-3xl surface-card border overflow-hidden flex flex-col">
                <button
                  type="button"
                  onClick={() => onOpenCourse(c.id)}
                  className="relative aspect-video bg-zinc-900 overflow-hidden"
                >
                  <img
                    src={apiUrl(`/api/youtube/thumbnail?v=${encodeURIComponent(c.videoId)}`)}
                    alt={c.title}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-lg bg-black/75 text-white text-[10px] font-mono tabular-nums">
                    {formatHumanDuration(c.totalDurationSec)}
                  </span>
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-sm line-clamp-2 leading-snug">{c.title}</h3>
                    <p className="text-xs text-muted mt-1 truncate">
                      {c.channel} · {formatRelativeTime(c.lastAccessedAt)}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2.5">
                    <div>
                      <div className="flex justify-between text-[11px] font-mono tabular-nums mb-1">
                        <span className="text-accent font-semibold">{p.pct}%</span>
                        <span className="text-muted">
                          {p.done}/{p.total} lessons
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                        <div className="h-full bg-accent rounded-full" style={{ width: `${p.pct}%` }} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenCourse(c.id)}
                        className="flex-1 py-2 rounded-xl bg-accent text-xs font-semibold"
                      >
                        {p.done > 0 ? 'Continue' : 'Open Course'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateCourse(c.id)}
                        className="p-2 rounded-xl surface-elevated border border-theme text-muted hover:text-primary"
                        title="Duplicate"
                        aria-label="Duplicate course"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleArchive(c.id)}
                        className="p-2 rounded-xl surface-elevated border border-theme text-muted hover:text-primary"
                        title={c.archived ? 'Restore' : 'Archive'}
                        aria-label={c.archived ? 'Restore course' : 'Archive course'}
                      >
                        {c.archived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCourse(c.id)}
                        className="p-2 rounded-xl surface-elevated border border-theme text-muted hover:text-rose-500"
                        title="Delete"
                        aria-label="Delete course"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filtered.map((c) => {
            const p = getCourseProgress(c);
            return (
              <div
                key={c.id}
                className="rounded-2xl surface-card border p-3.5 flex flex-col sm:flex-row sm:items-center gap-3.5"
              >
                <button
                  type="button"
                  onClick={() => onOpenCourse(c.id)}
                  className="flex items-center gap-3.5 flex-1 min-w-0 text-left"
                >
                  <img
                    src={apiUrl(`/api/youtube/thumbnail?v=${encodeURIComponent(c.videoId)}`)}
                    alt={c.title}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                    className="w-28 aspect-video rounded-xl object-cover bg-zinc-900 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-sm truncate">{c.title}</h3>
                    <p className="text-xs text-muted truncate mt-0.5">
                      {c.channel} · {formatHumanDuration(c.totalDurationSec)} · {p.done}/{p.total} lessons ({p.pct}%)
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenCourse(c.id)}
                    className="px-4 py-1.5 rounded-xl bg-accent text-xs font-semibold"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateCourse(c.id)}
                    className="p-2 rounded-xl surface-elevated border border-theme text-muted hover:text-primary"
                    title="Duplicate"
                    aria-label="Duplicate course"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleArchive(c.id)}
                    className="p-2 rounded-xl surface-elevated border border-theme text-muted hover:text-primary"
                    title={c.archived ? 'Restore' : 'Archive'}
                    aria-label={c.archived ? 'Restore course' : 'Archive course'}
                  >
                    {c.archived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCourse(c.id)}
                    className="p-2 rounded-xl surface-elevated border border-theme text-muted hover:text-rose-500"
                    title="Delete"
                    aria-label="Delete course"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
