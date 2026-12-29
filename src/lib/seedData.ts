import { Preferences } from '../types';
import { getLocalDateKey } from './utils';

export const DEFAULT_PREFERENCES: Preferences = {
  // Appearance & Personalisation
  appearance: 'system',
  dynamicTheme: true,
  ambientOn: true,
  accentIntensity: 95,
  glassOpacity: 74,
  blurIntensity: 20,
  density: 'comfortable',
  animationsEnabled: true,
  reducedMotion: false,

  // Video & Playback
  defaultEngine: 'nocookie',
  playbackRate: 1,
  defaultQuality: 'auto',
  autoNext: true,
  showSubtitles: false,
  resumePlayback: true,
  rememberPosition: true,
  skipSeconds: 10,

  // Learning Preferences
  defaultGenerationMode: 'auto',
  autoTrack: true,
  progressTracking: true,
  showObjectives: true,
  defaultNoteBehavior: 'timestamped',
  dailyGoalMinutes: 30,
  reminderTime: '19:00',

  // Notifications
  notifCourseProgress: true,
  notifLessonComplete: true,
  notifStudyReminders: true,
  notifStreaks: true,
  notifGeneral: true,
  notifSound: false,
  notifFrequency: 'instant',
  browserNotifEnabled: false,

  // Soundscape
  soundscapeType: 'off',
  soundscapeVolume: 25,

  // Activity
  streakDays: 0,
  lastStudyDate: getLocalDateKey(),
  todayStudyMinutes: 0,
  totalStudyMinutes: 0,
  activeCourseId: '',
  activeLessonId: '',
};
