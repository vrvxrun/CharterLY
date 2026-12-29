import { useMemo, useState } from 'react';
import { Bookmark, Check, ChevronDown, ChevronUp, Play, Search } from 'lucide-react';
import { Course, CurriculumMode, Lesson, LessonFilter } from '../types';
import { formatHumanDuration, formatTime, getCourseProgress, getLessonBounds } from '../lib/utils';

interface CurriculumPanelProps {
  course: Course;
  activeLessonId: string;
  onSelectLesson: (lessonId: string, shouldSeek: boolean) => void;
  onToggleComplete: (lessonId: string) => void;
  compact?: boolean;
}

export function CurriculumPanel({
  course,
  activeLessonId,
  onSelectLesson,
  onToggleComplete,
  compact = false,
}: CurriculumPanelProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<LessonFilter>('all');
  const [mode, setMode] = useState<CurriculumMode>('lessons');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const progress = getCourseProgress(course);

  const modules = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, { all: Array<{ lesson: Lesson; idx: number }>; filtered: Array<{ lesson: Lesson; idx: number }> }>();
    course.lessons.forEach((lesson, idx) => {
      const m = lesson.module || 'Module 1: Foundations';
      if (!map.has(m)) map.set(m, { all: [], filtered: [] });
      const bucket = map.get(m)!;
      bucket.all.push({ lesson, idx });
      const matchFilter =
        filter === 'all' ||
        (filter === 'remaining' && !lesson.completed) ||
        (filter === 'completed' && lesson.completed) ||
        (filter === 'bookmarked' && lesson.bookmarked);
      const matchSearch = !q || lesson.title.toLowerCase().includes(q) || m.toLowerCase().includes(q);
      if (matchFilter && matchSearch) bucket.filtered.push({ lesson, idx });
    });
    return Array.from(map.entries()).map(([name, data]) => {
      const doneCount = data.all.filter((x) => x.lesson.completed).length;
      const totalCount = data.all.length;
      const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;
      const remSec = data.all
        .filter((x) => !x.lesson.completed)
        .reduce((acc, x) => acc + getLessonBounds(course, x.idx).duration, 0);
      const firstIncomplete = data.all.find((x) => !x.lesson.completed)?.lesson || data.all[0]?.lesson;
      return {
        name,
        doneCount,
        totalCount,
        pct,
        complete: doneCount === totalCount && totalCount > 0,
        remSec,
        firstIncomplete,
        filtered: data.filtered,
      };
    });
  }, [course, filter, search]);

  const visibleModules = mode === 'modules' ? modules : modules.filter((m) => m.filtered.length > 0);

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className={`${compact ? 'p-3' : 'p-4'} border-b border-theme surface-elevated/50 flex flex-col gap-3`}>
        {!compact && (
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-bold text-sm leading-snug line-clamp-2">{course.title}</h3>
              <p className="text-xs text-muted mt-0.5">
                {course.channel} · {formatHumanDuration(course.totalDurationSec)}
              </p>
            </div>
            <span className="text-[11px] font-semibold text-muted shrink-0">
              {progress.status === 'completed' ? 'Completed' : progress.status === 'in-progress' ? 'Active' : 'New'}
            </span>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5 font-mono tabular-nums">
            <span className="font-semibold text-accent">{progress.pct}% Complete</span>
            <span className="text-muted">
              {progress.done} / {progress.total} lessons
            </span>
          </div>
          <div className="w-full h-2 rounded-full surface-elevated overflow-hidden">
            <div className="h-full bg-accent rounded-full transition-all duration-300" style={{ width: `${progress.pct}%` }} />
          </div>
        </div>

        {/* Mode toggle: Modules Cards vs Lessons List */}
        <div className="flex items-center gap-1 p-1 rounded-lg surface-card border border-theme">
          <button
            type="button"
            onClick={() => setMode('lessons')}
            className={`flex-1 py-1.5 rounded-md text-xs font-semibold transition ${
              mode === 'lessons' ? 'bg-accent' : 'text-muted hover:text-primary'
            }`}
          >
            Lessons
          </button>
          <button
            type="button"
            onClick={() => setMode('modules')}
            className={`flex-1 py-1.5 rounded-md text-xs font-semibold transition ${
              mode === 'modules' ? 'bg-accent' : 'text-muted hover:text-primary'
            }`}
          >
            Modules ({modules.length})
          </button>
        </div>

        {mode === 'lessons' && (
          <div className="flex flex-col gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search lessons..."
                className="w-full pl-8 pr-3 py-1.5 rounded-full surface-card border border-theme text-xs focus-accent"
              />
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {(['all', 'remaining', 'completed', 'bookmarked'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize whitespace-nowrap transition ${
                    filter === f ? 'bg-accent' : 'surface-card border border-theme text-muted hover:opacity-85'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className={`flex-1 overflow-y-auto ${compact ? 'p-2.5' : 'p-3'} flex flex-col gap-2.5`}>
        {visibleModules.length === 0 ? (
          <p className="p-6 text-center text-xs text-muted">No lessons match this filter.</p>
        ) : mode === 'modules' ? (
          // Google Classroom-style Module Summary Cards
          visibleModules.map((mod) => (
            <div key={mod.name} className="rounded-xl border border-theme surface-elevated p-3.5 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {mod.complete && (
                      <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" strokeWidth={3} />
                      </span>
                    )}
                    <h4 className="text-xs font-bold leading-snug">{mod.name}</h4>
                  </div>
                  <p className="text-[11px] text-muted mt-1 font-mono tabular-nums">
                    {mod.doneCount} / {mod.totalCount} lessons ·{' '}
                    {mod.complete ? 'Completed' : `${formatHumanDuration(mod.remSec)} left`}
                  </p>
                </div>
                <span className="text-xs font-bold font-mono tabular-nums text-accent shrink-0">
                  {mod.pct}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full surface-card overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${mod.complete ? 'bg-emerald-600' : 'bg-accent'}`}
                  style={{ width: `${mod.pct}%` }}
                />
              </div>
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (mod.firstIncomplete) onSelectLesson(mod.firstIncomplete.id, true);
                  }}
                  className="px-3 py-1 rounded-full bg-accent text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>{mod.complete ? 'Review Module' : 'Continue Module'}</span>
                </button>
              </div>
            </div>
          ))
        ) : (
          visibleModules.map((mod) => {
            const isCollapsed = Boolean(collapsed[mod.name]);
            return (
              <div key={mod.name} className="rounded-xl border border-theme overflow-hidden surface-card">
                <button
                  type="button"
                  onClick={() => setCollapsed((prev) => ({ ...prev, [mod.name]: !prev[mod.name] }))}
                  className="w-full p-3 surface-elevated/60 text-left flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {mod.complete && (
                        <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3" strokeWidth={3} />
                        </span>
                      )}
                      <span className="text-xs font-bold truncate">{mod.name}</span>
                    </div>
                    {isCollapsed ? (
                      <ChevronDown className="w-4 h-4 text-muted shrink-0" />
                    ) : (
                      <ChevronUp className="w-4 h-4 text-muted shrink-0" />
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted font-mono tabular-nums">
                    <span>
                      {mod.doneCount} / {mod.totalCount} ({mod.pct}%)
                    </span>
                    <span>{mod.complete ? 'Done' : `${formatHumanDuration(mod.remSec)} left`}</span>
                  </div>
                  <div className="w-full h-1 rounded-full surface-card overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${mod.complete ? 'bg-emerald-600' : 'bg-accent'}`}
                      style={{ width: `${mod.pct}%` }}
                    />
                  </div>
                </button>

                {!isCollapsed && (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {mod.filtered.map(({ lesson, idx }) => {
                      const isActive = lesson.id === activeLessonId;
                      const bounds = getLessonBounds(course, idx);
                      return (
                        <div
                          key={lesson.id}
                          className={`flex items-start gap-2.5 px-3 py-2.5 transition ${
                            isActive ? 'bg-accent-soft' : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onToggleComplete(lesson.id)}
                            aria-label={lesson.completed ? `Mark ${lesson.title} incomplete` : `Mark ${lesson.title} complete`}
                            className={`mt-0.5 w-4 h-4 rounded shrink-0 flex items-center justify-center border transition ${
                              lesson.completed
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-zinc-400 dark:border-zinc-600'
                            }`}
                          >
                            {lesson.completed && <Check className="w-3 h-3" strokeWidth={3} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectLesson(lesson.id, true)}
                            className="flex-1 min-w-0 text-left"
                          >
                            <div
                              className={`text-xs leading-snug ${
                                lesson.completed ? 'line-through text-muted' : isActive ? 'font-bold text-accent' : 'font-medium'
                              }`}
                            >
                              <span className="font-mono text-[10px] text-muted mr-1 tabular-nums">
                                {String(idx + 1).padStart(2, '0')}.
                              </span>
                              {lesson.title}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-muted mt-0.5 font-mono tabular-nums">
                              <span>
                                {formatTime(bounds.start)} – {formatTime(bounds.end)}
                              </span>
                              {lesson.bookmarked && <Bookmark className="w-3 h-3 text-amber-500 fill-current" />}
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
