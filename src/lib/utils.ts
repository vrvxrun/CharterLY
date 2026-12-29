import {
  AppNotification,
  Course,
  LearningObjective,
  Lesson,
  LessonNote,
  Preferences,
  RichNoteDoc,
  StudySession,
} from '../types';

export function getLocalDateKey(dateObj: Date = new Date()): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const u = new URL(String(url || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(rem).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatHumanDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return s > 0 ? `${s}s` : '—';
}

export function formatRelativeTime(ts: number): string {
  const diffMs = Math.max(0, Date.now() - (ts || Date.now()));
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function parseTimestampToken(token: string): number | null {
  const cleaned = String(token || '')
    .trim()
    .replace(/,/g, '.')
    .split('.')[0];
  if (!cleaned) return null;
  const parts = cleaned.split(':').map((n) => Number.parseInt(n, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    const [m, s] = parts;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  if (parts.length === 3) {
    const [h, m, s] = parts;
    if (m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }
  return null;
}

export function parseDurationInput(str: string): number | null {
  const cleaned = String(str || '').trim();
  if (!cleaned) return null;
  if (/^\d+$/.test(cleaned)) return Number.parseInt(cleaned, 10) * 60;
  return parseTimestampToken(cleaned);
}

export function extractYouTubeId(input: string): string | null {
  const val = String(input || '').trim();
  if (!val) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(val)) return val;
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtube\.com\/watch\?.+&v=)([a-zA-Z0-9_-]{11})/,
    /youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/live\/([a-zA-Z0-9_-]{11})/,
    /music\.youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = val.match(re);
    if (m && m[1]) return m[1];
  }
  return null;
}

export function buildLesson(
  id: string,
  moduleName: string,
  title: string,
  startSec: number,
  description?: string,
  objective?: string
): Lesson {
  return {
    id,
    module: moduleName || 'Module 1: Foundations',
    title,
    startSec: Math.max(0, Math.floor(startSec)),
    description: description || `Focused walkthrough of ${title}.`,
    objective: objective || `Understand and apply the core concepts of ${title}.`,
    completed: false,
    bookmarked: false,
    notes: [],
    resources: [],
    scratchpad: '',
  };
}

export function getCourseProgress(course: Course) {
  const total = course.lessons.length;
  const done = course.lessons.filter((l) => l.completed).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const status: 'not-started' | 'in-progress' | 'completed' =
    done === 0 ? 'not-started' : done === total ? 'completed' : 'in-progress';
  return { total, done, pct, status };
}

export function getObjectivesProgress(course: Course) {
  const list = Array.isArray(course.objectives) ? course.objectives : [];
  const total = list.length;
  const done = list.filter((o) => o.completed).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return { total, done, pct };
}

export function getLessonBounds(course: Course, idx: number) {
  const l = course.lessons[idx];
  const start = l ? l.startSec : 0;
  const next = course.lessons[idx + 1];
  const fallbackEnd = Math.max(start + 60, course.totalDurationSec || start + 300);
  const end = next ? Math.max(start + 1, next.startSec) : fallbackEnd;
  return { start, end, duration: Math.max(1, end - start) };
}

export function isCourseStalled(course: Course): boolean {
  if (course.archived) return false;
  const p = getCourseProgress(course);
  if (p.status === 'completed') return false;
  const daysSince = (Date.now() - (course.lastAccessedAt || Date.now())) / 86400000;
  return daysSince >= 3;
}

export function getExactResumeTime(course: Course, lesson: Lesson | null): number {
  if (!course || !lesson) return 0;
  const idx = course.lessons.findIndex((x) => x.id === lesson.id);
  if (idx === -1) return lesson.startSec;
  const bounds = getLessonBounds(course, idx);
  if (
    course.lastPositionSec &&
    course.lastPositionSec >= bounds.start &&
    course.lastPositionSec < bounds.end - 2
  ) {
    return course.lastPositionSec;
  }
  return lesson.startSec;
}

/**
 * Strict allowlist HTML sanitizer for the rich-text notepad editor.
 * Strips all scripts, styles, event handlers, links, and disallowed tags.
 */
const ALLOWED_NOTE_TAGS = new Set([
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'MARK',
  'H2',
  'H3',
  'UL',
  'OL',
  'LI',
  'P',
  'BR',
  'DIV',
]);

export function sanitizeNoteHtml(rawHtml: string): string {
  if (typeof window === 'undefined' || !rawHtml) return String(rawHtml || '').slice(0, 40000);
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(rawHtml), 'text/html');

  function cleanNode(node: Node): Node | null {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
      return null;
    }
    if (!ALLOWED_NOTE_TAGS.has(tag)) {
      const frag = document.createDocumentFragment();
      Array.from(el.childNodes).forEach((child) => {
        const cleaned = cleanNode(child);
        if (cleaned) frag.appendChild(cleaned);
      });
      return frag;
    }
    const cleanEl = document.createElement(tag.toLowerCase());
    Array.from(el.childNodes).forEach((child) => {
      const cleaned = cleanNode(child);
      if (cleaned) cleanEl.appendChild(cleaned);
    });
    return cleanEl;
  }

  const out = document.createElement('div');
  Array.from(doc.body.childNodes).forEach((child) => {
    const cleaned = cleanNode(child);
    if (cleaned) out.appendChild(cleaned);
  });
  return out.innerHTML.slice(0, 40000);
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  if (typeof window === 'undefined') return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const div = document.createElement('div');
  div.innerHTML = sanitizeNoteHtml(html);
  return (div.textContent || '').replace(/\s+/g, ' ').trim();
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildLessonMarkdown(course: Course, lesson: Lesson): string {
  const lines: string[] = [`# ${lesson.title}`, `Course: ${course.title}`, ''];
  if (lesson.objective) lines.push(`> Objective: ${lesson.objective}`, '');
  if (lesson.notes.length) {
    lines.push('## Timestamped Notes');
    lesson.notes.forEach((n) => {
      const tags = n.tags.length ? ` _(${n.tags.join(', ')})_` : '';
      lines.push(`- **[${formatTime(n.sec)}]**${n.isKey ? ' [Key Takeaway]' : ''} ${n.text}${tags}`);
    });
    lines.push('');
  }
  if (lesson.scratchpad.trim()) {
    lines.push('## Personal Notes', '', lesson.scratchpad.trim(), '');
  }
  return lines.join('\n');
}

export function buildCourseMarkdown(course: Course): string {
  const lines: string[] = [`# ${course.title}`, `Channel: ${course.channel}`, ''];
  course.lessons.forEach((l, i) => {
    if (!l.notes.length && !l.scratchpad.trim()) return;
    lines.push(`## ${i + 1}. ${l.title}`);
    l.notes.forEach((n) => {
      const tags = n.tags.length ? ` _(${n.tags.join(', ')})_` : '';
      lines.push(`- **[${formatTime(n.sec)}]**${n.isKey ? ' [Key Takeaway]' : ''} ${n.text}${tags}`);
    });
    if (l.scratchpad.trim()) lines.push('', l.scratchpad.trim());
    lines.push('');
  });
  return lines.join('\n');
}

export function buildWorkspaceMarkdown(courses: Course[], richNotes: RichNoteDoc[] = []): string {
  const sections = ['# Chapterly — All Study Notes', ''];
  if (richNotes.length > 0) {
    sections.push('## Notebook Entries', '');
    richNotes.forEach((n) => {
      sections.push(`### ${n.title || 'Untitled Note'}`, '', htmlToPlainText(n.html), '');
    });
  }
  courses.forEach((c) => {
    const hasNotes = c.lessons.some((l) => l.notes.length > 0 || l.scratchpad.trim().length > 0);
    if (!hasNotes) return;
    sections.push(buildCourseMarkdown(c), '---', '');
  });
  return sections.join('\n');
}

export function playChime() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    setTimeout(() => void ctx.close(), 500);
  } catch {
    // Ignore audio context blocks
  }
}

