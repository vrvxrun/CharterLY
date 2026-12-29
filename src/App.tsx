import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AppNotification,
  AppView,
  ConfirmState,
  Course,
  Lesson,
  Preferences,
  RichNoteDoc,
  StudySession,
  SyncStatus,
  ToastItem,
} from './types';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from './lib/firebase';
import { DEFAULT_PREFERENCES } from './lib/seedData';
import { clearPaletteCache, DEFAULT_PALETTE, extractVideoPalette } from './lib/colorExtractor';
import {
  buildWorkspaceMarkdown,
  downloadTextFile,
  getCourseProgress,
  getLocalDateKey,
  makeSafeId,
  playChime,
  sanitizeCourseForFirestore,
  sanitizeNoteHtml,
  sanitizePreferencesForFirestore,
  validateImportedWorkspace,
} from './lib/utils';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { DashboardView } from './components/DashboardView';
import { CatalogView } from './components/CatalogView';
import { CreateCourseView } from './components/CreateCourseView';
import { LearnView } from './components/LearnView';
import { NotesHubView } from './components/NotesHubView';
import { SettingsView } from './components/SettingsView';
import { AuthModal, ConfirmModal, ToastStack } from './components/Modals';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineBanner } from './components/PWAInstallUI';

const GUEST_STORAGE_KEY = 'chapterly_v2_guest';
const REMINDER_SENT_KEY = 'chapterly_reminder_sent_date';
const MAX_UNDO_HISTORY = 15;

interface StoredGuestState {
  courses: Course[];
  preferences: Preferences;
  studySessions: StudySession[];
  richNotes: RichNoteDoc[];
  notifications: AppNotification[];
}

function loadGuestWorkspace(): StoredGuestState {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const validated = validateImportedWorkspace(parsed);
      if (validated.ok) {
        const mergedPrefs: Preferences = {
          ...DEFAULT_PREFERENCES,
          ...(validated.preferences || {}),
        };
        if (mergedPrefs.lastStudyDate !== getLocalDateKey()) {
          mergedPrefs.todayStudyMinutes = 0;
        }
        return {
          courses: validated.courses || [],
          preferences: mergedPrefs,
          studySessions: validated.studySessions || [],
          richNotes: validated.richNotes || [],
          notifications: validated.notifications || [],
        };
      }
    }
  } catch {
    // Fall through to clean empty workspace
  }
  return {
    courses: [],
    preferences: { ...DEFAULT_PREFERENCES },
    studySessions: [],
    richNotes: [],
    notifications: [],
  };
}

