import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BookOpen,
  LayoutGrid,
  List,
  Play,
  Plus,
  Search,
  Youtube,
} from 'lucide-react';
import { Course, Preferences, StudySession } from '../types';
import {
  formatHumanDuration,
  formatRelativeTime,
  getCourseProgress,
  getLocalDateKey,
} from '../lib/utils';
import { apiUrl } from '../lib/api';

interface DashboardViewProps {
  courses: Course[];
  prefs: Preferences;
  studySessions: StudySession[];
  userName?: string | null;
  onOpenCourse: (courseId: string) => void;
  onQuickConvert: (url: string) => void;
  onNewCourse: () => void;
}

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardView({
  courses,
  prefs,
  studySessions,
  userName,
  onOpenCourse,
  onQuickConvert,
  onNewCourse,
}: DashboardViewProps) {
  const [quickUrl, setQuickUrl] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'in-progress' | 'completed' | 'archived'>('all');
  const [sortBy, setSortBy] = useState<'recent-access' | 'recent-added' | 'progress-desc' | 'progress-asc' | 'title'>('recent-access');

  const activeCourses = useMemo(() => courses.filter((c) => !c.archived), [courses]);

  const stats = useMemo(() => {
    let completedLessons = 0;
    let totalLessons = 0;
    activeCourses.forEach((c) => {
      const p = getCourseProgress(c);
      completedLessons += p.done;
      totalLessons += p.total;
    });
    return {
      totalCourses: activeCourses.length,
      completedLessons,
      totalLessons,
    };
  }, [activeCourses]);

  const continueCourses = useMemo(
    () =>
      [...activeCourses]
        .sort((a, b) => (b.lastAccessedAt || 0) - (a.lastAccessedAt || 0))
        .slice(0, 3),
    [activeCourses]
  );

  const weeklyChartData = useMemo(() => {
    const byDay = new Map<string, number>();
    studySessions.forEach((s) => {
      byDay.set(s.dateKey, (byDay.get(s.dateKey) || 0) + s.durationSec / 60);
    });
    const days: Array<{ label: string; minutes: number }> = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      const key = getLocalDateKey(d);
      days.push({
        label: d.toLocaleDateString(undefined, { weekday: 'short' }),
        minutes: Math.round((byDay.get(key) || 0) * 10) / 10,
      });
    }
    return days;
  }, [studySessions]);

  const hasWeeklyData = weeklyChartData.some((d) => d.minutes > 0);

  const libraryCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = courses.filter((c) => {
      if (filter === 'archived') return c.archived;
      if (c.archived) return false;
      const p = getCourseProgress(c);
      if (filter === 'in-progress' && p.status !== 'in-progress') return false;
      if (filter === 'completed' && p.status !== 'completed') return false;
      if (q && !c.title.toLowerCase().includes(q) && !c.channel.toLowerCase().includes(q)) return false;
      return true;
    });
    if (sortBy === 'recent-added') list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    else if (sortBy === 'progress-desc') list.sort((a, b) => getCourseProgress(b).pct - getCourseProgress(a).pct);
    else if (sortBy === 'progress-asc') list.sort((a, b) => getCourseProgress(a).pct - getCourseProgress(b).pct);
    else if (sortBy === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else list.sort((a, b) => (b.lastAccessedAt || 0) - (a.lastAccessedAt || 0));
    return list;
  }, [courses, filter, search, sortBy]);

  const todayFormatted = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickUrl.trim()) {
      onNewCourse();
      return;
    }
    onQuickConvert(quickUrl.trim());
    setQuickUrl('');
  };

  // E. Empty State — Zero preset/sample courses
  if (courses.length === 0) {
    return (
      <main className="page-enter flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-12 sm:py-20 flex flex-col items-center justify-center text-center gap-6">
        <div className="w-16 h-16 rounded-3xl bg-accent flex items-center justify-center shadow-lg">
          <BookOpen className="w-8 h-8 text-white" />
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">
            Turn any video into a course
          </h2>
          <p className="text-sm sm:text-base text-muted max-w-md mx-auto leading-relaxed">
            Your library is empty. Paste any YouTube video link to turn it into a structured course with chapters, objectives, and notes.
          </p>
        </div>

        <form
          onSubmit={handleQuickSubmit}
          className="w-full max-w-xl surface-card border rounded-3xl p-2 flex flex-col sm:flex-row gap-2"
        >
          <div className="flex-1 flex items-center gap-2.5 pl-3">
            <Youtube className="w-4 h-4 text-muted shrink-0" />
            <input
              type="text"
              value={quickUrl}
              onChange={(e) => setQuickUrl(e.target.value)}
              placeholder="Paste a YouTube video link..."
              className="w-full bg-transparent text-sm py-2 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-2xl bg-accent text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Create Course</span>
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="page-enter flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col density-gap">
      {/* A. Welcome Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-muted">{todayFormatted}</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">
            {getGreeting()}
            {userName ? `, ${userName.split(' ')[0]}` : ''}
          </h2>
          <p className="text-xs sm:text-sm text-muted mt-1">
            Pick up where you left off or turn another YouTube video into a course.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewCourse}
          className="px-4 py-2.5 rounded-2xl bg-accent text-xs font-semibold flex items-center gap-2 self-start sm:self-auto whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Course</span>
        </button>
      </section>

      {/* B. Continue Learning */}
      {continueCourses.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold tracking-tight">Continue Learning</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {continueCourses.map((c) => {
              const p = getCourseProgress(c);
              return (
                <article
                  key={c.id}
                  className="rounded-3xl surface-card border overflow-hidden flex flex-col group"
                >
                  <button
                    type="button"
                    onClick={() => onOpenCourse(c.id)}
                    className="relative aspect-video bg-zinc-900 overflow-hidden text-left"
                  >
                    <img
                      src={apiUrl(`/api/youtube/thumbnail?v=${encodeURIComponent(c.videoId)}`)}
                      alt={c.title}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                    <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-lg bg-black/75 text-white text-[10px] font-mono tabular-nums backdrop-blur-md">
                      {formatHumanDuration(c.totalDurationSec)}
                    </span>
                    <span className="absolute bottom-2.5 left-2.5 w-8 h-8 rounded-full bg-white/90 text-zinc-900 flex items-center justify-center shadow">
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </span>
                  </button>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h4 className="font-semibold text-sm leading-snug line-clamp-2">{c.title}</h4>
                      <p className="text-xs text-muted mt-1 truncate">
                        {c.channel} · {formatRelativeTime(c.lastAccessedAt)}
                      </p>
                    </div>
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                        <span className="text-accent font-semibold">{p.pct}%</span>
                        <span className="text-muted">
                          {p.done}/{p.total} lessons
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                        <div className="h-full bg-accent rounded-full transition-all duration-300" style={{ width: `${p.pct}%` }} />
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenCourse(c.id)}
                        className="mt-1 w-full py-2 rounded-xl surface-elevated border border-theme text-xs font-semibold hover:bg-accent-soft hover:text-accent transition"
                      >
                        Continue Learning
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* C. Your Learning Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 grid grid-cols-2 gap-3.5">
          <div className="rounded-3xl surface-card border p-4 flex flex-col justify-between">
            <span className="text-xs text-muted font-medium">Total Courses</span>
            <span className="text-3xl font-bold font-mono tabular-nums mt-2">{stats.totalCourses}</span>
          </div>
          <div className="rounded-3xl surface-card border p-4 flex flex-col justify-between">
            <span className="text-xs text-muted font-medium">Lessons Completed</span>
            <span className="text-3xl font-bold font-mono tabular-nums mt-2 text-accent">
              {stats.completedLessons}
            </span>
          </div>
          <div className="rounded-3xl surface-card border p-4 flex flex-col justify-between">
            <span className="text-xs text-muted font-medium">Learning Time</span>
            <span className="text-3xl font-bold font-mono tabular-nums mt-2">
              {prefs.totalStudyMinutes >= 60
                ? `${(prefs.totalStudyMinutes / 60).toFixed(1)}h`
                : `${prefs.totalStudyMinutes}m`}
            </span>
          </div>
          <div className="rounded-3xl surface-card border p-4 flex flex-col justify-between">
            <span className="text-xs text-muted font-medium">Current Streak</span>
            <span className="text-3xl font-bold font-mono tabular-nums mt-2 text-emerald-600 dark:text-emerald-400">
              {prefs.streakDays}d
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-3xl surface-card border p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold">Weekly Learning Activity</h3>
              <p className="text-xs text-muted">Active study minutes logged from playback</p>
            </div>
            <span className="text-[11px] font-mono text-muted">Last 7 days</span>
          </div>
          <div className="h-44 w-full">
            {!hasWeeklyData ? (
              <div className="h-full rounded-2xl surface-elevated border border-theme flex flex-col items-center justify-center p-4 text-center">
                <p className="text-xs font-semibold">No study activity recorded yet</p>
                <p className="text-[11px] text-muted mt-0.5 max-w-xs">
                  Start playing a lesson in any course to record your real daily study minutes.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={weeklyChartData} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-glass)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => `${v}m`} tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val: unknown) => [`${val} min`, 'Active Study']}
                    contentStyle={{
                      backgroundColor: 'rgba(var(--glass-rgb), 0.92)',
                      backdropFilter: 'blur(16px)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: '14px',
                      color: 'var(--text-primary)',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="minutes" fill="var(--accent)" radius={[8, 8, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* D. Your Courses */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h3 className="text-sm font-semibold tracking-tight">Your Courses</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search library..."
                className="pl-8 pr-3 py-1.5 rounded-full surface-card border border-theme text-xs focus-accent w-44 sm:w-52"
              />
            </div>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as typeof filter)}
              aria-label="Filter courses"
              className="px-3 py-1.5 rounded-full surface-card border border-theme text-xs font-medium focus-accent"
            >
              <option value="all">All Active</option>
              <option value="in-progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort courses"
              className="px-3 py-1.5 rounded-full surface-card border border-theme text-xs font-medium focus-accent"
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
          </div>
        </div>

        {libraryCourses.length === 0 ? (
          <div className="rounded-3xl surface-card border p-8 text-center text-xs text-muted">
            No courses match your current search or filter.
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {libraryCourses.map((c) => {
              const p = getCourseProgress(c);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenCourse(c.id)}
                  className="text-left rounded-3xl surface-card border overflow-hidden flex flex-col hover:border-accent transition"
                >
                  <div className="relative aspect-video bg-zinc-900 overflow-hidden">
                    <img
                      src={apiUrl(`/api/youtube/thumbnail?v=${encodeURIComponent(c.videoId)}`)}
                      alt={c.title}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-mono tabular-nums">
                      {formatHumanDuration(c.totalDurationSec)}
                    </span>
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5 w-full">
                    <div>
                      <h4 className="font-semibold text-sm line-clamp-2 leading-snug">{c.title}</h4>
                      <p className="text-[11px] text-muted mt-0.5 truncate">{c.channel}</p>
                    </div>
                    <div className="w-full">
                      <div className="flex justify-between text-[11px] font-mono tabular-nums mb-1">
                        <span className="text-accent font-semibold">{p.pct}%</span>
                        <span className="text-muted">
                          {p.done}/{p.total}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                        <div className="h-full bg-accent rounded-full" style={{ width: `${p.pct}%` }} />
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {libraryCourses.map((c) => {
              const p = getCourseProgress(c);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenCourse(c.id)}
                  className="w-full text-left rounded-2xl surface-card border p-3 flex items-center gap-3.5 hover:border-accent transition"
                >
                  <img
                    src={apiUrl(`/api/youtube/thumbnail?v=${encodeURIComponent(c.videoId)}`)}
                    alt={c.title}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                    className="w-28 aspect-video rounded-xl object-cover bg-zinc-900 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <h4 className="font-semibold text-sm truncate">{c.title}</h4>
                    <p className="text-xs text-muted truncate mt-0.5">
                      {c.channel} · {formatHumanDuration(c.totalDurationSec)} · {formatRelativeTime(c.lastAccessedAt)}
                    </p>
                  </div>
                  <div className="hidden sm:flex flex-col items-end gap-1 w-32 shrink-0">
                    <span className="text-xs font-mono font-semibold text-accent tabular-nums">
                      {p.done}/{p.total} · {p.pct}%
                    </span>
                    <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div className="h-full bg-accent rounded-full" style={{ width: `${p.pct}%` }} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