export function sanitizeCourseForFirestore(course: Course, ownerId: string) {
  const cleanLessons = course.lessons.slice(0, 200).map((l) => ({
    id: String(l.id).slice(0, 128),
    module: String(l.module || 'Module 1').slice(0, 160),
    title: String(l.title || 'Untitled Lesson').slice(0, 220),
    startSec: Math.max(0, Math.min(172800, Math.trunc(l.startSec || 0))),
    description: String(l.description || '').slice(0, 1500),
    objective: String(l.objective || '').slice(0, 800),
    anchorQuote: String(l.anchorQuote || '').slice(0, 300),
    sourceRef: String(l.sourceRef || '').slice(0, 120),
    completed: Boolean(l.completed),
    bookmarked: Boolean(l.bookmarked),
    notes: (Array.isArray(l.notes) ? l.notes : []).slice(0, 150).map((n: LessonNote) => ({
      id: String(n.id || makeSafeId('n')).slice(0, 128),
      sec: Math.max(0, Math.min(172800, Math.trunc(n.sec || 0))),
      text: String(n.text || '').slice(0, 2000),
      tags: (Array.isArray(n.tags) ? n.tags : []).slice(0, 10).map((t) => String(t).slice(0, 32)),
      isKey: Boolean(n.isKey),
      createdAt: Math.trunc(n.createdAt || Date.now()),
      updatedAt: Math.trunc(n.updatedAt || Date.now()),
    })),
    resources: (Array.isArray(l.resources) ? l.resources : [])
      .filter((r) => isSafeHttpUrl(r.url))
      .slice(0, 50)
      .map((r) => ({
        title: String(r.title || 'Link').slice(0, 160),
        url: String(r.url).slice(0, 2048),
      })),
    scratchpad: String(l.scratchpad || '').slice(0, 8000),
  }));

  const cleanObjectives = (Array.isArray(course.objectives) ? course.objectives : [])
    .slice(0, 40)
    .map((o: LearningObjective) => ({
      id: String(o.id || makeSafeId('obj')).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
      title: String(o.title || 'Learning Objective').slice(0, 160),
      description: String(o.description || '').slice(0, 600),
      understand: String(o.understand || '').slice(0, 400),
      outcome: String(o.outcome || '').slice(0, 400),
      module: String(o.module || '').slice(0, 160),
      lessonId: String(o.lessonId || '').slice(0, 128),
      completed: Boolean(o.completed),
    }));

  const validVideoId = /^[a-zA-Z0-9_-]{11}$/.test(course.videoId) ? course.videoId : 'rfscVS0vtbw';
  const validDue = /^\d{4}-\d{2}-\d{2}$/.test(course.dueDate || '') ? course.dueDate : '';
  return {
    ownerId,
    id: course.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
    videoId: validVideoId,
    title: String(course.title || 'Untitled Course').slice(0, 260),
    channel: String(course.channel || 'YouTube').slice(0, 160),
    description: String(course.description || '').slice(0, 12000),
    totalDurationSec: Math.max(0, Math.min(172800, Math.trunc(course.totalDurationSec || 0))),
    dueDate: validDue,
    paceNote: String(course.paceNote || 'Self-paced').slice(0, 120),
    archived: Boolean(course.archived),
    sourceMode: course.sourceMode || 'manual',
    createdAtMs: Math.max(0, Math.trunc(course.createdAtMs || course.lastAccessedAt || Date.now())),
    lastAccessedAt: Math.max(0, Math.trunc(course.lastAccessedAt || Date.now())),
    lastLessonId: String(course.lastLessonId || cleanLessons[0]?.id || '').slice(0, 128),
    lastPositionSec: Math.max(0, Math.min(172800, Math.trunc(course.lastPositionSec || 0))),
    objectives: cleanObjectives,
    lessons: cleanLessons,
  };
}