function getDateDiffDays(fromKey: string, toKey: string): number {
  const a = new Date(`${fromKey}T00:00:00`).getTime();
  const b = new Date(`${toKey}T00:00:00`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

function getPageTitle(view: AppView, activeCourse?: Course | null): string {
  switch (view) {
    case 'dashboard':
      return 'Dashboard';
    case 'courses':
      return 'My Courses';
    case 'in-progress':
      return 'In Progress';
    case 'completed':
      return 'Completed';
    case 'create':
      return 'New Course';
    case 'notes':
      return 'Notes';
    case 'settings':
      return 'Settings';
    case 'learn':
      return activeCourse?.title || 'Learning Studio';
    default:
      return 'Chapterly';
  }
}

export default function App() {
  const initialGuest = useMemo(() => loadGuestWorkspace(), []);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [courses, setCourses] = useState<Course[]>(initialGuest.courses);
  const [prefs, setPrefs] = useState<Preferences>(initialGuest.preferences);
  const [studySessions, setStudySessions] = useState<StudySession[]>(initialGuest.studySessions);
  const [richNotes, setRichNotes] = useState<RichNoteDoc[]>(initialGuest.richNotes);
  const [notifications, setNotifications] = useState<AppNotification[]>(initialGuest.notifications);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('guest');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [cloudCoursesLoaded, setCloudCoursesLoaded] = useState(false);

  const [currentView, setCurrentView] = useState<AppView>('dashboard');
  const [previousView, setPreviousView] = useState<AppView>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [initialCreateUrl, setInitialCreateUrl] = useState<string | undefined>(undefined);
  const [pendingSeekSec, setPendingSeekSec] = useState<number | null>(null);
  const [previewVideoId, setPreviewVideoId] = useState<string | null>(null);

  const [undoVersion, setUndoVersion] = useState(0);
  const undoStacksRef = useRef<Record<string, Course[]>>({});
  const celebratedCoursesRef = useRef<Set<string>>(new Set());

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState>({
    open: false,
    title: '',
    body: '',
    confirmLabel: 'Confirm',
    onConfirm: () => {},
  });

  // Refs for debounced saves & latest state access
  const authUserRef = useRef<User | null>(null);
  const cloudCourseIdsRef = useRef<Set<string>>(new Set());
  const cloudNoteIdsRef = useRef<Set<string>>(new Set());
  const courseSaveTimersRef = useRef<Record<string, number>>({});
  const noteSaveTimersRef = useRef<Record<string, number>>({});
  const prefsSaveTimerRef = useRef<number | null>(null);
  const guestSaveTimerRef = useRef<number | null>(null);
  const watchSecBufferRef = useRef<number>(0);
  const studyMinuteFracRef = useRef<number>(0);
  const coursesRef = useRef<Course[]>(courses);
  const prefsRef = useRef<Preferences>(prefs);
  const studySessionsRef = useRef<StudySession[]>(studySessions);
  const richNotesRef = useRef<RichNoteDoc[]>(richNotes);
  const notificationsRef = useRef<AppNotification[]>(notifications);

  useEffect(() => { authUserRef.current = authUser; }, [authUser]);
  useEffect(() => { coursesRef.current = courses; }, [courses]);
  useEffect(() => { prefsRef.current = prefs; }, [prefs]);
  useEffect(() => { studySessionsRef.current = studySessions; }, [studySessions]);
  useEffect(() => { richNotesRef.current = richNotes; }, [richNotes]);
  useEffect(() => { notificationsRef.current = notifications; }, [notifications]);

  const notify = useCallback((message: string, variant: ToastItem['variant'] = 'info') => {
    const id = makeSafeId('t');
    setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3400);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const openConfirm = useCallback((opts: Omit<ConfirmState, 'open'>) => {
    setConfirmState({ ...opts, open: true });
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmState((prev) => ({ ...prev, open: false }));
  }, []);

  // Resolve system appearance live
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Apply Appearance, Glassmorphism, Density, Motion & Focus Mode to documentElement
  useEffect(() => {
    const root = document.documentElement;
    const isDark = prefs.appearance === 'dark' || (prefs.appearance === 'system' && systemDark);
    root.classList.toggle('dark', isDark);
    root.classList.toggle('ambient-enabled', Boolean(prefs.ambientOn));
    root.classList.toggle('motion-on', Boolean(prefs.animationsEnabled));
    root.classList.toggle('focus-active', focusMode);
    root.setAttribute('data-density', prefs.density);
    root.setAttribute('data-motion', prefs.reducedMotion ? 'reduced' : 'full');
    root.style.setProperty('--glass-opacity', (prefs.glassOpacity / 100).toFixed(2));
    root.style.setProperty('--glass-blur', `${prefs.blurIntensity}px`);
    root.style.setProperty('--accent-intensity', (prefs.accentIntensity / 100).toFixed(2));
    // Sync browser/PWA status bar color with active appearance mode
    const isDarkActive = root.classList.contains('dark');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isDarkActive ? '#0A0B0F' : '#F2F4F8');
    const appleStatus = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (appleStatus) appleStatus.setAttribute('content', isDarkActive ? 'black-translucent' : 'default');
  }, [
    prefs.appearance,
    prefs.ambientOn,
    prefs.animationsEnabled,
    prefs.reducedMotion,
    prefs.density,
    prefs.glassOpacity,
    prefs.blurIntensity,
    prefs.accentIntensity,
    systemDark,
    focusMode,
  ]);

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === prefs.activeCourseId) || courses[0] || null,
    [courses, prefs.activeCourseId]
  );

  // Living Video-Reactive Ambient Glow Palette Extraction
  const reactiveVideoId =
    previewVideoId ||
    (currentView === 'learn' && activeCourse ? activeCourse.videoId : null) ||
    (activeCourse ? activeCourse.videoId : null);

  useEffect(() => {
    let cancelled = false;
    const applyPalette = (p: typeof DEFAULT_PALETTE) => {
      const root = document.documentElement;
      root.style.setProperty('--accent', p.accent);
      root.style.setProperty('--accent-hover', p.accentHover);
      root.style.setProperty('--accent-rgb', p.accentRgb);
      root.style.setProperty('--glow-a', p.glowA);
      root.style.setProperty('--glow-b', p.glowB);
      root.style.setProperty('--glow-c', p.glowC);
    };

    if (!prefs.dynamicTheme || !reactiveVideoId) {
      applyPalette(DEFAULT_PALETTE);
      return;
    }

    void extractVideoPalette(reactiveVideoId).then((pal) => {
      if (!cancelled) applyPalette(pal);
    });

    return () => {
      cancelled = true;
    };
  }, [prefs.dynamicTheme, reactiveVideoId]);

  // Verify Firestore reachability once
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  // Online / offline sync badge updates
  useEffect(() => {
    const onOffline = () => {
      if (authUserRef.current) setSyncStatus('offline');
    };
    const onOnline = () => {
      if (authUserRef.current) setSyncStatus('synced');
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  // Persist Guest workspace to localStorage
  useEffect(() => {
    if (!authReady || authUser) return;
    if (guestSaveTimerRef.current) window.clearTimeout(guestSaveTimerRef.current);
    guestSaveTimerRef.current = window.setTimeout(() => {
      try {
        const payload: StoredGuestState = {
          courses,
          preferences: prefs,
          studySessions: studySessions.slice(-200),
          richNotes: richNotes.slice(0, 150),
          notifications: notifications.slice(0, 100),
        };
        localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // ignore quota errors
      }
    }, 300);
  }, [authReady, authUser, courses, prefs, studySessions, richNotes, notifications]);

  // Push persistent notification (honors user toggles & sound)
  const pushNotification = useCallback(
    (item: Omit<AppNotification, 'id' | 'createdAt' | 'read'>) => {
      const p = prefsRef.current;
      if (p.notifFrequency === 'muted') return;
      if (item.category === 'progress' && !p.notifCourseProgress) return;
      if (item.category === 'lesson' && !p.notifLessonComplete) return;
      if (item.category === 'reminder' && !p.notifStudyReminders) return;
      if (item.category === 'streak' && !p.notifStreaks) return;
      if (item.category === 'general' && !p.notifGeneral) return;

      const notif: AppNotification = {
        ...item,
        id: makeSafeId('nt'),
        createdAt: Date.now(),
        read: false,
      };
      const next = [notif, ...notificationsRef.current].slice(0, 80);
      notificationsRef.current = next;
      setNotifications(next);
      if (p.notifSound) playChime();

      const user = authUserRef.current;
      if (user && user.emailVerified) {
        const ref = doc(db, 'users', user.uid, 'notifications', notif.id);
        void setDoc(ref, {
          ownerId: user.uid,
          id: notif.id,
          title: notif.title.slice(0, 160),
          description: notif.description.slice(0, 600),
          category: notif.category,
          read: false,
          courseId: (notif.courseId || '').slice(0, 128),
          lessonId: (notif.lessonId || '').slice(0, 128),
          createdAtMs: notif.createdAt,
          createdAt: serverTimestamp(),
        }).catch((err) => console.error('Notification write error:', err));
      }
    },
    []
  );

  // Notification read/delete lifecycle
  const handleMarkNotificationRead = useCallback((id: string) => {
    const next = notificationsRef.current.map((n) => (n.id === id ? { ...n, read: true } : n));
    notificationsRef.current = next;
    setNotifications(next);

    const user = authUserRef.current;
    if (user && user.emailVerified) {
      const ref = doc(db, 'users', user.uid, 'notifications', id);
      void updateDoc(ref, { read: true }).catch((err) => console.error('Mark read error:', err));
    }
  }, []);

  const handleMarkAllRead = useCallback(() => {
    const unread = notificationsRef.current.filter((n) => !n.read);
    if (unread.length === 0) return;
    const next = notificationsRef.current.map((n) => ({ ...n, read: true }));
    notificationsRef.current = next;
    setNotifications(next);

    const user = authUserRef.current;
    if (user && user.emailVerified) {
      const batch = writeBatch(db);
      unread.slice(0, 100).forEach((n) => {
        batch.update(doc(db, 'users', user.uid, 'notifications', n.id), { read: true });
      });
      void batch.commit().catch((err) => console.error('Mark all read error:', err));
    }
  }, []);

  const handleDeleteNotification = useCallback((id: string) => {
    const next = notificationsRef.current.filter((n) => n.id !== id);
    notificationsRef.current = next;
    setNotifications(next);

    const user = authUserRef.current;
    if (user && user.emailVerified) {
      void deleteDoc(doc(db, 'users', user.uid, 'notifications', id)).catch((err) =>
        console.error('Delete notification error:', err)
      );
    }
  }, []);

  const handleClearAllNotifications = useCallback(() => {
    const existing = [...notificationsRef.current];
    notificationsRef.current = [];
    setNotifications([]);
    const user = authUserRef.current;
    if (user && user.emailVerified && existing.length > 0) {
      const batch = writeBatch(db);
      existing.slice(0, 100).forEach((n) => {
        batch.delete(doc(db, 'users', user.uid, 'notifications', n.id));
      });
      void batch.commit().catch((err) => console.error('Clear notifications error:', err));
    }
  }, []);

  // Cloud persistence helpers
  const writeCourseDocNow = useCallback(async (course: Course, user: User) => {
    const safeId = course.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    if (!safeId || course.lessons.length === 0) return;
    const sanitized = sanitizeCourseForFirestore({ ...course, id: safeId }, user.uid);
    const ref = doc(db, 'users', user.uid, 'courses', safeId);
    const existsInCloud = cloudCourseIdsRef.current.has(safeId);
    setSyncStatus('syncing');
    try {
      if (existsInCloud) {
        await updateDoc(ref, {
          title: sanitized.title,
          channel: sanitized.channel,
          videoId: sanitized.videoId,
          description: sanitized.description,
          totalDurationSec: sanitized.totalDurationSec,
          dueDate: sanitized.dueDate,
          paceNote: sanitized.paceNote,
          archived: sanitized.archived,
          sourceMode: sanitized.sourceMode,
          createdAtMs: sanitized.createdAtMs,
          lastAccessedAt: sanitized.lastAccessedAt,
          lastLessonId: sanitized.lastLessonId,
          lastPositionSec: sanitized.lastPositionSec,
          objectives: sanitized.objectives,
          lessons: sanitized.lessons,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        cloudCourseIdsRef.current.add(safeId);
      }
      setSyncStatus('synced');
      setLastSyncedAt(Date.now());
    } catch (err) {
      setSyncStatus('error');
      handleFirestoreError(err, existsInCloud ? OperationType.UPDATE : OperationType.CREATE, ref.path);
    }
  }, []);

  const scheduleCourseCloudSave = useCallback(
    (course: Course, immediate = false) => {
      const user = authUserRef.current;
      if (!user || !user.emailVerified) return;
      const key = course.id;
      if (courseSaveTimersRef.current[key]) {
        window.clearTimeout(courseSaveTimersRef.current[key]);
        delete courseSaveTimersRef.current[key];
      }
      if (immediate) {
        void writeCourseDocNow(course, user).catch((err) => {
          console.error('Save course failed:', err);
          notify('Cloud sync failed for this course.', 'error');
        });
        return;
      }
      courseSaveTimersRef.current[key] = window.setTimeout(() => {
        delete courseSaveTimersRef.current[key];
        const curUser = authUserRef.current;
        if (!curUser || !curUser.emailVerified) return;
        void writeCourseDocNow(course, curUser).catch((err) => console.error('Save course failed:', err));
      }, 900);
    },
    [notify, writeCourseDocNow]
  );

  const writeRichNoteDocNow = useCallback(async (note: RichNoteDoc, user: User) => {
    const safeId = note.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    if (!safeId) return;
    const ref = doc(db, 'users', user.uid, 'richNotes', safeId);
    const exists = cloudNoteIdsRef.current.has(safeId);
    const payload = {
      title: String(note.title || '').slice(0, 200),
      html: sanitizeNoteHtml(note.html).slice(0, 44000),
      courseId: String(note.courseId || '').slice(0, 128),
      lessonId: String(note.lessonId || '').slice(0, 128),
      timestampSec: typeof note.timestampSec === 'number' ? Math.max(0, Math.trunc(note.timestampSec)) : null,
      updatedAt: serverTimestamp(),
    };
    try {
      if (exists) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, {
          ownerId: user.uid,
          id: safeId,
          ...payload,
          createdAt: serverTimestamp(),
        });
        cloudNoteIdsRef.current.add(safeId);
      }
      setLastSyncedAt(Date.now());
    } catch (err) {
      console.error('Rich note sync error:', err);
    }
  }, []);

  const scheduleRichNoteCloudSave = useCallback(
    (note: RichNoteDoc, immediate = false) => {
      const user = authUserRef.current;
      if (!user || !user.emailVerified) return;
      if (noteSaveTimersRef.current[note.id]) {
        window.clearTimeout(noteSaveTimersRef.current[note.id]);
        delete noteSaveTimersRef.current[note.id];
      }
      if (immediate) {
        void writeRichNoteDocNow(note, user);
        return;
      }
      noteSaveTimersRef.current[note.id] = window.setTimeout(() => {
        delete noteSaveTimersRef.current[note.id];
        const curUser = authUserRef.current;
        if (curUser && curUser.emailVerified) void writeRichNoteDocNow(note, curUser);
      }, 900);
    },
    [writeRichNoteDocNow]
  );

  const writePrefsDocNow = useCallback(async (nextPrefs: Preferences, user: User) => {
    const ref = doc(db, 'users', user.uid, 'settings', 'preferences');
    const payload = sanitizePreferencesForFirestore(nextPrefs, user.uid);
    setSyncStatus('syncing');
    try {
      await setDoc(ref, { ...payload, updatedAt: serverTimestamp() });
      setSyncStatus('synced');
      setLastSyncedAt(Date.now());
    } catch (err) {
      setSyncStatus('error');
      handleFirestoreError(err, OperationType.WRITE, ref.path);
    }
  }, []);

  const schedulePrefsCloudSave = useCallback(
    (nextPrefs: Preferences, immediate = false) => {
      const user = authUserRef.current;
      if (!user || !user.emailVerified) return;
      if (prefsSaveTimerRef.current) {
        window.clearTimeout(prefsSaveTimerRef.current);
        prefsSaveTimerRef.current = null;
      }
      if (immediate) {
        void writePrefsDocNow(nextPrefs, user).catch((err) => console.error('Save prefs failed:', err));
        return;
      }
      prefsSaveTimerRef.current = window.setTimeout(() => {
        prefsSaveTimerRef.current = null;
        const curUser = authUserRef.current;
        if (curUser && curUser.emailVerified) {
          void writePrefsDocNow(nextPrefs, curUser).catch((err) => console.error('Save prefs failed:', err));
        }
      }, 850);
    },
    [writePrefsDocNow]
  );

  // Firebase Auth & Real-Time Firestore Listeners
  useEffect(() => {
    let unsubPrefs: (() => void) | null = null;
    let unsubCourses: (() => void) | null = null;
    let unsubNotes: (() => void) | null = null;
    let unsubNotifs: (() => void) | null = null;
    let unsubSessions: (() => void) | null = null;

    const clearListeners = () => {
      unsubPrefs?.();
      unsubCourses?.();
      unsubNotes?.();
      unsubNotifs?.();
      unsubSessions?.();
      unsubPrefs = unsubCourses = unsubNotes = unsubNotifs = unsubSessions = null;
      cloudCourseIdsRef.current = new Set();
      cloudNoteIdsRef.current = new Set();
      setCloudCoursesLoaded(false);
    };

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      clearListeners();
      Object.values(courseSaveTimersRef.current).forEach((id) => window.clearTimeout(id));
      Object.values(noteSaveTimersRef.current).forEach((id) => window.clearTimeout(id));
      courseSaveTimersRef.current = {};
      noteSaveTimersRef.current = {};
      if (prefsSaveTimerRef.current) {
        window.clearTimeout(prefsSaveTimerRef.current);
        prefsSaveTimerRef.current = null;
      }

      if (!user || !user.emailVerified || !user.email) {
        setAuthUser(null);
        setSyncStatus('guest');
        setLastSyncedAt(null);
        const guest = loadGuestWorkspace();
        setCourses(guest.courses);
        setPrefs(guest.preferences);
        setStudySessions(guest.studySessions);
        setRichNotes(guest.richNotes);
        setNotifications(guest.notifications);
        setAuthReady(true);
        return;
      }

      setAuthUser(user);
      setSyncStatus('syncing');
      setAuthReady(true);

      // Upsert private user profile
      const profileRef = doc(db, 'users', user.uid);
      const safeDisplayName = (user.displayName || user.email.split('@')[0] || 'Learner').slice(0, 100);
      const safePhoto =
        user.photoURL && user.photoURL.startsWith('https://') ? user.photoURL.slice(0, 1024) : '';
      void (async () => {
        try {
          const snap = await getDoc(profileRef);
          if (!snap.exists()) {
            await setDoc(profileRef, {
              uid: user.uid,
              email: user.email,
              displayName: safeDisplayName,
              photoURL: safePhoto,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          console.error('Profile sync warning:', err);
        }
      })();

      // Preferences listener
      const prefsRef = doc(db, 'users', user.uid, 'settings', 'preferences');
      unsubPrefs = onSnapshot(
        prefsRef,
        (snap) => {
          if (snap.exists()) {
            const next: Preferences = { ...DEFAULT_PREFERENCES, ...(snap.data() as Partial<Preferences>) };
            if (next.lastStudyDate !== getLocalDateKey()) next.todayStudyMinutes = 0;
            setPrefs(next);
          }
          setSyncStatus('synced');
          setLastSyncedAt(Date.now());
        },
        (error) => {
          setSyncStatus('error');
          console.error('Prefs snapshot error:', error);
        }
      );

      // Courses listener
      const coursesRef = collection(db, 'users', user.uid, 'courses');
      unsubCourses = onSnapshot(
        query(coursesRef, where('ownerId', '==', user.uid), limit(100)),
        (snap) => {
          const ids = new Set<string>();
          const items: Course[] = [];
          snap.forEach((ds) => {
            ids.add(ds.id);
            const raw = ds.data() as Course;
            if (raw && Array.isArray(raw.lessons) && raw.lessons.length > 0) {
              items.push({
                id: raw.id || ds.id,
                videoId: raw.videoId,
                title: raw.title,
                channel: raw.channel || 'YouTube',
                description: raw.description || '',
                totalDurationSec: Number(raw.totalDurationSec) || 0,
                dueDate: raw.dueDate || '',
                paceNote: raw.paceNote || 'Self-paced',
                archived: Boolean(raw.archived),
                sourceMode: raw.sourceMode || 'manual',
                createdAtMs: Number(raw.createdAtMs) || Number(raw.lastAccessedAt) || Date.now(),
                lastAccessedAt: Number(raw.lastAccessedAt) || Date.now(),
                lastLessonId: raw.lastLessonId || raw.lessons[0]?.id || '',
                lastPositionSec: Number(raw.lastPositionSec) || 0,
                objectives: Array.isArray(raw.objectives) ? raw.objectives : [],
                lessons: raw.lessons,
              });
            }
          });
          cloudCourseIdsRef.current = ids;
          items.sort((a, b) => (b.lastAccessedAt || 0) - (a.lastAccessedAt || 0));
          setCourses(items);
          setCloudCoursesLoaded(true);
          setSyncStatus('synced');
          setLastSyncedAt(Date.now());
        },
        (error) => {
          setSyncStatus('error');
          console.error('Courses snapshot error:', error);
        }
      );

      // Rich Notes listener
      const notesRef = collection(db, 'users', user.uid, 'richNotes');
      unsubNotes = onSnapshot(
        query(notesRef, where('ownerId', '==', user.uid), limit(150)),
        (snap) => {
          const ids = new Set<string>();
          const items: RichNoteDoc[] = [];
          snap.forEach((ds) => {
            ids.add(ds.id);
            const raw = ds.data() as Record<string, unknown>;
            const upd =
              raw.updatedAt && typeof (raw.updatedAt as { toMillis?: () => number }).toMillis === 'function'
                ? (raw.updatedAt as { toMillis: () => number }).toMillis()
                : Date.now();
            const crt =
              raw.createdAt && typeof (raw.createdAt as { toMillis?: () => number }).toMillis === 'function'
                ? (raw.createdAt as { toMillis: () => number }).toMillis()
                : upd;
            items.push({
              id: String(raw.id || ds.id),
              title: String(raw.title || 'Untitled Note'),
              html: String(raw.html || ''),
              courseId: String(raw.courseId || ''),
              lessonId: String(raw.lessonId || ''),
              timestampSec: typeof raw.timestampSec === 'number' ? raw.timestampSec : null,
              createdAt: crt,
              updatedAt: upd,
            });
          });
          cloudNoteIdsRef.current = ids;
          items.sort((a, b) => b.updatedAt - a.updatedAt);
          setRichNotes(items);
        },
        (error) => console.error('RichNotes snapshot error:', error)
      );

      // Notifications listener
      const notifsRef = collection(db, 'users', user.uid, 'notifications');
      unsubNotifs = onSnapshot(
        query(notifsRef, where('ownerId', '==', user.uid), limit(80)),
        (snap) => {
          const items: AppNotification[] = [];
          snap.forEach((ds) => {
            const raw = ds.data() as Record<string, unknown>;
            items.push({
              id: String(raw.id || ds.id),
              title: String(raw.title || ''),
              description: String(raw.description || ''),
              category: (raw.category as AppNotification['category']) || 'general',
              read: Boolean(raw.read),
              courseId: raw.courseId ? String(raw.courseId) : undefined,
              lessonId: raw.lessonId ? String(raw.lessonId) : undefined,
              createdAt: Number(raw.createdAtMs) || Date.now(),
            });
          });
          items.sort((a, b) => b.createdAt - a.createdAt);
          setNotifications(items);
        },
        (error) => console.error('Notifications snapshot error:', error)
      );

      // Study sessions listener
      const sessionsRef = collection(db, 'users', user.uid, 'studySessions');
      unsubSessions = onSnapshot(
        query(sessionsRef, where('ownerId', '==', user.uid), limit(200)),
        (snap) => {
          const items: StudySession[] = [];
          snap.forEach((ds) => {
            const raw = ds.data() as Record<string, unknown>;
            if (raw && typeof raw.dateKey === 'string' && Number(raw.durationSec) >= 10) {
              const recAt =
                raw.recordedAt && typeof (raw.recordedAt as { toMillis?: () => number }).toMillis === 'function'
                  ? (raw.recordedAt as { toMillis: () => number }).toMillis()
                  : Date.now();
              items.push({
                id: String(raw.id || ds.id),
                courseId: String(raw.courseId || ''),
                lessonId: String(raw.lessonId || ''),
                dateKey: String(raw.dateKey),
                durationSec: Math.trunc(Number(raw.durationSec) || 0),
                source: 'youtube_player',
                recordedAt: recAt,
              });
            }
          });
          setStudySessions(items);
        },
        (error) => console.error('StudySessions snapshot error:', error)
      );
    });

    return () => {
      unsubAuth();
      clearListeners();
      Object.values(courseSaveTimersRef.current).forEach((id) => window.clearTimeout(id));
      Object.values(noteSaveTimersRef.current).forEach((id) => window.clearTimeout(id));
      if (prefsSaveTimerRef.current) window.clearTimeout(prefsSaveTimerRef.current);
      if (guestSaveTimerRef.current) window.clearTimeout(guestSaveTimerRef.current);
    };
  }, []);

  // Gentle daily study reminder
  useEffect(() => {
    const timer = window.setInterval(() => {
      const p = prefsRef.current;
      if (!p.notifStudyReminders) return;
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const todayKey = getLocalDateKey(now);
      if (hhmm === p.reminderTime && localStorage.getItem(REMINDER_SENT_KEY) !== todayKey) {
        if (p.todayStudyMinutes < p.dailyGoalMinutes) {
          localStorage.setItem(REMINDER_SENT_KEY, todayKey);
          pushNotification({
            title: 'Time for your daily study session',
            description: `Daily target: ${p.dailyGoalMinutes} min (${p.todayStudyMinutes} min logged today).`,
            category: 'reminder',
          });
          if (p.browserNotifEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
              new Notification('Chapterly Study Reminder', {
                body: `Goal: ${p.dailyGoalMinutes} min today.`,
              });
            } catch {
              // ignore
            }
          }
        }
      }
    }, 60000);
    return () => window.clearInterval(timer);
  }, [pushNotification]);

  // Check if local guest courses exist to import after signing in
  const guestCoursesToImport = useMemo(() => {
    if (!authUser || !cloudCoursesLoaded) return [];
    try {
      const raw = localStorage.getItem(GUEST_STORAGE_KEY);
      if (!raw) return [];
      const parsed = validateImportedWorkspace(JSON.parse(raw));
      if (!parsed.ok || !parsed.courses) return [];
      const existingIds = new Set(courses.map((c) => c.id));
      return parsed.courses.filter((c) => !existingIds.has(c.id));
    } catch {
      return [];
    }
  }, [authUser, cloudCoursesLoaded, courses]);

  // Auth handlers
  const handleGoogleSignIn = useCallback(async () => {
    setAuthLoading(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
      setAuthModalOpen(false);
      notify('Signed in with Google. Cloud sync active.', 'success');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      setAuthError(
        code === 'auth/popup-closed-by-user'
          ? 'Sign-in was canceled.'
          : (err as Error)?.message || 'Unable to sign in with Google.'
      );
    } finally {
      setAuthLoading(false);
    }
  }, [notify]);

  const handleEmailAuth = useCallback(
    async (email: string, password: string, mode: 'signin' | 'signup') => {
      setAuthLoading(true);
      setAuthError('');
      try {
        if (mode === 'signup') {
          await createUserWithEmailAndPassword(auth, email, password);
          notify('Account created. Cloud sync active.', 'success');
        } else {
          await signInWithEmailAndPassword(auth, email, password);
          notify('Signed in. Cloud sync active.', 'success');
        }
        setAuthModalOpen(false);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        const friendly =
          code === 'auth/invalid-credential' || code === 'auth/wrong-password'
            ? 'Incorrect email or password.'
            : code === 'auth/email-already-in-use'
              ? 'An account with this email already exists. Try signing in instead.'
              : code === 'auth/weak-password'
                ? 'Choose a stronger password (at least 6 characters).'
                : code === 'auth/operation-not-allowed'
                  ? 'Email/Password sign-in is not enabled yet in Firebase Console. Use Google Sign-In or enable it under Authentication > Sign-in method.'
                  : (err as Error)?.message || 'Unable to complete sign-in.';
        setAuthError(friendly);
      } finally {
        setAuthLoading(false);
      }
    },
    [notify]
  );

  // Android hardware back button & browser history guard (closes modals/sub-views before exiting)
  const navStateRef = useRef({ authModalOpen: false, confirmOpen: false, mobileNavOpen: false, currentView: 'dashboard' as AppView, previousView: 'dashboard' as AppView, focusMode: false });
  navStateRef.current = {
    authModalOpen,
    confirmOpen: confirmState.open,
    mobileNavOpen,
    currentView,
    previousView,
    focusMode,
  };

  useEffect(() => {
    const handleBackAction = (): boolean => {
      const s = navStateRef.current;
      if (s.confirmOpen) {
        closeConfirm();
        return true;
      }
      if (s.authModalOpen) {
        setAuthModalOpen(false);
        return true;
      }
      if (s.mobileNavOpen) {
        setMobileNavOpen(false);
        return true;
      }
      if (s.focusMode) {
        setFocusMode(false);
        return true;
      }
      if (s.currentView === 'learn') {
        setCurrentView(s.previousView === 'learn' ? 'dashboard' : s.previousView);
        return true;
      }
      if (s.currentView !== 'dashboard') {
        setCurrentView('dashboard');
        return true;
      }
      return false;
    };

    const onPopState = () => {
      if (handleBackAction()) {
        window.history.pushState({ chapterlyGuard: true }, '');
      }
    };
    window.history.replaceState({ chapterlyGuard: true }, '');
    window.history.pushState({ chapterlyGuard: true }, '');
    window.addEventListener('popstate', onPopState);

    // Optional Capacitor App plugin hook for native Android hardware back button
    let removeCapListener: (() => void) | undefined;
    const capApp = (window as unknown as {
      Capacitor?: {
        Plugins?: {
          App?: {
            addListener?: (event: string, cb: () => void) => Promise<{ remove: () => void }> | { remove: () => void };
            exitApp?: () => void;
          };
        };
      };
    }).Capacitor?.Plugins?.App;
    if (capApp?.addListener) {
      const res = capApp.addListener('backButton', () => {
        const handled = handleBackAction();
        if (!handled) capApp.exitApp?.();
      });
      if (res && typeof (res as Promise<{ remove: () => void }>).then === 'function') {
        void (res as Promise<{ remove: () => void }>).then((h) => {
          removeCapListener = () => h.remove();
        });
      } else if (res && typeof (res as { remove: () => void }).remove === 'function') {
        removeCapListener = () => (res as { remove: () => void }).remove();
      }
    }

    return () => {
      window.removeEventListener('popstate', onPopState);
      removeCapListener?.();
    };
  }, [closeConfirm]);

  const handleSignOut = useCallback(() => {
    openConfirm({
      title: 'Sign out?',
      body: 'You will switch back to local browser storage. Your cloud library remains safe in your account.',
      confirmLabel: 'Sign Out',
      onConfirm: () => {
        void signOut(auth).then(() => {
          setFocusMode(false);
          setCurrentView('dashboard');
          notify('Signed out.', 'info');
        });
      },
    });
  }, [notify, openConfirm]);

  const handleImportGuestToCloud = useCallback(async () => {
    const user = authUserRef.current;
    if (!user || !user.emailVerified || !guestCoursesToImport.length) return;
    setSyncStatus('syncing');
    try {
      const batch = writeBatch(db);
      guestCoursesToImport.slice(0, 50).forEach((course) => {
        const san = sanitizeCourseForFirestore(course, user.uid);
        batch.set(doc(db, 'users', user.uid, 'courses', san.id), {
          ...san,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      setSyncStatus('synced');
      setLastSyncedAt(Date.now());
      notify(`Imported ${guestCoursesToImport.length} local course(s).`, 'success');
    } catch (err) {
      setSyncStatus('error');
      console.error('Import guest failed:', err);
      notify('Could not import local courses.', 'error');
    }
  }, [guestCoursesToImport, notify]);

  // Preference & Course updaters (side effects strictly outside state updaters)
  const handleUpdatePrefs = useCallback(
    (patch: Partial<Preferences>) => {
      const next: Preferences = { ...prefsRef.current, ...patch };
      prefsRef.current = next;
      setPrefs(next);
      schedulePrefsCloudSave(next);
    },
    [schedulePrefsCloudSave]
  );

  const handleUpdateCourse = useCallback(
    (updated: Course, recordUndo = false) => {
      const existing = coursesRef.current.find((c) => c.id === updated.id);
      if (recordUndo && existing) {
        const stack = undoStacksRef.current[updated.id] || [];
        undoStacksRef.current[updated.id] = [
          ...stack.slice(-(MAX_UNDO_HISTORY - 1)),
          JSON.parse(JSON.stringify(existing)) as Course,
        ];
        setUndoVersion((v) => v + 1);
      }
      const next = existing
        ? coursesRef.current.map((c) => (c.id === updated.id ? updated : c))
        : [updated, ...coursesRef.current];
      coursesRef.current = next;
      setCourses(next);
      scheduleCourseCloudSave(updated);
    },
    [scheduleCourseCloudSave]
  );

  const handleUndo = useCallback(() => {
    const cid = prefsRef.current.activeCourseId;
    const stack = cid ? undoStacksRef.current[cid] : undefined;
    if (!cid || !stack?.length) return;
    const restored = stack[stack.length - 1];
    undoStacksRef.current[cid] = stack.slice(0, -1);
    setUndoVersion((v) => v + 1);
    const next = coursesRef.current.map((c) => (c.id === cid ? restored : c));
    coursesRef.current = next;
    setCourses(next);
    scheduleCourseCloudSave(restored, true);
    notify('Undid last change.', 'info');
  }, [notify, scheduleCourseCloudSave]);

  const handleLessonCompleted = useCallback(
    (course: Course, lesson: Lesson) => {
      pushNotification({
        title: 'Lesson completed',
        description: `Finished "${lesson.title}" in ${course.title}.`,
        category: 'lesson',
        courseId: course.id,
        lessonId: lesson.id,
      });
    },
    [pushNotification]
  );

  const handleCheckCelebration = useCallback(
    (course: Course) => {
      const p = getCourseProgress(course);
      if (p.total > 0 && p.status === 'completed') {
        if (!celebratedCoursesRef.current.has(course.id)) {
          celebratedCoursesRef.current.add(course.id);
          if (prefsRef.current.animationsEnabled && !prefsRef.current.reducedMotion) {
            confetti({ particleCount: 80, spread: 70, origin: { y: 0.65 } });
          }
          pushNotification({
            title: 'Course completed!',
            description: `Congratulations — you finished 100% of "${course.title}".`,
            category: 'progress',
            courseId: course.id,
          });
          notify(`Completed "${course.title}"!`, 'success');
        }
      } else {
        celebratedCoursesRef.current.delete(course.id);
      }
    },
    [notify, pushNotification]
  );

  // Real active playback tracking -> studySessions + daily goal + streak
  const handleRecordStudyTick = useCallback(
    (seconds: number, lessonId: string) => {
      const safeSec = Math.max(0, Math.min(3600, Math.round(seconds)));
      if (safeSec <= 0) return;

      watchSecBufferRef.current += safeSec;
      studyMinuteFracRef.current += safeSec / 60;

      const wholeMins = Math.floor(studyMinuteFracRef.current);
      if (wholeMins >= 1) {
        studyMinuteFracRef.current -= wholeMins;
        const todayKey = getLocalDateKey();
        const prev = prefsRef.current;
        const isNewDay = prev.lastStudyDate !== todayKey;
        const diff = isNewDay ? getDateDiffDays(prev.lastStudyDate, todayKey) : 0;
        const nextStreak =
          prev.streakDays === 0 ? 1 : isNewDay ? (diff === 1 ? prev.streakDays + 1 : 1) : prev.streakDays;
        const nextPrefs: Preferences = {
          ...prev,
          lastStudyDate: todayKey,
          streakDays: nextStreak,
          todayStudyMinutes: Math.min(1440, (isNewDay ? 0 : prev.todayStudyMinutes) + wholeMins),
          totalStudyMinutes: Math.min(10000000, prev.totalStudyMinutes + wholeMins),
        };
        prefsRef.current = nextPrefs;
        setPrefs(nextPrefs);
        schedulePrefsCloudSave(nextPrefs);

        if (nextStreak !== prev.streakDays && [3, 7, 14, 30, 60, 100].includes(nextStreak)) {
          pushNotification({
            title: `${nextStreak}-day learning streak!`,
            description: 'Awesome consistency — keep your momentum going.',
            category: 'streak',
          });
        }
      }

      if (watchSecBufferRef.current >= 10) {
        const flushedSec = Math.min(14400, Math.trunc(watchSecBufferRef.current));
        watchSecBufferRef.current = 0;
        const sessionId = makeSafeId('ss');
        const dateKey = getLocalDateKey();
        const courseId = prefsRef.current.activeCourseId || '';
        const newSession: StudySession = {
          id: sessionId,
          courseId,
          lessonId,
          dateKey,
          durationSec: flushedSec,
          source: 'youtube_player',
          recordedAt: Date.now(),
        };
        setStudySessions((prev) => [...prev.slice(-199), newSession]);

        const user = authUserRef.current;
        if (user && user.emailVerified) {
          void setDoc(doc(db, 'users', user.uid, 'studySessions', sessionId), {
            ownerId: user.uid,
            id: sessionId,
            courseId: courseId.slice(0, 128),
            lessonId: lessonId.slice(0, 128),
            dateKey,
            durationSec: flushedSec,
            source: 'youtube_player',
            recordedAt: serverTimestamp(),
          }).catch((err) => console.error('Study session write error:', err));
        }
      }
    },
    [pushNotification, schedulePrefsCloudSave]
  );

  // Rich Notes handlers
  const handleCreateRichNote = useCallback(
    (note: RichNoteDoc) => {
      const next = [note, ...richNotesRef.current];
      richNotesRef.current = next;
      setRichNotes(next);
      scheduleRichNoteCloudSave(note, true);
    },
    [scheduleRichNoteCloudSave]
  );

  const handleUpdateRichNote = useCallback(
    (note: RichNoteDoc) => {
      const next = richNotesRef.current.map((n) => (n.id === note.id ? note : n));
      richNotesRef.current = next;
      setRichNotes(next);
      scheduleRichNoteCloudSave(note);
    },
    [scheduleRichNoteCloudSave]
  );

  const handleDeleteRichNote = useCallback(
    (noteId: string) => {
      openConfirm({
        title: 'Delete note?',
        body: 'This note will be permanently deleted.',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: () => {
          const next = richNotesRef.current.filter((n) => n.id !== noteId);
          richNotesRef.current = next;
          setRichNotes(next);
          const user = authUserRef.current;
          if (user && user.emailVerified && cloudNoteIdsRef.current.has(noteId)) {
            void deleteDoc(doc(db, 'users', user.uid, 'richNotes', noteId))
              .then(() => cloudNoteIdsRef.current.delete(noteId))
              .catch((err) => console.error('Delete note error:', err));
          }
          notify('Note deleted.', 'info');
        },
      });
    },
    [notify, openConfirm]
  );

  // Navigation & Course Actions
  const handleNavigate = useCallback((view: AppView) => {
    setMobileNavOpen(false);
    if (view !== 'learn') setFocusMode(false);
    setCurrentView(view);
  }, []);

  const handleOpenCourse = useCallback(
    (courseId: string, lessonId?: string, seekSec?: number | null) => {
      const target = coursesRef.current.find((c) => c.id === courseId);
      if (!target) return;
      const chosenLessonId =
        lessonId && target.lessons.some((l) => l.id === lessonId)
          ? lessonId
          : target.lastLessonId && target.lessons.some((l) => l.id === target.lastLessonId)
            ? target.lastLessonId
            : target.lessons[0]?.id || '';
      if (currentView !== 'learn') setPreviousView(currentView);
      handleUpdateCourse({ ...target, lastAccessedAt: Date.now(), lastLessonId: chosenLessonId }, false);
      handleUpdatePrefs({ activeCourseId: target.id, activeLessonId: chosenLessonId });
      setPendingSeekSec(typeof seekSec === 'number' ? seekSec : null);
      setMobileNavOpen(false);
      setCurrentView('learn');
    },
    [currentView, handleUpdateCourse, handleUpdatePrefs]
  );

  const handleCreateCourse = useCallback(
    (course: Course) => {
      const safeCourse: Course = {
        ...course,
        id: course.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || makeSafeId('c'),
        createdAtMs: course.createdAtMs || Date.now(),
        lastAccessedAt: Date.now(),
      };
      const next = [safeCourse, ...coursesRef.current];
      coursesRef.current = next;
      setCourses(next);
      scheduleCourseCloudSave(safeCourse, true);
      handleUpdatePrefs({
        activeCourseId: safeCourse.id,
        activeLessonId: safeCourse.lessons[0]?.id || '',
      });
      setPreviousView('dashboard');
      setCurrentView('learn');
      pushNotification({
        title: 'Course created',
        description: `"${safeCourse.title}" is ready with ${safeCourse.lessons.length} lessons.`,
        category: 'progress',
        courseId: safeCourse.id,
      });
      notify(`Created "${safeCourse.title}".`, 'success');
    },
    [handleUpdatePrefs, notify, pushNotification, scheduleCourseCloudSave]
  );

  const handleDuplicateCourse = useCallback(
    (courseId: string) => {
      const orig = coursesRef.current.find((c) => c.id === courseId);
      if (!orig) return;
      const clonedLessons = orig.lessons.map((l) => ({
        ...l,
        id: makeSafeId('l'),
        completed: false,
        bookmarked: false,
        notes: [],
        scratchpad: '',
      }));
      const copy: Course = {
        ...orig,
        id: makeSafeId('c'),
        title: `${orig.title} (Copy)`.slice(0, 260),
        archived: false,
        createdAtMs: Date.now(),
        lastAccessedAt: Date.now(),
        lastLessonId: clonedLessons[0]?.id || '',
        lastPositionSec: 0,
        lessons: clonedLessons,
        objectives: (orig.objectives || []).map((o) => ({ ...o, id: makeSafeId('obj'), completed: false })),
      };
      const next = [copy, ...coursesRef.current];
      coursesRef.current = next;
      setCourses(next);
      scheduleCourseCloudSave(copy, true);
      notify('Duplicated course.', 'success');
    },
    [notify, scheduleCourseCloudSave]
  );

  const handleToggleArchive = useCallback(
    (courseId: string) => {
      const orig = coursesRef.current.find((c) => c.id === courseId);
      if (!orig) return;
      const updated: Course = { ...orig, archived: !orig.archived };
      const next = coursesRef.current.map((c) => (c.id === courseId ? updated : c));
      coursesRef.current = next;
      setCourses(next);
      scheduleCourseCloudSave(updated, true);
      notify(updated.archived ? 'Course archived.' : 'Course restored.', 'info');
    },
    [notify, scheduleCourseCloudSave]
  );

  const handleDeleteCourse = useCallback(
    (courseId: string) => {
      const orig = coursesRef.current.find((c) => c.id === courseId);
      if (!orig) return;
      openConfirm({
        title: 'Delete course?',
        body: `This removes "${orig.title}" and its lessons and objectives.`,
        confirmLabel: 'Delete Course',
        danger: true,
        onConfirm: () => {
          if (courseSaveTimersRef.current[courseId]) {
            window.clearTimeout(courseSaveTimersRef.current[courseId]);
            delete courseSaveTimersRef.current[courseId];
          }
          const next = coursesRef.current.filter((c) => c.id !== courseId);
          coursesRef.current = next;
          setCourses(next);
          if (prefsRef.current.activeCourseId === courseId) {
            const fb = next[0];
            handleUpdatePrefs({
              activeCourseId: fb?.id || '',
              activeLessonId: fb?.lessons[0]?.id || '',
            });
          }
          const user = authUserRef.current;
          if (user && user.emailVerified && cloudCourseIdsRef.current.has(courseId)) {
            void deleteDoc(doc(db, 'users', user.uid, 'courses', courseId))
              .then(() => cloudCourseIdsRef.current.delete(courseId))
              .catch((err) => console.error('Delete course error:', err));
          }
          notify('Course deleted.', 'info');
        },
      });
    },
    [handleUpdatePrefs, notify, openConfirm]
  );

  // Browser notification opt-in
  const handleEnableBrowserNotif = useCallback(async () => {
    if (typeof Notification === 'undefined') {
      notify('Browser notifications are not supported here.', 'warn');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        handleUpdatePrefs({ browserNotifEnabled: true });
        notify(`Daily reminders enabled for ${prefsRef.current.reminderTime}.`, 'success');
      } else {
        handleUpdatePrefs({ browserNotifEnabled: false });
        notify('Notification permission was declined.', 'warn');
      }
    } catch {
      notify('Unable to request notification permission.', 'warn');
    }
  }, [handleUpdatePrefs, notify]);

  // Exports, Backups, Cache Clear, Preferences Reset
  const handleExportCoursesJson = useCallback(() => {
    downloadTextFile(
      `chapterly-courses-${getLocalDateKey()}.json`,
      JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), courses: coursesRef.current }, null, 2),
      'application/json'
    );
    notify('Exported course data.', 'success');
  }, [notify]);

  const handleExportNotesMarkdown = useCallback(() => {
    downloadTextFile(
      `chapterly-notes-${getLocalDateKey()}.md`,
      buildWorkspaceMarkdown(coursesRef.current, richNotesRef.current),
      'text/markdown'
    );
    notify('Exported notes as Markdown.', 'success');
  }, [notify]);

  const handleExportFullBackup = useCallback(() => {
    downloadTextFile(
      `chapterly-backup-${getLocalDateKey()}.json`,
      JSON.stringify(
        {
          version: 2,
          exportedAt: new Date().toISOString(),
          courses: coursesRef.current,
          preferences: prefsRef.current,
          studySessions: studySessionsRef.current,
          richNotes: richNotesRef.current,
          notifications: notificationsRef.current,
        },
        null,
        2
      ),
      'application/json'
    );
    notify('Full backup exported.', 'success');
  }, [notify]);

  const handleImportJsonFile = useCallback(
    async (file: File) => {
      try {
        const parsed = JSON.parse(await file.text()) as unknown;
        const result = validateImportedWorkspace(parsed);
        if (!result.ok || !result.courses) {
          notify(result.error || 'Invalid backup file.', 'error');
          return;
        }
        const totalLessons = result.courses.reduce((acc, c) => acc + c.lessons.length, 0);
        openConfirm({
          title: 'Restore backup?',
          body: `Load ${result.courses.length} course(s) (${totalLessons} lessons) from "${file.name}"?`,
          confirmLabel: 'Restore',
          onConfirm: () => {
            coursesRef.current = result.courses!;
            setCourses(result.courses!);
            if (result.richNotes) {
              richNotesRef.current = result.richNotes;
              setRichNotes(result.richNotes);
            }
            if (result.studySessions) setStudySessions(result.studySessions);
            if (result.notifications) {
              notificationsRef.current = result.notifications;
              setNotifications(result.notifications);
            }
            const nextPrefs: Preferences = {
              ...prefsRef.current,
              ...(result.preferences || {}),
              activeCourseId: result.courses![0]?.id || '',
              activeLessonId: result.courses![0]?.lessons[0]?.id || '',
            };
            prefsRef.current = nextPrefs;
            setPrefs(nextPrefs);
            if (authUserRef.current && authUserRef.current.emailVerified) {
              result.courses!.forEach((c) => scheduleCourseCloudSave(c, true));
              result.richNotes?.forEach((n) => scheduleRichNoteCloudSave(n, true));
              schedulePrefsCloudSave(nextPrefs, true);
            }
            notify('Backup restored.', 'success');
          },
        });
      } catch {
        notify('Could not parse that JSON file.', 'error');
      }
    },
    [notify, openConfirm, scheduleCourseCloudSave, schedulePrefsCloudSave, scheduleRichNoteCloudSave]
  );

  const handleClearCache = useCallback(() => {
    clearPaletteCache();
    localStorage.removeItem(REMINDER_SENT_KEY);
    notify('Cache cleared (courses and notes kept safely).', 'success');
  }, [notify]);

  const handleResetPreferences = useCallback(() => {
    openConfirm({
      title: 'Reset preferences?',
      body: 'Appearance, playback, learning, and notification settings will revert to defaults. Your courses and notes will NOT be deleted.',
      confirmLabel: 'Reset Preferences',
      danger: true,
      onConfirm: () => {
        const next: Preferences = {
          ...DEFAULT_PREFERENCES,
          streakDays: prefsRef.current.streakDays,
          totalStudyMinutes: prefsRef.current.totalStudyMinutes,
          todayStudyMinutes: prefsRef.current.todayStudyMinutes,
          lastStudyDate: prefsRef.current.lastStudyDate,
          activeCourseId: prefsRef.current.activeCourseId,
          activeLessonId: prefsRef.current.activeLessonId,
        };
        prefsRef.current = next;
        setPrefs(next);
        schedulePrefsCloudSave(next, true);
        notify('Preferences reset to defaults.', 'success');
      },
    });
  }, [notify, openConfirm, schedulePrefsCloudSave]);

  // Derived counts
  const counts = useMemo(() => {
    let all = 0;
    let inProgress = 0;
    let completed = 0;
    let lessonNotes = 0;
    courses.forEach((c) => {
      if (!c.archived) {
        all++;
        const st = getCourseProgress(c).status;
        if (st === 'in-progress') inProgress++;
        if (st === 'completed') completed++;
      }
      c.lessons.forEach((l) => { lessonNotes += l.notes.length; });
    });
    return { all, inProgress, completed, notes: richNotes.length + lessonNotes };
  }, [courses, richNotes.length]);

  const activeLessonId = useMemo(() => {
    if (!activeCourse) return '';
    if (activeCourse.lessons.some((l) => l.id === prefs.activeLessonId)) return prefs.activeLessonId;
    if (activeCourse.lessons.some((l) => l.id === activeCourse.lastLessonId)) return activeCourse.lastLessonId;
    return activeCourse.lessons[0]?.id || '';
  }, [activeCourse, prefs.activeLessonId]);

  const canUndo = useMemo(() => {
    if (!activeCourse) return false;
    return (undoStacksRef.current[activeCourse.id]?.length || 0) > 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCourse, undoVersion]);

  const userSummary = useMemo(() => {
    if (!authUser) return null;
    return {
      displayName: authUser.displayName || authUser.email?.split('@')[0] || 'Learner',
      email: authUser.email || '',
      photoURL: authUser.photoURL,
    };
  }, [authUser]);

  return (
    <>
      {/* Full-viewport living video-reactive ambient backdrop */}
      <div className="living-backdrop" aria-hidden="true" />

      <div className="min-h-screen surface-app flex">
        {!focusMode && (
          <Sidebar
            currentView={currentView}
            mobileOpen={mobileNavOpen}
            onCloseMobile={() => setMobileNavOpen(false)}
            onNavigate={handleNavigate}
            counts={counts}
            syncStatus={syncStatus}
            user={userSummary}
            onOpenAuth={() => {
              setAuthError('');
              setAuthModalOpen(true);
            }}
            onSignOut={handleSignOut}
          />
        )}

        <div className="flex-1 min-w-0 flex flex-col min-h-screen mobile-content-pad">
          <TopBar
            currentView={currentView}
            pageTitle={getPageTitle(currentView, activeCourse)}
            focusMode={focusMode}
            hasCourses={courses.length > 0}
            notifications={notifications}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            onBackFromLearn={() => {
              setFocusMode(false);
              setCurrentView(previousView === 'learn' ? 'dashboard' : previousView);
            }}
            onToggleFocusMode={() => setFocusMode((v) => !v)}
            onMarkNotificationRead={handleMarkNotificationRead}
            onMarkAllRead={handleMarkAllRead}
            onDeleteNotification={handleDeleteNotification}
            onClearAllNotifications={handleClearAllNotifications}
            onOpenNotificationTarget={(n) => {
              if (n.courseId) handleOpenCourse(n.courseId, n.lessonId);
            }}
            onResume={() => {
              const target =
                coursesRef.current.find((c) => c.id === prefsRef.current.activeCourseId && !c.archived) ||
                coursesRef.current.find((c) => !c.archived);
              if (target) handleOpenCourse(target.id);
              else handleNavigate('create');
            }}
          />
          <OfflineBanner />

          {currentView === 'dashboard' && (
            <DashboardView
              courses={courses}
              prefs={prefs}
              studySessions={studySessions}
              userName={userSummary?.displayName}
              onOpenCourse={(cid) => handleOpenCourse(cid)}
              onQuickConvert={(url) => {
                setInitialCreateUrl(url);
                setCurrentView('create');
              }}
              onNewCourse={() => handleNavigate('create')}
            />
          )}

          {(currentView === 'courses' || currentView === 'in-progress' || currentView === 'completed') && (
            <CatalogView
              mode={currentView}
              courses={courses}
              onOpenCourse={(cid) => handleOpenCourse(cid)}
              onNewCourse={() => handleNavigate('create')}
              onDuplicateCourse={handleDuplicateCourse}
              onToggleArchive={handleToggleArchive}
              onDeleteCourse={handleDeleteCourse}
            />
          )}

          {currentView === 'create' && (
            <CreateCourseView
              initialUrl={initialCreateUrl}
              defaultMode={prefs.defaultGenerationMode}
              onClearInitialUrl={() => setInitialCreateUrl(undefined)}
              onPreviewVideoId={setPreviewVideoId}
              onCreateCourse={handleCreateCourse}
              onNotify={notify}
            />
          )}

          {currentView === 'notes' && (
            <NotesHubView
              courses={courses}
              richNotes={richNotes}
              onCreateNote={handleCreateRichNote}
              onUpdateNote={handleUpdateRichNote}
              onDeleteNote={handleDeleteRichNote}
              onJumpToCourse={(cid, lid, sec) => handleOpenCourse(cid, lid, sec)}
            />
          )}

          {currentView === 'settings' && (
            <SettingsView
              prefs={prefs}
              user={userSummary}
              syncStatus={syncStatus}
              lastSyncedAt={lastSyncedAt}
              hasGuestCoursesToImport={guestCoursesToImport.length > 0}
              courseCount={courses.length}
              noteCount={counts.notes}
              onImportGuestToCloud={() => void handleImportGuestToCloud()}
              onUpdatePrefs={handleUpdatePrefs}
              onOpenAuth={() => {
                setAuthError('');
                setAuthModalOpen(true);
              }}
              onSignOut={handleSignOut}
              onEnableBrowserNotif={() => void handleEnableBrowserNotif()}
              onExportCoursesJson={handleExportCoursesJson}
              onExportNotesMarkdown={handleExportNotesMarkdown}
              onExportFullBackup={handleExportFullBackup}
              onImportJsonFile={(file) => void handleImportJsonFile(file)}
              onClearCache={handleClearCache}
              onResetPreferences={handleResetPreferences}
            />
          )}

          {currentView === 'learn' && activeCourse && (
            <LearnView
              course={activeCourse}
              activeLessonId={activeLessonId}
              prefs={prefs}
              focusMode={focusMode}
              canUndo={canUndo}
              pendingSeekSec={pendingSeekSec}
              onClearPendingSeek={() => setPendingSeekSec(null)}
              onSelectLesson={(lid) => {
                handleUpdatePrefs({ activeLessonId: lid });
                const cur = coursesRef.current.find((c) => c.id === activeCourse.id);
                if (cur) handleUpdateCourse({ ...cur, lastLessonId: lid, lastAccessedAt: Date.now() }, false);
              }}
              onUpdateCourse={handleUpdateCourse}
              onUndo={handleUndo}
              onUpdatePrefs={handleUpdatePrefs}
              onRecordStudyTick={handleRecordStudyTick}
              onLessonCompleted={handleLessonCompleted}
              onNotify={notify}
              onCheckCelebration={handleCheckCelebration}
              onOpenNotesHub={() => handleNavigate('notes')}
            />
          )}
        </div>

        {!focusMode && (
          <MobileBottomNav
            currentView={currentView}
            onNavigate={handleNavigate}
            notesCount={counts.notes}
          />
        )}

        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onGoogleSignIn={() => void handleGoogleSignIn()}
          onEmailAuth={(email, password, mode) => void handleEmailAuth(email, password, mode)}
          loading={authLoading}
          error={authError}
        />
        <ConfirmModal state={confirmState} onClose={closeConfirm} />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </div>
    </>
  );
}
