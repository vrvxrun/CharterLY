import { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  CloudUpload,
  Database,
  Download,
  Info,
  Palette,
  PlayCircle,
  RotateCcw,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  AppearanceMode,
  DefaultGenerationMode,
  DefaultNoteBehavior,
  InterfaceDensity,
  NotificationFrequency,
  PlayerEngine,
  Preferences,
  SyncStatus,
  VideoQualityPref,
} from '../types';
import { apiUrl } from '../lib/api';
import { PWAInstallSettingsCard } from './PWAInstallUI';
import { playChime } from '../lib/utils';

type SettingsSection = 'appearance' | 'playback' | 'learning' | 'notifications' | 'data' | 'about';

interface SettingsViewProps {
  prefs: Preferences;
  user: { displayName: string; email: string } | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  hasGuestCoursesToImport: boolean;
  courseCount: number;
  noteCount: number;
  onImportGuestToCloud: () => void;
  onUpdatePrefs: (patch: Partial<Preferences>) => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onEnableBrowserNotif: () => void;
  onExportCoursesJson: () => void;
  onExportNotesMarkdown: () => void;
  onExportFullBackup: () => void;
  onImportJsonFile: (file: File) => void;
  onClearCache: () => void;
  onResetPreferences: () => void;
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
        checked ? 'bg-accent' : 'bg-black/15 dark:bg-white/20'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 border-b border-theme last:border-b-0">
      <div className="min-w-0">
        <div className="text-[13px] font-semibold">{title}</div>
        {description && <p className="text-[11px] text-muted mt-0.5 leading-relaxed">{description}</p>}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  );
}

function getStorageBytes(): number {
  try {
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      const v = localStorage.getItem(k) || '';
      total += (k.length + v.length) * 2;
    }
    return total;
  } catch {
    return 0;
  }
}

const CATEGORIES: Array<{ id: SettingsSection; label: string; icon: typeof Palette }> = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'playback', label: 'Video & Playback', icon: PlayCircle },
  { id: 'learning', label: 'Learning', icon: BookOpen },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'data', label: 'Data & Storage', icon: Database },
  { id: 'about', label: 'Application Info', icon: Info },
];