export function sanitizePreferencesForFirestore(prefs: Preferences, ownerId: string) {
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(prefs.lastStudyDate)
    ? prefs.lastStudyDate
    : getLocalDateKey();
  const validTime = /^\d{2}:\d{2}$/.test(prefs.reminderTime) ? prefs.reminderTime : '19:00';
  const validSkip = ([5, 10, 15].includes(prefs.skipSeconds) ? prefs.skipSeconds : 10) as 5 | 10 | 15;
  const validEngine = prefs.defaultEngine === 'standard' ? 'standard' : 'nocookie';
  return {
    ownerId,
    appearance: ['light', 'dark', 'system'].includes(prefs.appearance) ? prefs.appearance : 'system',
    dynamicTheme: Boolean(prefs.dynamicTheme),
    ambientOn: Boolean(prefs.ambientOn),
    accentIntensity: Math.max(40, Math.min(130, Math.trunc(prefs.accentIntensity ?? 95))),
    glassOpacity: Math.max(50, Math.min(96, Math.trunc(prefs.glassOpacity ?? 74))),
    blurIntensity: Math.max(8, Math.min(36, Math.trunc(prefs.blurIntensity ?? 20))),
    density: ['compact', 'comfortable', 'spacious'].includes(prefs.density) ? prefs.density : 'comfortable',
    animationsEnabled: Boolean(prefs.animationsEnabled),
    reducedMotion: Boolean(prefs.reducedMotion),
    defaultEngine: validEngine,
    playbackRate: Math.max(0.5, Math.min(3, Number(prefs.playbackRate) || 1)),
    defaultQuality: ['auto', 'hd1080', 'hd720', 'large'].includes(prefs.defaultQuality) ? prefs.defaultQuality : 'auto',
    autoNext: Boolean(prefs.autoNext),
    showSubtitles: Boolean(prefs.showSubtitles),
    resumePlayback: Boolean(prefs.resumePlayback),
    rememberPosition: Boolean(prefs.rememberPosition),
    skipSeconds: validSkip,
    defaultGenerationMode: prefs.defaultGenerationMode === 'manual' ? 'manual' : 'auto',
    autoTrack: Boolean(prefs.autoTrack),
    progressTracking: Boolean(prefs.progressTracking),
    showObjectives: Boolean(prefs.showObjectives),
    defaultNoteBehavior: prefs.defaultNoteBehavior === 'freeform' ? 'freeform' : 'timestamped',
    dailyGoalMinutes: Math.max(5, Math.min(480, Math.trunc(prefs.dailyGoalMinutes || 30))),
    reminderTime: validTime,
    notifCourseProgress: Boolean(prefs.notifCourseProgress),
    notifLessonComplete: Boolean(prefs.notifLessonComplete),
    notifStudyReminders: Boolean(prefs.notifStudyReminders),
    notifStreaks: Boolean(prefs.notifStreaks),
    notifGeneral: Boolean(prefs.notifGeneral),
    notifSound: Boolean(prefs.notifSound),
    notifFrequency: ['instant', 'digest', 'muted'].includes(prefs.notifFrequency) ? prefs.notifFrequency : 'instant',
    browserNotifEnabled: Boolean(prefs.browserNotifEnabled),
    soundscapeType: ['off', 'rain', 'brown', 'drone'].includes(prefs.soundscapeType) ? prefs.soundscapeType : 'off',
    soundscapeVolume: Math.max(0, Math.min(100, Math.trunc(prefs.soundscapeVolume ?? 25))),
    streakDays: Math.max(0, Math.min(10000, Math.trunc(prefs.streakDays || 0))),
    lastStudyDate: validDate,
    todayStudyMinutes: Math.max(0, Math.min(1440, Math.trunc(prefs.todayStudyMinutes || 0))),
    totalStudyMinutes: Math.max(0, Math.min(10000000, Math.trunc(prefs.totalStudyMinutes || 0))),
    activeCourseId: String(prefs.activeCourseId || '').slice(0, 128),
    activeLessonId: String(prefs.activeLessonId || '').slice(0, 128),
  };
}

