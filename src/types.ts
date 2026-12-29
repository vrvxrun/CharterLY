export type AppearanceMode = 'light' | 'dark' | 'system';
export type InterfaceDensity = 'compact' | 'comfortable' | 'spacious';
export type PlayerEngine = 'nocookie' | 'standard';
export type VideoQualityPref = 'auto' | 'hd1080' | 'hd720' | 'large';
export type SoundscapeType = 'off' | 'rain' | 'brown' | 'drone';
export type CourseSourceMode = 'chapters' | 'transcript' | 'syllabus' | 'manual';
export type DefaultGenerationMode = 'auto' | 'manual';
export type DefaultNoteBehavior = 'timestamped' | 'freeform';
export type NotificationFrequency = 'instant' | 'digest' | 'muted';
export type AppView =
  | 'dashboard'
  | 'courses'
  | 'in-progress'
  | 'completed'
  | 'create'
  | 'learn'
  | 'notes'
  | 'settings';
export type WorkspaceTab = 'chapters' | 'notes' | 'objectives' | 'info' | 'editor';
export type LessonFilter = 'all' | 'remaining' | 'completed' | 'bookmarked';
export type CurriculumMode = 'modules' | 'lessons';
export type SyncStatus = 'guest' | 'syncing' | 'synced' | 'offline' | 'error';

export interface LessonNote {
  id: string;
  sec: number;
  text: string;
  tags: string[];
  isKey: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface RichNoteDoc {
  id: string;
  title: string;
  html: string;
  courseId: string;
  lessonId: string;
  timestampSec: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface LessonResource {
  title: string;
  url: string;
}

export interface LearningObjective {
  id: string;
  title: string;
  description: string;
  understand: string;
  outcome: string;
  module: string;
  lessonId: string;
  completed: boolean;
}

export interface Lesson {
  id: string;
  module: string;
  title: string;
  startSec: number;
  endSec?: number | null;
  durationSec?: number | null;
  endTimeVerified?: boolean;
  description: string;
  objective: string;
  anchorQuote?: string;
  keyTopics?: string[];
  sourceRef?: string;
  completed: boolean;
  bookmarked: boolean;
  notes: LessonNote[];
  resources: LessonResource[];
  scratchpad: string;
}

export interface Course {
  id: string;
  videoId: string;
  title: string;
  channel: string;
  description: string;
  totalDurationSec: number;
  dueDate: string;
  paceNote: string;
  archived: boolean;
  sourceMode?: CourseSourceMode;
  createdAtMs: number;
  lastAccessedAt: number;
  lastLessonId: string;
  lastPositionSec: number;
  objectives: LearningObjective[];
  lessons: Lesson[];
}

export interface StudySession {
  id: string;
  courseId: string;
  lessonId: string;
  dateKey: string;
  durationSec: number;
  source: 'youtube_player';
  recordedAt: number;
}

export interface AppNotification {
  id: string;
  title: string;
  description: string;
  createdAt: number;
  read: boolean;
  category: 'progress' | 'lesson' | 'reminder' | 'streak' | 'general';
  courseId?: string;
  lessonId?: string;
}

export interface DynamicPalette {
  videoId: string;
  accent: string;
  accentHover: string;
  accentRgb: string;
  glowA: string;
  glowB: string;
  glowC: string;
  isDark: boolean;
}

export interface Preferences {
  // A. Appearance & Personalisation
  appearance: AppearanceMode;
  dynamicTheme: boolean;
  ambientOn: boolean;
  accentIntensity: number; // 40..130
  glassOpacity: number; // 50..96
  blurIntensity: number; // 8..36
  density: InterfaceDensity;
  animationsEnabled: boolean;
  reducedMotion: boolean;

  // B. Video & Playback
  defaultEngine: PlayerEngine;
  playbackRate: number;
  defaultQuality: VideoQualityPref;
  autoNext: boolean;
  showSubtitles: boolean;
  resumePlayback: boolean;
  rememberPosition: boolean;
  skipSeconds: 5 | 10 | 15;

  // C. Learning Preferences
  defaultGenerationMode: DefaultGenerationMode;
  autoTrack: boolean;
  progressTracking: boolean;
  showObjectives: boolean;
  defaultNoteBehavior: DefaultNoteBehavior;
  dailyGoalMinutes: number;
  reminderTime: string;

  // D. Notifications
  notifCourseProgress: boolean;
  notifLessonComplete: boolean;
  notifStudyReminders: boolean;
  notifStreaks: boolean;
  notifGeneral: boolean;
  notifSound: boolean;
  notifFrequency: NotificationFrequency;
  browserNotifEnabled: boolean;

  // Ambient Soundscape
  soundscapeType: SoundscapeType;
  soundscapeVolume: number;

  // Activity & Active Selection
  streakDays: number;
  lastStudyDate: string;
  todayStudyMinutes: number;
  totalStudyMinutes: number;
  activeCourseId: string;
  activeLessonId: string;
}

export interface ToastItem {
  id: string;
  message: string;
  variant: 'info' | 'success' | 'warn' | 'error';
}

export interface ConfirmState {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}