export function SettingsView({
  prefs,
  user,
  syncStatus,
  lastSyncedAt,
  hasGuestCoursesToImport,
  courseCount,
  noteCount,
  onImportGuestToCloud,
  onUpdatePrefs,
  onOpenAuth,
  onSignOut,
  onEnableBrowserNotif,
  onExportCoursesJson,
  onExportNotesMarkdown,
  onExportFullBackup,
  onImportJsonFile,
  onClearCache,
  onResetPreferences,
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>('appearance');
  const [health, setHealth] = useState<{
    version?: string;
    aiConfigured?: boolean;
    youtubeApiConfigured?: boolean;
    primaryModel?: string;
  } | null>(null);
  const [storageBytes, setStorageBytes] = useState(() => getStorageBytes());

  useEffect(() => {
    fetch(apiUrl('/api/health'))
      .then((r) => r.json())
      .then((d) => setHealth(d))
      .catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    if (section === 'data') setStorageBytes(getStorageBytes());
  }, [section, courseCount, noteCount]);

  return (
    <main className="page-enter flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Desktop-App Settings Sidebar */}
        <aside className="lg:col-span-3 rounded-3xl surface-card border p-2.5 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = section === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSection(cat.id)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-accent-soft text-accent'
                    : 'text-muted hover:text-primary hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Active Settings Content */}
        <section className="lg:col-span-9 rounded-3xl surface-card border card-pad flex flex-col gap-1">
          {/* A. Appearance & Personalisation */}
          {section === 'appearance' && (
            <>
              <div className="pb-3 mb-1 border-b border-theme">
                <h2 className="text-lg font-bold tracking-tight">Appearance &amp; Personalisation</h2>
                <p className="text-xs text-muted mt-0.5">
                  Customize themes, frosted glass surfaces, ambient glow, and motion.
                </p>
              </div>

              <SettingRow title="Appearance" description="Choose light mode, dark mode, or follow your device setting.">
                <div className="inline-flex p-1 rounded-2xl surface-elevated border border-theme">
                  {(['light', 'dark', 'system'] as AppearanceMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdatePrefs({ appearance: m })}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold capitalize transition ${
                        prefs.appearance === m ? 'bg-accent' : 'text-muted hover:text-primary'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </SettingRow>

              <SettingRow
                title="Dynamic Video-Reactive Theme"
                description="Automatically adapt accent colors to match the thumbnail palette of the active video."
              >
                <Toggle
                  checked={prefs.dynamicTheme}
                  onChange={(v) => onUpdatePrefs({ dynamicTheme: v })}
                  label="Dynamic video-reactive theme"
                />
              </SettingRow>

              <SettingRow
                title="Living Ambient Glow"
                description="Display a subtle ambient backdrop behind glass surfaces and the video player."
              >
                <Toggle
                  checked={prefs.ambientOn}
                  onChange={(v) => onUpdatePrefs({ ambientOn: v })}
                  label="Living ambient glow"
                />
              </SettingRow>

              <SettingRow
                title={`Accent Colour Intensity (${prefs.accentIntensity}%)`}
                description="Control how vibrant dynamic accents and ambient lighting appear."
              >
                <input
                  type="range"
                  min={40}
                  max={130}
                  value={prefs.accentIntensity}
                  onChange={(e) => onUpdatePrefs({ accentIntensity: Number(e.target.value) })}
                  className="w-40 sm:w-48"
                />
              </SettingRow>

              <SettingRow
                title={`Glass Transparency (${prefs.glassOpacity}%)`}
                description="Adjust surface opacity for cards, navigation, and modals."
              >
                <input
                  type="range"
                  min={50}
                  max={96}
                  value={prefs.glassOpacity}
                  onChange={(e) => onUpdatePrefs({ glassOpacity: Number(e.target.value) })}
                  className="w-40 sm:w-48"
                />
              </SettingRow>

              <SettingRow
                title={`Blur Intensity (${prefs.blurIntensity}px)`}
                description="Fine-tune frosted backdrop blur depth across translucent surfaces."
              >
                <input
                  type="range"
                  min={8}
                  max={36}
                  value={prefs.blurIntensity}
                  onChange={(e) => onUpdatePrefs({ blurIntensity: Number(e.target.value) })}
                  className="w-40 sm:w-48"
                />
              </SettingRow>

              <SettingRow title="Interface Density" description="Adjust spacing inside cards and workspace panels.">
                <div className="inline-flex p-1 rounded-2xl surface-elevated border border-theme">
                  {(['compact', 'comfortable', 'spacious'] as InterfaceDensity[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onUpdatePrefs({ density: d })}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition ${
                        prefs.density === d ? 'bg-accent' : 'text-muted hover:text-primary'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </SettingRow>

              <SettingRow title="Animations" description="Enable smooth page transitions and ambient drift.">
                <Toggle
                  checked={prefs.animationsEnabled}
                  onChange={(v) => onUpdatePrefs({ animationsEnabled: v })}
                  label="Animations"
                />
              </SettingRow>

              <SettingRow title="Reduced Motion" description="Minimize transitions and disable ambient background drift.">
                <Toggle
                  checked={prefs.reducedMotion}
                  onChange={(v) => onUpdatePrefs({ reducedMotion: v })}
                  label="Reduced motion"
                />
              </SettingRow>
            </>
          )}

          {/* B. Video & Playback */}
          {section === 'playback' && (
            <>
              <div className="pb-3 mb-1 border-b border-theme">
                <h2 className="text-lg font-bold tracking-tight">Video &amp; Playback</h2>
                <p className="text-xs text-muted mt-0.5">
                  Configure how embedded YouTube lessons load, play, and remember your spot.
                </p>
              </div>

              <SettingRow title="Default Playback Speed" description="Applied automatically when a lesson player initializes.">
                <select
                  value={prefs.playbackRate}
                  onChange={(e) => onUpdatePrefs({ playbackRate: Number(e.target.value) })}
                  className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-xs font-semibold focus-accent"
                >
                  {[0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => (
                    <option key={r} value={r}>
                      {r}x
                    </option>
                  ))}
                </select>
              </SettingRow>

              <SettingRow
                title="Default Video Quality Preference"
                description="Requested when supported by the YouTube embedded player."
              >
                <select
                  value={prefs.defaultQuality}
                  onChange={(e) => onUpdatePrefs({ defaultQuality: e.target.value as VideoQualityPref })}
                  className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-xs font-semibold focus-accent"
                >
                  <option value="auto">Auto</option>
                  <option value="hd1080">1080p HD</option>
                  <option value="hd720">720p HD</option>
                  <option value="large">480p</option>
                </select>
              </SettingRow>

              <SettingRow title="Video Player Appearance" description="Switch between privacy-enhanced or standard YouTube embeds.">
                <div className="inline-flex p-1 rounded-2xl surface-elevated border border-theme">
                  {(
                    [
                      { id: 'nocookie', label: 'Privacy-Enhanced' },
                      { id: 'standard', label: 'Standard' },
                    ] as Array<{ id: PlayerEngine; label: string }>
                  ).map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ defaultEngine: e.id })}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                        prefs.defaultEngine === e.id ? 'bg-accent' : 'text-muted hover:text-primary'
                      }`}
                    >
                      {e.label}
                    </button>
                  ))}
                </div>
              </SettingRow>

              <SettingRow title="Autoplay Next Lesson" description="Automatically advance to the next lesson when one finishes.">
                <Toggle
                  checked={prefs.autoNext}
                  onChange={(v) => onUpdatePrefs({ autoNext: v })}
                  label="Autoplay next lesson"
                />
              </SettingRow>

              <SettingRow title="Show Subtitles / Captions" description="Enable closed captions by default when available.">
                <Toggle
                  checked={prefs.showSubtitles}
                  onChange={(v) => onUpdatePrefs({ showSubtitles: v })}
                  label="Show subtitles"
                />
              </SettingRow>

              <SettingRow title="Resume Playback Position" description="Start lessons where you paused instead of resetting to 0:00.">
                <Toggle
                  checked={prefs.resumePlayback}
                  onChange={(v) => onUpdatePrefs({ resumePlayback: v })}
                  label="Resume playback position"
                />
              </SettingRow>

              <SettingRow title="Remember Last Playback Position" description="Save playback timestamps periodically as you watch.">
                <Toggle
                  checked={prefs.rememberPosition}
                  onChange={(v) => onUpdatePrefs({ rememberPosition: v })}
                  label="Remember last playback position"
                />
              </SettingRow>

              <SettingRow title="Skip Forward / Backward Interval" description="Duration jumped with keyboard shortcuts (J / L / Arrow keys).">
                <div className="inline-flex p-1 rounded-2xl surface-elevated border border-theme">
                  {([5, 10, 15] as Array<5 | 10 | 15>).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onUpdatePrefs({ skipSeconds: s })}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold transition ${
                        prefs.skipSeconds === s ? 'bg-accent' : 'text-muted hover:text-primary'
                      }`}
                    >
                      {s}s
                    </button>
                  ))}
                </div>
              </SettingRow>
            </>
          )}

          {/* C. Learning Preferences */}
          {section === 'learning' && (
            <>
              <div className="pb-3 mb-1 border-b border-theme">
                <h2 className="text-lg font-bold tracking-tight">Learning Preferences</h2>
                <p className="text-xs text-muted mt-0.5">
                  Control lesson generation, progress tracking, objectives, and study reminders.
                </p>
              </div>

              <SettingRow title="Default Lesson Builder Mode" description="Initial mode shown when creating a new course.">
                <div className="inline-flex p-1 rounded-2xl surface-elevated border border-theme">
                  {(
                    [
                      { id: 'auto', label: 'Generate Lessons' },
                      { id: 'manual', label: 'Build Manually' },
                    ] as Array<{ id: DefaultGenerationMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ defaultGenerationMode: m.id })}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                        prefs.defaultGenerationMode === m.id ? 'bg-accent' : 'text-muted hover:text-primary'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </SettingRow>

              <SettingRow
                title="Automatic Lesson Completion"
                description="Mark a lesson complete automatically when video playback reaches its end."
              >
                <Toggle
                  checked={prefs.autoTrack}
                  onChange={(v) => onUpdatePrefs({ autoTrack: v })}
                  label="Automatic lesson completion"
                />
              </SettingRow>

              <SettingRow
                title="Track Study Progress & Time"
                description="Log active YouTube playback duration toward streaks and weekly activity."
              >
                <Toggle
                  checked={prefs.progressTracking}
                  onChange={(v) => onUpdatePrefs({ progressTracking: v })}
                  label="Track study progress"
                />
              </SettingRow>

              <SettingRow
                title="Show Learning Objectives Tab"
                description="Display the Objectives section inside the Learning Workspace."
              >
                <Toggle
                  checked={prefs.showObjectives}
                  onChange={(v) => onUpdatePrefs({ showObjectives: v })}
                  label="Show learning objectives"
                />
              </SettingRow>

              <SettingRow title="Default Note Behaviour" description="Choose whether workspace notes start timestamped or freeform.">
                <div className="inline-flex p-1 rounded-2xl surface-elevated border border-theme">
                  {(
                    [
                      { id: 'timestamped', label: 'Timestamped' },
                      { id: 'freeform', label: 'Freeform' },
                    ] as Array<{ id: DefaultNoteBehavior; label: string }>
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ defaultNoteBehavior: b.id })}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                        prefs.defaultNoteBehavior === b.id ? 'bg-accent' : 'text-muted hover:text-primary'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </SettingRow>

              <SettingRow title="Daily Study Goal" description="Target active study minutes per day.">
                <input
                  type="number"
                  min={5}
                  max={480}
                  step={5}
                  value={prefs.dailyGoalMinutes}
                  onChange={(e) =>
                    onUpdatePrefs({
                      dailyGoalMinutes: Math.max(5, Math.min(480, Number(e.target.value) || 30)),
                    })
                  }
                  className="w-24 px-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs font-mono font-semibold text-right focus-accent"
                />
              </SettingRow>

              <SettingRow title="Daily Study Reminder Time" description="Used for in-app and browser study reminders.">
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={prefs.reminderTime}
                    onChange={(e) => onUpdatePrefs({ reminderTime: e.target.value })}
                    className="px-3 py-1.5 rounded-xl surface-elevated border border-theme text-xs font-mono focus-accent"
                  />
                  <button
                    type="button"
                    onClick={onEnableBrowserNotif}
                    className="px-3 py-1.5 rounded-xl bg-accent-soft text-accent text-xs font-semibold"
                  >
                    {prefs.browserNotifEnabled ? 'Enabled' : 'Enable Alerts'}
                  </button>
                </div>
              </SettingRow>
            </>
          )}

          {/* D. Notifications */}
          {section === 'notifications' && (
            <>
              <div className="pb-3 mb-1 border-b border-theme">
                <h2 className="text-lg font-bold tracking-tight">Notifications</h2>
                <p className="text-xs text-muted mt-0.5">
                  Manage which events create notifications and how you hear about them.
                </p>
              </div>

              <SettingRow title="Course Progress Notifications" description="Alert when you add a course or reach completion.">
                <Toggle
                  checked={prefs.notifCourseProgress}
                  onChange={(v) => onUpdatePrefs({ notifCourseProgress: v })}
                  label="Course progress notifications"
                />
              </SettingRow>

              <SettingRow title="Lesson Completion Notifications" description="Confirm when individual lessons are finished.">
                <Toggle
                  checked={prefs.notifLessonComplete}
                  onChange={(v) => onUpdatePrefs({ notifLessonComplete: v })}
                  label="Lesson completion notifications"
                />
              </SettingRow>

              <SettingRow title="Study Reminders" description="Daily reminders at your scheduled study time.">
                <Toggle
                  checked={prefs.notifStudyReminders}
                  onChange={(v) => onUpdatePrefs({ notifStudyReminders: v })}
                  label="Study reminders"
                />
              </SettingRow>

              <SettingRow title="Learning Streak Notifications" description="Celebrate milestone streaks (3d, 7d, 14d, 30d).">
                <Toggle
                  checked={prefs.notifStreaks}
                  onChange={(v) => onUpdatePrefs({ notifStreaks: v })}
                  label="Streak notifications"
                />
              </SettingRow>

              <SettingRow title="General Application Notifications" description="Sync, backup, and system updates.">
                <Toggle
                  checked={prefs.notifGeneral}
                  onChange={(v) => onUpdatePrefs({ notifGeneral: v })}
                  label="General notifications"
                />
              </SettingRow>

              <SettingRow title="Notification Sound" description="Play a gentle chime when a new notification arrives.">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => playChime()}
                    className="p-2 rounded-xl surface-elevated border border-theme text-muted hover:text-accent"
                    title="Preview sound"
                    aria-label="Preview notification sound"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                  <Toggle
                    checked={prefs.notifSound}
                    onChange={(v) => onUpdatePrefs({ notifSound: v })}
                    label="Notification sound"
                  />
                </div>
              </SettingRow>

              <SettingRow title="Notification Frequency" description="Control how frequently notifications appear.">
                <select
                  value={prefs.notifFrequency}
                  onChange={(e) => onUpdatePrefs({ notifFrequency: e.target.value as NotificationFrequency })}
                  className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-xs font-semibold focus-accent"
                >
                  <option value="instant">Instant</option>
                  <option value="digest">Daily Digest</option>
                  <option value="muted">Muted</option>
                </select>
              </SettingRow>
            </>
          )}

          {/* E. Data & Storage */}
          {section === 'data' && (
            <>
              <div className="pb-3 mb-1 border-b border-theme">
                <h2 className="text-lg font-bold tracking-tight">Data &amp; Storage</h2>
                <p className="text-xs text-muted mt-0.5">
                  Export your courses, notes, and backups, inspect local storage, or reset settings.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-3">
                <div className="rounded-2xl surface-elevated border border-theme p-3.5">
                  <div className="text-[11px] text-muted">Courses Stored</div>
                  <div className="text-xl font-bold font-mono tabular-nums mt-1">{courseCount}</div>
                </div>
                <div className="rounded-2xl surface-elevated border border-theme p-3.5">
                  <div className="text-[11px] text-muted">Saved Notes</div>
                  <div className="text-xl font-bold font-mono tabular-nums mt-1">{noteCount}</div>
                </div>
                <div className="rounded-2xl surface-elevated border border-theme p-3.5">
                  <div className="text-[11px] text-muted">Local Browser Storage</div>
                  <div className="text-xl font-bold font-mono tabular-nums mt-1">
                    {(storageBytes / 1024).toFixed(1)} KB
                  </div>
                </div>
              </div>

              <SettingRow title="Export Course Data" description="Download all courses, lessons, and objectives as JSON.">
                <button
                  type="button"
                  onClick={onExportCoursesJson}
                  className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-xs font-semibold flex items-center gap-1.5 hover:opacity-85"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Courses</span>
                </button>
              </SettingRow>

              <SettingRow title="Export Notes" description="Download all notebook and timestamped lesson notes as Markdown.">
                <button
                  type="button"
                  onClick={onExportNotesMarkdown}
                  className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-xs font-semibold flex items-center gap-1.5 hover:opacity-85"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Notes</span>
                </button>
              </SettingRow>

              <SettingRow title="Backup &amp; Restore Learning Progress" description="Save or restore a complete workspace snapshot.">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onExportFullBackup}
                    className="px-3.5 py-2 rounded-xl bg-accent text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Backup</span>
                  </button>
                  <label className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:opacity-85">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Restore</span>
                    <input
                      type="file"
                      accept="application/json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onImportJsonFile(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </SettingRow>

              <SettingRow title="Clear Cache" description="Clears cached video color palettes and temporary UI caches without deleting courses.">
                <button
                  type="button"
                  onClick={() => {
                    onClearCache();
                    setStorageBytes(getStorageBytes());
                  }}
                  className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-xs font-semibold flex items-center gap-1.5 hover:opacity-85"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Cache</span>
                </button>
              </SettingRow>

              <SettingRow title="Reset Preferences" description="Restores appearance, playback, and notification settings to defaults (keeps courses and notes).">
                <button
                  type="button"
                  onClick={onResetPreferences}
                  className="px-3.5 py-2 rounded-xl btn-danger text-xs font-semibold flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </SettingRow>
            </>
          )}

          {/* F. Application Information */}
          {section === 'about' && (
            <>
              <div className="pb-3 mb-1 border-b border-theme">
                <h2 className="text-lg font-bold tracking-tight">Application Information</h2>
                <p className="text-xs text-muted mt-0.5">
                  Account sync status, version details, keyboard shortcuts, and integrations.
                </p>
              </div>

              <SettingRow
                title={user ? user.displayName : 'Local Guest Mode'}
                description={
                  user
                    ? `${user.email} · ${syncStatus}${lastSyncedAt ? ` (last sync ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : ''}`
                    : 'Sign in with Google to sync courses, notes, and settings across devices.'
                }
              >
                <div className="flex items-center gap-2">
                  {hasGuestCoursesToImport && user && (
                    <button
                      type="button"
                      onClick={onImportGuestToCloud}
                      className="px-3.5 py-2 rounded-xl bg-accent-soft text-accent text-xs font-semibold flex items-center gap-1.5"
                    >
                      <CloudUpload className="w-3.5 h-3.5" />
                      <span>Import Local</span>
                    </button>
                  )}
                  {user ? (
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="px-3.5 py-2 rounded-xl surface-elevated border border-theme text-xs font-semibold hover:text-rose-500"
                    >
                      Sign Out
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="px-3.5 py-2 rounded-xl bg-accent text-xs font-semibold"
                    >
                      Sign In with Google
                    </button>
                  )}
                </div>
              </SettingRow>

              <SettingRow
                title="Install Chapterly App"
                description="Install on Android, iOS, or desktop for fullscreen launch and offline access to local courses and notes."
              >
                <PWAInstallSettingsCard />
              </SettingRow>

              <SettingRow title="Application Version" description="Chapterly Learning Studio">
                <span className="text-xs font-mono font-semibold text-accent">
                  v{health?.version || '2.0.0'}
                </span>
              </SettingRow>

              <SettingRow title="Integrations Status" description="Live server connectivity for metadata, lesson generation, and cloud sync.">
                <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span className={`px-2.5 py-1 rounded-full ${health?.aiConfigured ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600'}`}>
                    AI: {health?.aiConfigured ? 'Ready' : 'Optional'}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    YouTube: Ready
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-accent-soft text-accent">
                    Firestore: Connected
                  </span>
                </div>
              </SettingRow>

              <SettingRow title="Privacy" description="All courses, notes, and settings stay strictly private to your account or browser local storage." />

              <div className="pt-3">
                <h3 className="text-xs font-bold mb-2">Keyboard Shortcuts (Learning Workspace)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {[
                    ['Space', 'Play / Pause video'],
                    ['J / ←', `Skip backward ${prefs.skipSeconds}s`],
                    ['L / →', `Skip forward ${prefs.skipSeconds}s`],
                    ['F', 'Toggle Focus Mode'],
                    ['M', 'Mark active lesson complete'],
                  ].map(([key, label]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between px-3 py-2 rounded-xl surface-elevated border border-theme"
                    >
                      <span className="text-muted">{label}</span>
                      <kbd className="px-2 py-0.5 rounded-md surface-card border border-theme font-mono text-[11px] font-semibold">
                        {key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