export function validateImportedWorkspace(raw: unknown): {
  ok: boolean;
  courses?: Course[];
  preferences?: Partial<Preferences>;
  studySessions?: StudySession[];
  richNotes?: RichNoteDoc[];
  notifications?: AppNotification[];
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'File does not contain a valid JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.courses)) {
    return { ok: false, error: 'JSON backup must include a "courses" array.' };
  }
  if (obj.courses.length > 100) {
    return { ok: false, error: 'Backup exceeds the maximum of 100 courses.' };
  }

  const parsedCourses: Course[] = [];
  for (let i = 0; i < obj.courses.length; i++) {
    const c = obj.courses[i] as Record<string, unknown>;
    if (!c || typeof c !== 'object') continue;
    const videoId = extractYouTubeId(String(c.videoId || ''));
    if (!videoId) continue;
    const title = String(c.title || '').trim();
    if (!title || !Array.isArray(c.lessons) || c.lessons.length === 0) continue;

    const lessons: Lesson[] = [];
    for (let j = 0; j < c.lessons.length; j++) {
      const l = c.lessons[j] as Record<string, unknown>;
      if (!l || typeof l !== 'object') continue;
      const lt = String(l.title || '').trim();
      if (!lt) continue;
      const startSec = Math.max(0, Math.floor(Number(l.startSec) || 0));
      const notesRaw = Array.isArray(l.notes) ? l.notes : [];
      const notes: LessonNote[] = notesRaw
        .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === 'object' && String(n.text || '').trim()))
        .map((n) => ({
          id: String(n.id || makeSafeId('n')),
          sec: Math.max(0, Math.floor(Number(n.sec) || 0)),
          text: String(n.text).trim().slice(0, 4000),
          tags: Array.isArray(n.tags) ? n.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 10) : [],
          isKey: Boolean(n.isKey),
          createdAt: Number(n.createdAt) || Date.now(),
          updatedAt: Number(n.updatedAt) || Date.now(),
        }));
      const resRaw = Array.isArray(l.resources) ? l.resources : [];
      const resources = resRaw
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && isSafeHttpUrl(String(r.url || ''))))
        .map((r) => ({ title: String(r.title || 'Link').slice(0, 160), url: String(r.url).trim() }));

      lessons.push({
        id: String(l.id || makeSafeId(`l${j}`)).replace(/[^a-zA-Z0-9_-]/g, ''),
        module: String(l.module || 'Module 1: Foundations').slice(0, 160),
        title: lt.slice(0, 220),
        startSec,
        endSec: typeof l.endSec === 'number' ? l.endSec : null,
        durationSec: typeof l.durationSec === 'number' ? l.durationSec : null,
        endTimeVerified: Boolean(l.endTimeVerified),
        description: String(l.description || '').slice(0, 1500),
        objective: String(l.objective || '').slice(0, 800),
        anchorQuote: String(l.anchorQuote || '').slice(0, 300),
        sourceRef: String(l.sourceRef || '').slice(0, 120),
        completed: Boolean(l.completed),
        bookmarked: Boolean(l.bookmarked),
        notes,
        resources,
        scratchpad: String(l.scratchpad || '').slice(0, 8000),
      });
    }

    if (!lessons.length) continue;
    lessons.sort((a, b) => a.startSec - b.startSec);

    const objectives: LearningObjective[] = Array.isArray(c.objectives)
      ? (c.objectives as Record<string, unknown>[])
          .filter((o) => o && typeof o === 'object' && String(o.title || '').trim())
          .map((o, idx) => ({
            id: String(o.id || makeSafeId(`obj${idx}`)).replace(/[^a-zA-Z0-9_-]/g, ''),
            title: String(o.title).slice(0, 160),
            description: String(o.description || '').slice(0, 600),
            understand: String(o.understand || '').slice(0, 400),
            outcome: String(o.outcome || '').slice(0, 400),
            module: String(o.module || '').slice(0, 160),
            lessonId: String(o.lessonId || ''),
            completed: Boolean(o.completed),
          }))
      : [];

    parsedCourses.push({
      id: String(c.id || makeSafeId(`c${i}`)).replace(/[^a-zA-Z0-9_-]/g, ''),
      videoId,
      title: title.slice(0, 260),
      channel: String(c.channel || 'YouTube').slice(0, 160),
      description: String(c.description || '').slice(0, 12000),
      totalDurationSec: Math.max(0, Math.floor(Number(c.totalDurationSec) || 0)),
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(c.dueDate || '')) ? String(c.dueDate) : '',
      paceNote: String(c.paceNote || 'Self-paced').slice(0, 120),
      archived: Boolean(c.archived),
      sourceMode: ['chapters', 'transcript', 'syllabus', 'manual'].includes(String(c.sourceMode))
        ? (c.sourceMode as Course['sourceMode'])
        : 'manual',
      createdAtMs: Number(c.createdAtMs) || Number(c.lastAccessedAt) || Date.now(),
      lastAccessedAt: Number(c.lastAccessedAt) || Date.now(),
      lastLessonId: String(c.lastLessonId || lessons[0].id),
      lastPositionSec: Math.max(0, Math.floor(Number(c.lastPositionSec) || 0)),
      objectives,
      lessons,
    });
  }

  return {
    ok: true,
    courses: parsedCourses,
    preferences:
      obj.preferences && typeof obj.preferences === 'object'
        ? (obj.preferences as Partial<Preferences>)
        : undefined,
    studySessions: Array.isArray(obj.studySessions)
      ? (obj.studySessions as StudySession[]).filter(
          (s) => s && s.id && s.dateKey && s.durationSec >= 10 && s.source === 'youtube_player'
        )
      : undefined,
    richNotes: Array.isArray(obj.richNotes)
      ? (obj.richNotes as RichNoteDoc[]).filter((n) => n && n.id && typeof n.title === 'string')
      : undefined,
    notifications: Array.isArray(obj.notifications)
      ? (obj.notifications as AppNotification[]).filter((n) => n && n.id && typeof n.title === 'string')
      : undefined,
  };
}
