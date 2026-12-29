import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Wrench,
  Youtube,
} from 'lucide-react';
import {
  Course,
  CourseSourceMode,
  DefaultGenerationMode,
  LearningObjective,
  Lesson,
} from '../types';
import { apiUrl } from '../lib/api';
import {
  buildLesson,
  extractYouTubeId,
  formatHumanDuration,
  formatTime,
  makeSafeId,
  parseDurationInput,
  parseTimestampToken,
} from '../lib/utils';

interface CreateCourseViewProps {
  initialUrl?: string;
  defaultMode: DefaultGenerationMode;
  onClearInitialUrl: () => void;
  onPreviewVideoId: (videoId: string | null) => void;
  onCreateCourse: (course: Course) => void;
  onNotify: (msg: string, variant?: 'info' | 'success' | 'warn' | 'error') => void;
}

interface FetchedChapter {
  title: string;
  startSec: number;
}

export function CreateCourseView({
  initialUrl,
  defaultMode,
  onClearInitialUrl,
  onPreviewVideoId,
  onCreateCourse,
  onNotify,
}: CreateCourseViewProps) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [channel, setChannel] = useState('');
  const [totalDurStr, setTotalDurStr] = useState('');
  const [description, setDescription] = useState('');
  const [fetchedChapters, setFetchedChapters] = useState<FetchedChapter[]>([]);
  const [metadataSource, setMetadataSource] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [paceNote, setPaceNote] = useState('');

  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [fetchWarnings, setFetchWarnings] = useState<string[]>([]);
  const [thumbFailed, setThumbFailed] = useState(false);

  // Unified Mode: 'auto' (Generate Lessons) vs 'manual' (Build Manually)
  const [builderMode, setBuilderMode] = useState<'auto' | 'manual'>(defaultMode);
  const [optionalOpen, setOptionalOpen] = useState(false);
  const [optionalTranscript, setOptionalTranscript] = useState('');
  const [optionalChapters, setOptionalChapters] = useState('');

  const [generating, setGenerating] = useState(false);
  const [genStatus, setGenStatus] = useState('');
  const [genWarnings, setGenWarnings] = useState<string[]>([]);
  const [sourceMode, setSourceMode] = useState<CourseSourceMode>('manual');

  const [draftLessons, setDraftLessons] = useState<Lesson[]>([]);
  const [draftObjectives, setDraftObjectives] = useState<LearningObjective[]>([]);
  const [customModuleInput, setCustomModuleInput] = useState('');
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Manual lesson form
  const [manModule, setManModule] = useState('Module 1: Foundations');
  const [manTime, setManTime] = useState('0:00');
  const [manTitle, setManTitle] = useState('');
  const [manDesc, setManDesc] = useState('');

  const [formError, setFormError] = useState('');
  const lastFetchedIdRef = useRef<string>('');

  const videoId = extractYouTubeId(url);

  useEffect(() => {
    setThumbFailed(false);
    onPreviewVideoId(videoId || null);
    return () => {
      onPreviewVideoId(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  const handleFetchMetadata = async (overrideUrl?: string) => {
    const raw = (overrideUrl ?? url).trim();
    const vid = extractYouTubeId(raw);
    if (!vid) {
      setFetchError('Enter a valid YouTube link (watch, youtu.be, Shorts, or live URL).');
      return;
    }
    setFetching(true);
    setFetchError('');
    setFetchWarnings([]);
    lastFetchedIdRef.current = vid;
    try {
      const resp = await fetch(apiUrl(`/api/youtube/metadata?url=${encodeURIComponent(raw)}`));
      const data = await resp.json();
      if (!resp.ok || !data.ok || !data.metadata) {
        setFetchError(data.message || 'Could not retrieve metadata for this video.');
        return;
      }
      const m = data.metadata;
      if (m.title) setTitle(m.title);
      if (m.channel) setChannel(m.channel);
      if (typeof m.totalDurationSec === 'number' && m.totalDurationSec > 0) {
        setTotalDurStr(formatTime(m.totalDurationSec));
      }
      setDescription(m.description || '');
      setFetchedChapters(Array.isArray(m.chapters) ? m.chapters : []);
      setMetadataSource(m.metadataSource || '');
      setFetchWarnings(Array.isArray(m.warnings) ? m.warnings : []);
      onNotify(
        m.chapters?.length
          ? `Loaded video info and ${m.chapters.length} chapters.`
          : 'Loaded video info.',
        'success'
      );
    } catch {
      setFetchError('Unable to reach the metadata service. You can still enter course details manually.');
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    if (initialUrl) {
      setUrl(initialUrl);
      onClearInitialUrl();
      void handleFetchMetadata(initialUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl]);

  // Automatically fetch when a complete new YouTube ID is pasted
  useEffect(() => {
    if (videoId && videoId !== lastFetchedIdRef.current) {
      const timer = window.setTimeout(() => {
        void handleFetchMetadata(url);
      }, 350);
      return () => window.clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  const handleGenerateLessons = async () => {
    setFormError('');
    setGenWarnings([]);
    if (!videoId && !title.trim()) {
      setFormError('Paste a valid YouTube link or enter a course title first.');
      return;
    }

    setGenerating(true);
    setGenStatus('Inspecting video chapters, description, and metadata...');
    try {
      const parsedDur = parseDurationInput(totalDurStr);
      const resp = await fetch(apiUrl('/api/course/generate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId: videoId || '',
          url: url.trim(),
          title: title.trim(),
          channel: channel.trim(),
          totalDurationSec: parsedDur,
          description: description.trim(),
          chapters: fetchedChapters,
          rawChapters: optionalChapters.trim(),
          rawTranscript: optionalTranscript.trim(),
          targetSections: 8,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setGenStatus('');
        setFormError(data.message || 'Could not generate lessons. You can add them manually.');
        return;
      }

      const generated: Lesson[] = (data.lessons || []).map((l: Record<string, unknown>, idx: number) => ({
        id: String(l.id || makeSafeId(`l${idx}`)),
        module: String(l.module || 'Module 1: Foundations'),
        title: String(l.title || `Lesson ${idx + 1}`),
        startSec: Math.max(0, Math.floor(Number(l.startSec) || 0)),
        endSec: typeof l.endSec === 'number' ? l.endSec : null,
        durationSec: typeof l.durationSec === 'number' ? l.durationSec : null,
        endTimeVerified: Boolean(l.endTimeVerified),
        description: String(l.description || ''),
        objective: String(l.objective || ''),
        anchorQuote: String(l.anchorQuote || ''),
        keyTopics: Array.isArray(l.keyTopics) ? (l.keyTopics as string[]) : [],
        sourceRef: String(l.sourceRef || ''),
        completed: false,
        bookmarked: false,
        notes: [],
        resources: [],
        scratchpad: '',
      }));

      const generatedObjectives: LearningObjective[] = (data.objectives || []).map(
        (o: Record<string, unknown>, idx: number) => ({
          id: String(o.id || makeSafeId(`obj${idx}`)),
          title: String(o.title || `Objective ${idx + 1}`),
          description: String(o.description || ''),
          understand: String(o.understand || ''),
          outcome: String(o.outcome || ''),
          module: String(o.module || ''),
          lessonId: String(o.lessonId || generated[0]?.id || ''),
          completed: false,
        })
      );

      setDraftLessons(generated);
      setDraftObjectives(generatedObjectives);
      setSourceMode((data.analysisMode as CourseSourceMode) || 'manual');
      setGenWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      const modeLabel =
        data.analysisMode === 'chapters'
          ? 'from verified YouTube chapters'
          : data.analysisMode === 'transcript'
            ? 'from the video transcript'
            : 'as an estimated syllabus from video details';
      setGenStatus(`Generated ${generated.length} lessons & ${generatedObjectives.length} objectives ${modeLabel}.`);
      onNotify(`Generated ${generated.length} lessons ${modeLabel}.`, 'success');
    } catch {
      setGenStatus('');
      setFormError('Network error while generating lessons. You can try again or build manually.');
    } finally {
      setGenerating(false);
    }
  };

  const handleAddManual = () => {
    const sec = parseTimestampToken(manTime);
    if (sec === null || !manTitle.trim()) {
      onNotify('Enter a valid start timestamp (e.g. 0:00) and lesson title.', 'warn');
      return;
    }
    const mod = manModule.trim() || 'Module 1: Foundations';
    const next = [
      ...draftLessons,
      buildLesson(makeSafeId('man'), mod, manTitle.trim(), sec, manDesc.trim()),
    ].sort((a, b) => a.startSec - b.startSec);
    setDraftLessons(next);
    setSourceMode(draftLessons.length === 0 ? 'manual' : sourceMode);
    setManTitle('');
    setManDesc('');
    setManTime(formatTime(sec + 300));
  };

  const updateDraftField = (idx: number, patch: Partial<Lesson>) => {
    setDraftLessons((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const moveDraft = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draftLessons.length) return;
    setDraftLessons((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const moduleNames = useMemo(
    () => Array.from(new Set(draftLessons.map((l) => l.module || 'Module 1: Foundations'))),
    [draftLessons]
  );

  const handleAddCustomModule = () => {
    const name = customModuleInput.trim();
    if (!name) return;
    setManModule(name);
    setCustomModuleInput('');
    onNotify(`Module "${name}" ready. Add a lesson or assign lessons to it.`, 'info');
  };

  const handleCommitRenameModule = (oldName: string) => {
    const nextName = renameValue.trim();
    if (nextName && nextName !== oldName) {
      setDraftLessons((prev) => prev.map((l) => (l.module === oldName ? { ...l, module: nextName } : l)));
      setDraftObjectives((prev) => prev.map((o) => (o.module === oldName ? { ...o, module: nextName } : o)));
    }
    setRenameTarget(null);
    setRenameValue('');
  };

  const handleSaveCourse = () => {
    setFormError('');
    if (!videoId) {
      setFormError('Paste a valid public YouTube URL.');
      return;
    }
    if (!title.trim()) {
      setFormError('Enter a Course Title.');
      return;
    }
    if (!draftLessons.length) {
      setFormError('Generate lessons or add at least one lesson before saving the course.');
      return;
    }

    const sorted = [...draftLessons].sort((a, b) => a.startSec - b.startSec);
    const lastStart = Math.max(...sorted.map((l) => l.startSec));
    const parsedDur = parseDurationInput(totalDurStr);
    const now = Date.now();
    const course: Course = {
      id: makeSafeId('course'),
      videoId,
      title: title.trim(),
      channel: channel.trim() || 'YouTube',
      description: description.trim(),
      totalDurationSec: parsedDur || lastStart + 300,
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : '',
      paceNote: paceNote.trim() || 'Self-paced',
      archived: false,
      sourceMode,
      createdAtMs: now,
      lastAccessedAt: now,
      lastLessonId: sorted[0].id,
      lastPositionSec: sorted[0].startSec,
      objectives: draftObjectives,
      lessons: sorted,
    };
    onCreateCourse(course);
  };

  const sourceBadge =
    sourceMode === 'chapters'
      ? 'Verified YouTube Chapters'
      : sourceMode === 'transcript'
        ? 'From Transcript'
        : sourceMode === 'syllabus'
          ? 'Estimated Syllabus'
          : 'Custom Manual';

  return (
    <main className="page-enter flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
      {/* Step 1: YouTube Link & Auto-Populated Metadata */}
      <section className="rounded-3xl surface-card border card-pad flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Add a YouTube Course</h2>
            <p className="text-xs text-muted mt-0.5">
              Paste any public YouTube link — Chapterly automatically retrieves the title, channel, duration, description, and chapters.
            </p>
          </div>
          {metadataSource && (
            <span className="text-[11px] font-semibold px-3 py-1 rounded-full bg-accent-soft text-accent self-start sm:self-auto whitespace-nowrap">
              {fetchedChapters.length > 0
                ? `${fetchedChapters.length} chapters detected`
                : metadataSource === 'youtube-data-api'
                  ? 'YouTube Data API'
                  : 'Metadata ready'}
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
            className="flex-1 px-4 py-2.5 rounded-2xl surface-elevated border border-theme text-sm focus-accent"
          />
          <button
            type="button"
            onClick={() => void handleFetchMetadata()}
            disabled={fetching}
            className="px-5 py-2.5 rounded-2xl bg-accent text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {fetching ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            <span>{fetching ? 'Fetching...' : 'Fetch Details'}</span>
          </button>
        </div>

        {fetchError && (
          <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-400">
            {fetchError}
          </div>
        )}
        {fetchWarnings.length > 0 && (
          <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300">
            {fetchWarnings.join(' ')}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start pt-1">
          {/* Thumbnail preview */}
          <div className="lg:col-span-4 rounded-2xl overflow-hidden surface-elevated border border-theme aspect-video flex items-center justify-center relative">
            {videoId && !thumbFailed ? (
              <img
                src={apiUrl(`/api/youtube/thumbnail?v=${encodeURIComponent(videoId)}`)}
                alt={title || 'YouTube preview'}
                onError={() => setThumbFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-muted text-xs p-4 text-center">
                <Youtube className="w-8 h-8 opacity-45" />
                <span>Paste a YouTube link to preview thumbnail &amp; ambient color palette</span>
              </div>
            )}
          </div>

          {/* Course Information Fields */}
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Course Title</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Complete Python Programming"
                className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-sm focus-accent"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Channel / Instructor</span>
              <input
                type="text"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                placeholder="e.g. freeCodeCamp.org"
                className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-sm focus-accent"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Total Duration (HH:MM:SS)</span>
              <input
                type="text"
                value={totalDurStr}
                onChange={(e) => setTotalDurStr(e.target.value)}
                placeholder="e.g. 2:00:00"
                className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-sm font-mono tabular-nums focus-accent"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Study Pace (optional)</span>
              <input
                type="text"
                value={paceNote}
                onChange={(e) => setPaceNote(e.target.value)}
                placeholder="e.g. 30 min/day"
                className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-sm focus-accent"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Target Date (optional)</span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-sm focus-accent"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Step 2: Single Unified Lesson Builder */}
      <section className="rounded-3xl surface-card border card-pad flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold tracking-tight">Course Lessons</h3>
            <p className="text-xs text-muted mt-0.5">
              Automatically prioritizes real chapters, then transcripts, then the video description.
            </p>
          </div>
          <div className="inline-flex p-1 rounded-2xl surface-elevated border border-theme self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setBuilderMode('auto')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                builderMode === 'auto' ? 'bg-accent' : 'text-muted hover:text-primary'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Generate Lessons</span>
            </button>
            <button
              type="button"
              onClick={() => setBuilderMode('manual')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                builderMode === 'manual' ? 'bg-accent' : 'text-muted hover:text-primary'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Build Manually</span>
            </button>
          </div>
        </div>

        {builderMode === 'auto' ? (
          <div className="flex flex-col gap-3">
            <div className="rounded-2xl surface-elevated border border-theme p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs leading-relaxed">
                <div className="font-semibold">
                  {fetchedChapters.length >= 2
                    ? `Ready to structure ${fetchedChapters.length} real YouTube chapters`
                    : optionalTranscript.trim().length >= 30
                      ? 'Ready to analyze your pasted transcript'
                      : description.trim().length > 20
                        ? 'Will draft an estimated syllabus from the video description & duration'
                        : 'Paste a YouTube URL above, then click Generate Lessons'}
                </div>
                <p className="text-muted mt-0.5">
                  Includes module titles, lesson descriptions, timestamps, durations, and learning objectives.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleGenerateLessons()}
                disabled={generating}
                className="px-5 py-2.5 rounded-2xl bg-accent text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>
                  {generating
                    ? 'Generating...'
                    : draftLessons.length > 0
                      ? 'Regenerate Lessons'
                      : 'Generate Lessons'}
                </span>
              </button>
            </div>

            {genStatus && <p className="text-xs font-medium text-accent">{genStatus}</p>}
            {genWarnings.length > 0 && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                {genWarnings.join(' ')}
              </div>
            )}

            {/* Subtle optional input for videos without public chapters */}
            <div>
              <button
                type="button"
                onClick={() => setOptionalOpen((v) => !v)}
                className="text-xs font-medium text-muted hover:text-accent flex items-center gap-1 transition"
              >
                {optionalOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span>Optional: provide a transcript or custom chapter list</span>
              </button>
              {optionalOpen && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-muted">Custom Chapters (optional)</span>
                    <textarea
                      value={optionalChapters}
                      onChange={(e) => setOptionalChapters(e.target.value)}
                      rows={4}
                      placeholder={'0:00 Introduction\n5:30 Setup & Basics\n18:45 Core Concepts'}
                      className="p-3 rounded-2xl surface-elevated border border-theme text-xs font-mono focus-accent"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-muted">Transcript Text / SRT / VTT (optional)</span>
                    <textarea
                      value={optionalTranscript}
                      onChange={(e) => setOptionalTranscript(e.target.value)}
                      rows={4}
                      placeholder="Paste YouTube transcript text here..."
                      className="p-3 rounded-2xl surface-elevated border border-theme text-xs focus-accent"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end p-4 rounded-2xl surface-elevated border border-theme">
            <label className="sm:col-span-3 flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Module</span>
              <input
                type="text"
                value={manModule}
                onChange={(e) => setManModule(e.target.value)}
                placeholder="Module 1: Foundations"
                className="px-3 py-2 rounded-xl surface-card border border-theme text-xs focus-accent"
              />
            </label>
            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Start Time</span>
              <input
                type="text"
                value={manTime}
                onChange={(e) => setManTime(e.target.value)}
                placeholder="0:00"
                className="px-3 py-2 rounded-xl surface-card border border-theme text-xs font-mono focus-accent"
              />
            </label>
            <label className="sm:col-span-4 flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Lesson Title</span>
              <input
                type="text"
                value={manTitle}
                onChange={(e) => setManTitle(e.target.value)}
                placeholder="Introduction & Setup"
                className="px-3 py-2 rounded-xl surface-card border border-theme text-xs focus-accent"
              />
            </label>
            <button
              type="button"
              onClick={handleAddManual}
              className="sm:col-span-3 py-2 px-4 rounded-xl bg-accent text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Lesson</span>
            </button>
            <label className="sm:col-span-12 flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted">Short Description (optional)</span>
              <input
                type="text"
                value={manDesc}
                onChange={(e) => setManDesc(e.target.value)}
                placeholder="Brief summary of what this lesson covers"
                className="px-3 py-2 rounded-xl surface-card border border-theme text-xs focus-accent"
              />
            </label>
          </div>
        )}

        {/* Module management & Editable Lesson Outline */}
        {draftLessons.length > 0 && (
          <div className="flex flex-col gap-3 pt-2 border-t border-theme">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold">
                  {draftLessons.length} Lessons · {moduleNames.length} Modules
                </span>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-accent-soft text-accent">
                  {sourceBadge}
                </span>
                {draftObjectives.length > 0 && (
                  <span className="text-[11px] text-muted">
                    · {draftObjectives.length} objectives generated
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={customModuleInput}
                  onChange={(e) => setCustomModuleInput(e.target.value)}
                  placeholder="New module name..."
                  className="px-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs w-44 focus-accent"
                />
                <button
                  type="button"
                  onClick={handleAddCustomModule}
                  className="px-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs font-semibold hover:opacity-85"
                >
                  Add Module
                </button>
              </div>
            </div>

            {/* Quick Module Rename chips */}
            <div className="flex flex-wrap gap-1.5">
              {moduleNames.map((mod) =>
                renameTarget === mod ? (
                  <div key={mod} className="flex items-center gap-1 bg-accent-soft px-2 py-1 rounded-xl">
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleCommitRenameModule(mod)}
                      className="text-xs px-2 py-0.5 rounded bg-white/70 dark:bg-black/30 focus:outline-none w-40"
                    />
                    <button
                      type="button"
                      onClick={() => handleCommitRenameModule(mod)}
                      className="p-0.5 text-accent"
                      aria-label="Save module name"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => {
                      setRenameTarget(mod);
                      setRenameValue(mod);
                    }}
                    title="Click to rename module"
                    className="text-[11px] font-medium px-2.5 py-1 rounded-xl surface-elevated border border-theme hover:border-accent transition"
                  >
                    {mod}
                  </button>
                )
              )}
            </div>

            <div className="max-h-96 overflow-y-auto flex flex-col gap-2 pr-1">
              {draftLessons.map((l, idx) => (
                <div
                  key={l.id}
                  className="rounded-2xl surface-elevated border border-theme p-3 flex flex-col sm:flex-row sm:items-center gap-2.5"
                >
                  <span className="text-[11px] font-mono font-semibold text-accent w-16 shrink-0 tabular-nums">
                    {formatTime(l.startSec)}
                  </span>
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                    <input
                      type="text"
                      value={l.title}
                      onChange={(e) => updateDraftField(idx, { title: e.target.value })}
                      className="px-2.5 py-1.5 rounded-xl surface-card border border-theme text-xs font-semibold focus-accent"
                    />
                    <input
                      type="text"
                      value={l.module}
                      onChange={(e) => updateDraftField(idx, { module: e.target.value })}
                      className="px-2.5 py-1.5 rounded-xl surface-card border border-theme text-xs text-muted focus-accent"
                    />
                  </div>
                  {l.durationSec ? (
                    <span className="text-[10px] font-mono text-muted shrink-0 tabular-nums">
                      ~{formatHumanDuration(l.durationSec)}
                    </span>
                  ) : null}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveDraft(idx, -1)}
                      disabled={idx === 0}
                      className="p-1.5 rounded-lg surface-card border border-theme disabled:opacity-35"
                      aria-label="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveDraft(idx, 1)}
                      disabled={idx === draftLessons.length - 1}
                      className="p-1.5 rounded-lg surface-card border border-theme disabled:opacity-35"
                      aria-label="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftLessons((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded-lg text-muted hover:text-rose-500 transition"
                      aria-label="Remove lesson"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {formError && (
          <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs font-medium text-rose-600 dark:text-rose-400">
            {formError}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleSaveCourse}
            className="px-6 py-2.5 rounded-2xl bg-accent text-sm font-semibold flex items-center gap-2"
          >
            <Check className="w-4 h-4" />
            <span>Create Course</span>
          </button>
        </div>
      </section>
    </main>
  );
}
