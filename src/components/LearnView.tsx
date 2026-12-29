import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Headphones,
  Info,
  ListVideo,
  NotebookPen,
  PanelRight,
  Pencil,
  Plus,
  SkipBack,
  SkipForward,
  Target,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  Course,
  Lesson,
  LessonNote,
  Preferences,
  SoundscapeType,
  WorkspaceTab,
} from '../types';
import {
  buildLesson,
  buildLessonMarkdown,
  downloadTextFile,
  formatTime,
  getCourseProgress,
  getExactResumeTime,
  getLessonBounds,
  isSafeHttpUrl,
  makeSafeId,
  parseTimestampToken,
} from '../lib/utils';
import { CurriculumPanel } from './CurriculumPanel';
import { ObjectivesPanel } from './ObjectivesPanel';

declare global {
  interface Window {
    YT?: {
      Player: new (
        id: string,
        opts: {
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: () => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState: { PLAYING: number; ENDED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  getCurrentTime?: () => number;
  getDuration?: () => number;
  seekTo?: (sec: number, allowSeekAhead: boolean) => void;
  playVideo?: () => void;
  pauseVideo?: () => void;
  setPlaybackRate?: (rate: number) => void;
  setPlaybackQuality?: (q: string) => void;
  destroy?: () => void;
}

interface LearnViewProps {
  course: Course;
  activeLessonId: string;
  prefs: Preferences;
  focusMode: boolean;
  canUndo: boolean;
  pendingSeekSec: number | null;
  onClearPendingSeek: () => void;
  onSelectLesson: (lessonId: string) => void;
  onUpdateCourse: (course: Course, recordUndo?: boolean) => void;
  onUndo: () => void;
  onUpdatePrefs: (patch: Partial<Preferences>) => void;
  onRecordStudyTick: (seconds: number, lessonId: string) => void;
  onLessonCompleted: (course: Course, lesson: Lesson) => void;
  onNotify: (msg: string, variant?: 'info' | 'success' | 'warn' | 'error') => void;
  onCheckCelebration: (course: Course) => void;
  onOpenNotesHub: () => void;
}

function FormattedDescription({
  text,
  onSeek,
}: {
  text: string;
  onSeek: (sec: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!text.trim()) {
    return <p className="text-xs text-muted">No YouTube description was available for this video.</p>;
  }
  const lines = text.split(/\r?\n/);
  const shouldClamp = lines.length > 8 || text.length > 520;
  const visible = expanded || !shouldClamp ? text : `${text.slice(0, 520).trim()}…`;

  const renderLine = (line: string, lineIdx: number) => {
    const tokenRe = /(https?:\/\/[^\s)]+|\b\d{1,2}:\d{2}(?::\d{2})?\b)/g;
    const parts = line.split(tokenRe);
    return (
      <p key={lineIdx} className="min-h-[0.7rem]">
        {parts.map((part, idx) => {
          if (/^https?:\/\//i.test(part) && isSafeHttpUrl(part)) {
            return (
              <a
                key={idx}
                href={part}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent hover:underline break-all"
              >
                {part}
              </a>
            );
          }
          if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(part)) {
            const sec = parseTimestampToken(part);
            if (sec !== null) {
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSeek(sec)}
                  className="font-mono text-accent hover:underline font-semibold"
                >
                  {part}
                </button>
              );
            }
          }
          return <span key={idx}>{part}</span>;
        })}
      </p>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="text-xs leading-relaxed text-primary/90 flex flex-col gap-1 whitespace-pre-wrap break-words">
        {visible.split(/\r?\n/).map(renderLine)}
      </div>
      {shouldClamp && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="self-start text-xs font-semibold text-accent flex items-center gap-1 hover:underline"
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{expanded ? 'Show less' : 'Show full description'}</span>
        </button>
      )}
    </div>
  );
}

export function LearnView({
  course,
  activeLessonId,
  prefs,
  focusMode,
  canUndo,
  pendingSeekSec,
  onClearPendingSeek,
  onSelectLesson,
  onUpdateCourse,
  onUndo,
  onUpdatePrefs,
  onRecordStudyTick,
  onLessonCompleted,
  onNotify,
  onCheckCelebration,
  onOpenNotesHub,
}: LearnViewProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() =>
    typeof window !== 'undefined' && window.innerWidth < 1024 ? 'chapters' : 'notes'
  );
  const [focusCurriculumOpen, setFocusCurriculumOpen] = useState(true);
  const [liveSec, setLiveSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Notes state
  const [noteInput, setNoteInput] = useState('');
  const [noteIsKey, setNoteIsKey] = useState(false);

  // Resource state
  const [resTitle, setResTitle] = useState('');
  const [resUrl, setResUrl] = useState('');

  // Editor state
  const [edTitle, setEdTitle] = useState('');
  const [edTime, setEdTime] = useState('0:00');
  const [edModule, setEdModule] = useState('');
  const [edDesc, setEdDesc] = useState('');
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [newLessonTime, setNewLessonTime] = useState('');

  // Ambient Soundscape Web Audio refs
  const [soundType, setSoundType] = useState<SoundscapeType>(prefs.soundscapeType || 'off');
  const [soundMuted, setSoundMuted] = useState(false);
  const [audioHint, setAudioHint] = useState('');
  const [videoCollapsed, setVideoCollapsed] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const noiseRef = useRef<AudioBufferSourceNode | null>(null);
  const oscsRef = useRef<OscillatorNode[]>([]);

  // YouTube Player refs
  const playerMountRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const isPlayingRef = useRef(false);
  const courseRef = useRef(course);
  const activeLessonIdRef = useRef(activeLessonId);
  const prefsRef = useRef(prefs);
  const lastSavedPosRef = useRef(0);
  const playSecAccumRef = useRef(0);

  courseRef.current = course;
  activeLessonIdRef.current = activeLessonId;
  prefsRef.current = prefs;
  isPlayingRef.current = isPlaying;

  const lessonIdx = Math.max(
    0,
    course.lessons.findIndex((l) => l.id === activeLessonId)
  );
  const lesson = course.lessons[lessonIdx] || course.lessons[0];
  const prevLesson = lessonIdx > 0 ? course.lessons[lessonIdx - 1] : null;
  const nextLesson = lessonIdx < course.lessons.length - 1 ? course.lessons[lessonIdx + 1] : null;
  const bounds = getLessonBounds(course, lessonIdx);
  const courseProgress = getCourseProgress(course);
  const lessonPct = Math.max(
    0,
    Math.min(100, Math.round(((Math.max(bounds.start, liveSec) - bounds.start) / bounds.duration) * 100))
  );

  // Sync editor fields when switching lessons
  useEffect(() => {
    if (!lesson) return;
    setEdTitle(lesson.title);
    setEdTime(formatTime(lesson.startSec));
    setEdModule(lesson.module);
    setEdDesc(lesson.description);
  }, [lesson]);

  // Ambient Soundscape controls
  const stopSoundscape = useCallback(() => {
    if (noiseRef.current) {
      try {
        noiseRef.current.stop();
        noiseRef.current.disconnect();
      } catch {
        // ignore
      }
      noiseRef.current = null;
    }
    oscsRef.current.forEach((o) => {
      try {
        o.stop();
        o.disconnect();
      } catch {
        // ignore
      }
    });
    oscsRef.current = [];
  }, []);

  const startSoundscape = useCallback(
    (type: SoundscapeType, vol: number, muted: boolean) => {
      stopSoundscape();
      if (type === 'off') return;
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AC();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(() => setAudioHint(''))
          .catch(() =>
            setAudioHint('Tap again to enable audio on this mobile browser.')
          );
      } else {
        setAudioHint('');
      }
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(muted ? 0 : (vol / 100) * 0.22, ctx.currentTime);
      gain.connect(ctx.destination);
      gainRef.current = gain;

      if (type === 'rain' || type === 'brown') {
        const buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < data.length; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + (type === 'brown' ? 0.02 : 0.04) * white) / (type === 'brown' ? 1.02 : 1.04);
          data[i] = lastOut * (type === 'brown' ? 2.4 : 1.6);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = type === 'rain' ? 1100 : 420;
        src.connect(filter);
        filter.connect(gain);
        src.start();
        noiseRef.current = src;
      } else {
        const freqs = [110, 164.81];
        oscsRef.current = freqs.map((f) => {
          const o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.value = f;
          const og = ctx.createGain();
          og.gain.value = 0.28;
          o.connect(og);
          og.connect(gain);
          o.start();
          return o;
        });
      }
    },
    [stopSoundscape]
  );

  // Mobile Web Audio gesture resume & lock-screen visibility note
  useEffect(() => {
    const resumeOnGesture = () => {
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended' && soundType !== 'off') {
        void audioCtxRef.current.resume().then(() => setAudioHint('')).catch(() => {});
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && soundType !== 'off') {
        if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
          setAudioHint('Audio paused in background. Tap screen or sound control to resume.');
        }
      }
    };
    window.addEventListener('pointerdown', resumeOnGesture, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointerdown', resumeOnGesture);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [soundType]);

  useEffect(() => {
    return () => {
      stopSoundscape();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [stopSoundscape]);

  // Seek helper
  const seekTo = useCallback((sec: number, autoPlay = true) => {
    const safeSec = Math.max(0, Math.floor(sec));
    setLiveSec(safeSec);
    if (ytReadyRef.current && ytPlayerRef.current?.seekTo) {
      ytPlayerRef.current.seekTo(safeSec, true);
      if (autoPlay && ytPlayerRef.current.playVideo) ytPlayerRef.current.playVideo();
    }
  }, []);

  // Honor pending seek from external jump
  useEffect(() => {
    if (pendingSeekSec !== null) {
      seekTo(pendingSeekSec, true);
      onClearPendingSeek();
    }
  }, [pendingSeekSec, seekTo, onClearPendingSeek]);

  // Mount YouTube IFrame player respecting engine, subtitles, speed, quality, resume
  const playerDomain =
    prefs.defaultEngine === 'standard' ? 'https://www.youtube.com' : 'https://www.youtube-nocookie.com';
  const startSec = prefs.resumePlayback ? getExactResumeTime(course, lesson) : lesson?.startSec || 0;

  useEffect(() => {
    if (!playerMountRef.current) return;
    const container = playerMountRef.current;
    container.innerHTML = '';
    ytReadyRef.current = false;
    setLiveSec(startSec);

    const iframeId = `yt-player-${course.videoId}`;
    const iframe = document.createElement('iframe');
    iframe.id = iframeId;
    iframe.className = 'w-full h-full border-0';
    iframe.allow =
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    const params = new URLSearchParams({
      enablejsapi: '1',
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      start: String(Math.max(0, Math.floor(startSec))),
      origin: window.location.origin,
    });
    if (prefs.showSubtitles) params.set('cc_load_policy', '1');
    iframe.src = `${playerDomain}/embed/${encodeURIComponent(course.videoId)}?${params.toString()}`;
    container.appendChild(iframe);

    const initApiPlayer = () => {
      if (!window.YT?.Player) return;
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      ytPlayerRef.current = new window.YT.Player(iframeId, {
        events: {
          onReady: (e) => {
            ytReadyRef.current = true;
            try {
              if (prefsRef.current.playbackRate !== 1) {
                e.target.setPlaybackRate?.(prefsRef.current.playbackRate);
              }
              if (prefsRef.current.defaultQuality !== 'auto') {
                e.target.setPlaybackQuality?.(prefsRef.current.defaultQuality);
              }
            } catch {
              // ignore
            }
          },
          onStateChange: (e) => {
            const playing = e.data === window.YT?.PlayerState.PLAYING;
            setIsPlaying(playing);
            isPlayingRef.current = playing;

            if (e.data === window.YT?.PlayerState.ENDED && prefsRef.current.autoTrack) {
              const cur = courseRef.current;
              const lid = activeLessonIdRef.current;
              const target = cur.lessons.find((l) => l.id === lid);
              if (target && !target.completed) {
                const updated: Course = {
                  ...cur,
                  lessons: cur.lessons.map((l) => (l.id === lid ? { ...l, completed: true } : l)),
                };
                onUpdateCourse(updated, false);
                onLessonCompleted(updated, target);
                onCheckCelebration(updated);
              }
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      initApiPlayer();
    } else {
      const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!existingScript) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
      }
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevReady?.();
        initApiPlayer();
      };
    }

    return () => {
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
      ytReadyRef.current = false;
      isPlayingRef.current = false;
    };
    // Intentionally re-mount only on course video / player engine / subtitle toggle change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course.videoId, playerDomain, prefs.showSubtitles]);

  // Real playback polling: position saving, active study tracking, auto-complete lesson end
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!ytReadyRef.current || !ytPlayerRef.current?.getCurrentTime) return;
      if (!isPlayingRef.current) return;
      let t = 0;
      try {
        t = Math.floor(ytPlayerRef.current.getCurrentTime() || 0);
      } catch {
        return;
      }
      setLiveSec(t);

      // Accumulate real active study seconds
      if (prefsRef.current.progressTracking) {
        playSecAccumRef.current += 2;
        if (playSecAccumRef.current >= 10) {
          const secs = playSecAccumRef.current;
          playSecAccumRef.current = 0;
          onRecordStudyTick(secs, activeLessonIdRef.current);
        }
      }

      // Periodically save playback position if enabled
      if (prefsRef.current.rememberPosition && Math.abs(t - lastSavedPosRef.current) >= 12) {
        lastSavedPosRef.current = t;
        const cur = courseRef.current;
        onUpdateCourse({ ...cur, lastPositionSec: t, lastAccessedAt: Date.now() }, false);
      }

      // Check lesson end boundary for autoTrack / autoNext
      const cur = courseRef.current;
      const idx = cur.lessons.findIndex((l) => l.id === activeLessonIdRef.current);
      if (idx >= 0 && idx < cur.lessons.length - 1) {
        const b = getLessonBounds(cur, idx);
        if (t >= b.end - 1) {
          const finished = cur.lessons[idx];
          if (prefsRef.current.autoTrack && !finished.completed) {
            const updated: Course = {
              ...cur,
              lessons: cur.lessons.map((l) => (l.id === finished.id ? { ...l, completed: true } : l)),
            };
            onUpdateCourse(updated, false);
            onLessonCompleted(updated, finished);
            onCheckCelebration(updated);
          }
          if (prefsRef.current.autoNext) {
            onSelectLesson(cur.lessons[idx + 1].id);
          }
        }
      }
    }, 2000);

    return () => {
      window.clearInterval(interval);
      if (playSecAccumRef.current > 0 && prefsRef.current.progressTracking) {
        onRecordStudyTick(playSecAccumRef.current, activeLessonIdRef.current);
        playSecAccumRef.current = 0;
      }
    };
  }, [onCheckCelebration, onLessonCompleted, onRecordStudyTick, onSelectLesson, onUpdateCourse]);

  // Keep playback rate synced when changed in Settings
  useEffect(() => {
    if (ytReadyRef.current && ytPlayerRef.current?.setPlaybackRate) {
      try {
        ytPlayerRef.current.setPlaybackRate(prefs.playbackRate);
      } catch {
        // ignore
      }
    }
  }, [prefs.playbackRate]);

  // Keyboard shortcuts (Space, J/L/Arrows, M)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === ' ' && ytReadyRef.current) {
        e.preventDefault();
        if (isPlayingRef.current) ytPlayerRef.current?.pauseVideo?.();
        else ytPlayerRef.current?.playVideo?.();
      } else if (e.key.toLowerCase() === 'j' || e.key === 'ArrowLeft') {
        seekTo(liveSec - prefsRef.current.skipSeconds, false);
      } else if (e.key.toLowerCase() === 'l' || e.key === 'ArrowRight') {
        seekTo(liveSec + prefsRef.current.skipSeconds, false);
      } else if (e.key.toLowerCase() === 'm') {
        toggleLessonComplete(lesson.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveSec, lesson?.id, seekTo]);

  const toggleLessonComplete = (lessonId: string) => {
    const target = course.lessons.find((l) => l.id === lessonId);
    if (!target) return;
    const markingDone = !target.completed;
    const updated: Course = {
      ...course,
      lessons: course.lessons.map((l) => (l.id === lessonId ? { ...l, completed: markingDone } : l)),
    };
    onUpdateCourse(updated, false);
    if (markingDone) {
      onLessonCompleted(updated, target);
      onCheckCelebration(updated);
    }
  };

  const toggleBookmark = () => {
    const updated: Course = {
      ...course,
      lessons: course.lessons.map((l) => (l.id === lesson.id ? { ...l, bookmarked: !l.bookmarked } : l)),
    };
    onUpdateCourse(updated, false);
  };

  const handleAddNote = () => {
    const text = noteInput.trim();
    if (!text) return;
    const sec = prefs.defaultNoteBehavior === 'freeform' ? lesson.startSec : liveSec || lesson.startSec;
    const newNote: LessonNote = {
      id: makeSafeId('n'),
      sec,
      text,
      tags: [],
      isKey: noteIsKey,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const updated: Course = {
      ...course,
      lessons: course.lessons.map((l) =>
        l.id === lesson.id ? { ...l, notes: [...l.notes, newNote].sort((a, b) => a.sec - b.sec) } : l
      ),
    };
    onUpdateCourse(updated, false);
    setNoteInput('');
    setNoteIsKey(false);
    onNotify('Note saved.', 'success');
  };

  const handleDeleteNote = (noteId: string) => {
    const updated: Course = {
      ...course,
      lessons: course.lessons.map((l) =>
        l.id === lesson.id ? { ...l, notes: l.notes.filter((n) => n.id !== noteId) } : l
      ),
    };
    onUpdateCourse(updated, false);
  };

  const handleAddResource = () => {
    if (!isSafeHttpUrl(resUrl)) {
      onNotify('Enter a valid https:// or http:// URL.', 'warn');
      return;
    }
    const updated: Course = {
      ...course,
      lessons: course.lessons.map((l) =>
        l.id === lesson.id
          ? { ...l, resources: [...l.resources, { title: resTitle.trim() || 'Resource Link', url: resUrl.trim() }] }
          : l
      ),
    };
    onUpdateCourse(updated, false);
    setResTitle('');
    setResUrl('');
  };

  const handleSaveLessonEdit = () => {
    const sec = parseTimestampToken(edTime);
    if (sec === null || !edTitle.trim()) {
      onNotify('Enter a valid start timestamp and lesson title.', 'warn');
      return;
    }
    const updated: Course = {
      ...course,
      lessons: course.lessons
        .map((l) =>
          l.id === lesson.id
            ? { ...l, title: edTitle.trim(), startSec: sec, module: edModule.trim() || l.module, description: edDesc.trim() }
            : l
        )
        .sort((a, b) => a.startSec - b.startSec),
    };
    onUpdateCourse(updated, true);
    onNotify('Lesson updated.', 'success');
  };

  const handleAddNewLesson = () => {
    const sec = parseTimestampToken(newLessonTime);
    if (sec === null || !newLessonTitle.trim()) {
      onNotify('Provide a start timestamp and title for the new lesson.', 'warn');
      return;
    }
    const added = buildLesson(makeSafeId('l'), edModule.trim() || lesson.module, newLessonTitle.trim(), sec);
    const updated: Course = {
      ...course,
      lessons: [...course.lessons, added].sort((a, b) => a.startSec - b.startSec),
    };
    onUpdateCourse(updated, true);
    setNewLessonTitle('');
    setNewLessonTime('');
    onNotify('Added lesson.', 'success');
  };

  const handleDeleteCurrentLesson = () => {
    if (course.lessons.length <= 1) {
      onNotify('A course needs at least one lesson.', 'warn');
      return;
    }
    const remaining = course.lessons.filter((l) => l.id !== lesson.id);
    onUpdateCourse({ ...course, lessons: remaining, lastLessonId: remaining[0].id }, true);
    onSelectLesson(remaining[0].id);
    onNotify('Lesson removed.', 'info');
  };

  const tabs: Array<{ id: WorkspaceTab; label: string; icon: typeof ListVideo; mobileOnly?: boolean; hidden?: boolean }> = [
    { id: 'chapters', label: 'Chapters', icon: ListVideo, mobileOnly: true },
    { id: 'notes', label: 'Notes', icon: NotebookPen },
    { id: 'objectives', label: 'Objectives', icon: Target, hidden: !prefs.showObjectives },
    { id: 'info', label: 'Course Info', icon: Info },
    { id: 'editor', label: 'Edit', icon: Pencil },
  ];

  const showCurriculumAside = !focusMode || focusCurriculumOpen;

  return (
    <div className="page-enter flex-1 flex flex-col lg:flex-row min-h-0 max-w-[1600px] w-full mx-auto">
      {/* Main Video + Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col gap-4 p-4 sm:p-5">
        {/* Video Stage with Dynamic Video-Reactive Halo (collapsible on mobile while taking notes) */}
        <div className="mobile-sticky-player">
          <div className={videoCollapsed ? 'hidden lg:block relative' : 'relative'}>
            <div className="player-halo" />
            <div className="player-aspect relative z-10 border border-white/10">
              <div ref={playerMountRef} className="player-fill" />
            </div>
          </div>
          <div className="lg:hidden mt-1.5 flex items-center justify-end">
            <button
              type="button"
              onClick={() => setVideoCollapsed((v) => !v)}
              className="px-3 py-1 rounded-full surface-card border border-theme text-[11px] font-semibold text-muted flex items-center gap-1"
            >
              {videoCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              <span>{videoCollapsed ? 'Show Video' : 'Collapse Video'}</span>
            </button>
          </div>
        </div>

        {/* Focused Lesson & Playback Bar */}
        <div className="rounded-2xl surface-card border px-4 py-3 flex flex-col gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-muted truncate">
                {lesson.module} · Lesson {lessonIdx + 1} of {course.lessons.length}
              </div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight truncate">{lesson.title}</h2>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => prevLesson && (onSelectLesson(prevLesson.id), seekTo(prevLesson.startSec))}
                disabled={!prevLesson}
                className="p-2 rounded-xl surface-elevated border border-theme disabled:opacity-35"
                title="Previous lesson"
                aria-label="Previous lesson"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => seekTo(liveSec - prefs.skipSeconds, false)}
                className="p-2 rounded-xl surface-elevated border border-theme"
                title={`Back ${prefs.skipSeconds}s`}
                aria-label={`Back ${prefs.skipSeconds} seconds`}
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => seekTo(liveSec + prefs.skipSeconds, false)}
                className="p-2 rounded-xl surface-elevated border border-theme"
                title={`Forward ${prefs.skipSeconds}s`}
                aria-label={`Forward ${prefs.skipSeconds} seconds`}
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nextLesson && (onSelectLesson(nextLesson.id), seekTo(nextLesson.startSec))}
                disabled={!nextLesson}
                className="p-2 rounded-xl surface-elevated border border-theme disabled:opacity-35"
                title="Next lesson"
                aria-label="Next lesson"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleBookmark}
                className={`p-2 rounded-xl border transition ${
                  lesson.bookmarked ? 'bg-amber-500/15 border-amber-500/40 text-amber-500' : 'surface-elevated border-theme text-muted'
                }`}
                title="Bookmark lesson"
                aria-label="Bookmark lesson"
              >
                <Bookmark className={`w-3.5 h-3.5 ${lesson.bookmarked ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => toggleLessonComplete(lesson.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                  lesson.completed ? 'bg-emerald-600 text-white' : 'bg-accent'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{lesson.completed ? 'Completed' : 'Mark Complete'}</span>
              </button>
              {focusMode && (
                <button
                  type="button"
                  onClick={() => setFocusCurriculumOpen((v) => !v)}
                  className="p-2 rounded-xl surface-elevated border border-theme text-muted"
                  title="Toggle lessons drawer"
                  aria-label="Toggle lessons drawer"
                >
                  <PanelRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Slim lesson + course progress */}
          <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-muted">
            <span className="shrink-0">{formatTime(liveSec)}</span>
            <div className="flex-1 h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div className="h-full bg-accent rounded-full transition-all duration-300" style={{ width: `${lessonPct}%` }} />
            </div>
            <span className="shrink-0">Course {courseProgress.pct}%</span>
          </div>
        </div>

        {/* Workspace Tabs Card */}
        <section className="rounded-3xl surface-card border overflow-hidden flex flex-col">
          <div className="px-3 pt-2.5 border-b border-theme flex items-center justify-between gap-2 overflow-x-auto">
            <div className="flex items-center gap-1">
              {tabs
                .filter((t) => !t.hidden)
                .map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`px-3.5 py-2 rounded-t-xl text-xs font-semibold flex items-center gap-1.5 transition border-b-2 whitespace-nowrap ${
                        t.mobileOnly ? 'lg:hidden' : ''
                      } ${
                        active
                          ? 'border-accent text-accent'
                          : 'border-transparent text-muted hover:text-primary'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
            </div>

            {/* Subtle Ambient Soundscape Picker */}
            <div className="flex items-center gap-1.5 pb-1.5 shrink-0">
              <Headphones className="w-3.5 h-3.5 text-muted" />
              <select
                value={soundType}
                onChange={(e) => {
                  const next = e.target.value as SoundscapeType;
                  setSoundType(next);
                  if (next === 'off') setAudioHint('');
                  onUpdatePrefs({ soundscapeType: next });
                  startSoundscape(next, prefs.soundscapeVolume, soundMuted);
                }}
                aria-label="Ambient soundscape"
                className="text-[11px] bg-transparent font-medium text-muted focus:outline-none cursor-pointer"
              >
                <option value="off">Sound: Off</option>
                <option value="rain">Rain</option>
                <option value="brown">Brown Noise</option>
                <option value="drone">Warm Drone</option>
              </select>
              {soundType !== 'off' && (
                <button
                  type="button"
                  onClick={() => {
                    const m = !soundMuted;
                    setSoundMuted(m);
                    if (gainRef.current && audioCtxRef.current) {
                      gainRef.current.gain.setValueAtTime(
                        m ? 0 : (prefs.soundscapeVolume / 100) * 0.22,
                        audioCtxRef.current.currentTime
                      );
                    }
                  }}
                  className="p-1 text-muted hover:text-primary"
                  aria-label="Mute soundscape"
                >
                  {soundMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </div>

          {audioHint && (
            <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 text-[11px] font-medium text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
              <span>{audioHint}</span>
              <button
                type="button"
                onClick={() => {
                  setAudioHint('');
                  if (audioCtxRef.current?.state === 'suspended') {
                    void audioCtxRef.current.resume().catch(() => {});
                  }
                }}
                className="text-[11px] font-semibold underline shrink-0"
              >
                Resume
              </button>
            </div>
          )}

          <div className="p-4 sm:p-5">
            {activeTab === 'chapters' && (
              <div className="lg:hidden">
                <CurriculumPanel
                  course={course}
                  activeLessonId={lesson.id}
                  onSelectLesson={(lid, shouldSeek) => {
                    onSelectLesson(lid);
                    const target = course.lessons.find((x) => x.id === lid);
                    if (target && shouldSeek) seekTo(target.startSec);
                  }}
                  onToggleComplete={toggleLessonComplete}
                  compact
                />
              </div>
            )}

            {activeTab === 'notes' && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-muted">
                    Notes for “{lesson.title}”
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onOpenNotesHub}
                      className="text-xs font-semibold text-accent hover:underline flex items-center gap-1"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Open Full Notepad</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          `${lesson.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.md`,
                          buildLessonMarkdown(course, lesson),
                          'text/markdown'
                        )
                      }
                      className="p-1.5 rounded-lg surface-elevated border border-theme text-muted hover:text-primary"
                      title="Export lesson notes"
                      aria-label="Export lesson notes"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddNote()}
                    placeholder={
                      prefs.defaultNoteBehavior === 'freeform'
                        ? 'Write a quick note for this lesson...'
                        : `Capture a note at ${formatTime(liveSec || lesson.startSec)}...`
                    }
                    className="flex-1 px-4 py-2 rounded-2xl surface-elevated border border-theme text-xs sm:text-sm focus-accent"
                  />
                  <button
                    type="button"
                    onClick={() => setNoteIsKey((v) => !v)}
                    className={`px-3 py-2 rounded-2xl border text-xs font-semibold transition ${
                      noteIsKey ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-400' : 'surface-elevated border-theme text-muted'
                    }`}
                  >
                    Key
                  </button>
                  <button
                    type="button"
                    onClick={handleAddNote}
                    className="px-4 py-2 rounded-2xl bg-accent text-xs font-semibold whitespace-nowrap"
                  >
                    Add Note
                  </button>
                </div>

                {lesson.notes.length === 0 ? (
                  <p className="text-xs text-muted py-4 text-center">
                    No lesson notes yet. Press Enter to save a timestamped note while watching.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {lesson.notes.map((n) => (
                      <div
                        key={n.id}
                        className="rounded-2xl surface-elevated border border-theme p-3 flex items-start gap-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => seekTo(n.sec)}
                          className="text-[11px] font-mono font-semibold text-accent hover:underline shrink-0 mt-0.5 tabular-nums"
                        >
                          {formatTime(n.sec)}
                        </button>
                        <p className="flex-1 text-xs leading-relaxed">
                          {n.isKey && <strong className="text-amber-600 dark:text-amber-400 mr-1">[Key]</strong>}
                          {n.text}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(n.id)}
                          className="p-1 text-muted hover:text-rose-500 shrink-0"
                          aria-label="Delete note"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'objectives' && (
              <ObjectivesPanel
                course={course}
                onUpdateObjectives={(next) => onUpdateCourse({ ...course, objectives: next }, false)}
                onJumpToLesson={(lid) => {
                  onSelectLesson(lid);
                  const target = course.lessons.find((l) => l.id === lid);
                  if (target) seekTo(target.startSec);
                }}
                onNotify={onNotify}
              />
            )}

            {activeTab === 'info' && (
              <div className="flex flex-col gap-5">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted mb-1.5">
                    Lesson Summary
                  </h3>
                  <p className="text-sm leading-relaxed">{lesson.description || 'No summary provided.'}</p>
                  {lesson.objective && (
                    <p className="text-xs text-muted mt-2">
                      <strong>Goal:</strong> {lesson.objective}
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-theme">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted mb-2">
                    Original Video Description
                  </h3>
                  <FormattedDescription text={course.description || ''} onSeek={(sec) => seekTo(sec)} />
                </div>

                <div className="pt-4 border-t border-theme flex flex-col gap-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted">Lesson Links</h3>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={resTitle}
                      onChange={(e) => setResTitle(e.target.value)}
                      placeholder="Link title"
                      className="sm:w-44 px-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs focus-accent"
                    />
                    <input
                      type="url"
                      value={resUrl}
                      onChange={(e) => setResUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 px-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs focus-accent"
                    />
                    <button
                      type="button"
                      onClick={handleAddResource}
                      className="px-3.5 py-1.5 rounded-xl bg-accent text-xs font-semibold"
                    >
                      Add Link
                    </button>
                  </div>
                  {lesson.resources.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {lesson.resources.map((r, i) => (
                        <a
                          key={i}
                          href={r.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs font-medium hover:border-accent"
                        >
                          <ExternalLink className="w-3 h-3 text-accent" />
                          <span>{r.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'editor' && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold">Edit Current Lesson</h3>
                  <div className="flex items-center gap-1.5">
                    {canUndo && (
                      <button
                        type="button"
                        onClick={onUndo}
                        className="px-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs font-semibold flex items-center gap-1"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        <span>Undo</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleDeleteCurrentLesson}
                      className="px-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs font-semibold text-rose-500 flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <label className="sm:col-span-6 flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-muted">Lesson Title</span>
                    <input
                      type="text"
                      value={edTitle}
                      onChange={(e) => setEdTitle(e.target.value)}
                      className="px-3 py-2 rounded-xl surface-elevated border border-theme text-xs focus-accent"
                    />
                  </label>
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-muted">Start Time</span>
                    <input
                      type="text"
                      value={edTime}
                      onChange={(e) => setEdTime(e.target.value)}
                      className="px-3 py-2 rounded-xl surface-elevated border border-theme text-xs font-mono focus-accent"
                    />
                  </label>
                  <label className="sm:col-span-4 flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-muted">Module</span>
                    <input
                      type="text"
                      value={edModule}
                      onChange={(e) => setEdModule(e.target.value)}
                      className="px-3 py-2 rounded-xl surface-elevated border border-theme text-xs focus-accent"
                    />
                  </label>
                  <label className="sm:col-span-12 flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-muted">Description</span>
                    <textarea
                      value={edDesc}
                      onChange={(e) => setEdDesc(e.target.value)}
                      rows={2}
                      className="px-3 py-2 rounded-xl surface-elevated border border-theme text-xs focus-accent"
                    />
                  </label>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveLessonEdit}
                    className="px-4 py-2 rounded-xl bg-accent text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Lesson</span>
                  </button>
                </div>

                <div className="pt-4 border-t border-theme flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newLessonTime}
                    onChange={(e) => setNewLessonTime(e.target.value)}
                    placeholder="Start (e.g. 12:30)"
                    className="sm:w-36 px-3 py-2 rounded-xl surface-elevated border border-theme text-xs font-mono focus-accent"
                  />
                  <input
                    type="text"
                    value={newLessonTitle}
                    onChange={(e) => setNewLessonTitle(e.target.value)}
                    placeholder="New lesson title..."
                    className="flex-1 px-3 py-2 rounded-xl surface-elevated border border-theme text-xs focus-accent"
                  />
                  <button
                    type="button"
                    onClick={handleAddNewLesson}
                    className="px-4 py-2 rounded-xl surface-elevated border border-theme text-xs font-semibold flex items-center gap-1.5 hover:border-accent"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Lesson</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Right Desktop Curriculum Glass Panel */}
      {showCurriculumAside && (
        <aside className="hidden lg:flex flex-col w-80 xl:w-96 shrink-0 border-l border-theme surface-sidebar sticky top-16 h-[calc(100vh-4rem)] overflow-hidden">
          <CurriculumPanel
            course={course}
            activeLessonId={lesson.id}
            onSelectLesson={(lid, shouldSeek) => {
              onSelectLesson(lid);
              const target = course.lessons.find((x) => x.id === lid);
              if (target && shouldSeek) seekTo(target.startSec);
            }}
            onToggleComplete={toggleLessonComplete}
          />
        </aside>
      )}
    </div>
  );
}
