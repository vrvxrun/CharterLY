import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  CheckCheck,
  Maximize2,
  Menu,
  Minimize2,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { AppNotification, AppView } from '../types';
import { formatRelativeTime } from '../lib/utils';
import { PWAInstallHeaderButton } from './PWAInstallUI';

interface TopBarProps {
  currentView: AppView;
  pageTitle: string;
  focusMode: boolean;
  hasCourses: boolean;
  notifications: AppNotification[];
  onOpenMobileNav: () => void;
  onBackFromLearn: () => void;
  onToggleFocusMode: () => void;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDeleteNotification: (id: string) => void;
  onClearAllNotifications: () => void;
  onOpenNotificationTarget: (notif: AppNotification) => void;
  onResume: () => void;
}

export function TopBar({
  currentView,
  pageTitle,
  focusMode,
  hasCourses,
  notifications,
  onOpenMobileNav,
  onBackFromLearn,
  onToggleFocusMode,
  onMarkNotificationRead,
  onMarkAllRead,
  onDeleteNotification,
  onClearAllNotifications,
  onOpenNotificationTarget,
  onResume,
}: TopBarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Badge count STRICTLY reflects unread notifications only.
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, []);

  const isLearn = currentView === 'learn';

  return (
    <header className="sticky top-0 z-30 safe-top-pad min-h-[calc(3.5rem+env(safe-area-inset-top))] lg:min-h-0 lg:h-16 surface-topbar border-b px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        {!focusMode && (
          <button
            type="button"
            onClick={onOpenMobileNav}
            className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 lg:hidden text-muted shrink-0"
            aria-label="Open navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        {isLearn && (
          <button
            type="button"
            onClick={onBackFromLearn}
            className="p-2 rounded-xl surface-elevated border border-theme hover:opacity-85 transition shrink-0"
            title="Back"
            aria-label="Back to previous view"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <h1 className="text-[15px] sm:text-base font-semibold tracking-tight truncate">
          {pageTitle}
        </h1>
      </div>

      <div className="flex items-center gap-2 shrink-0" ref={panelRef}>
        {isLearn && (
          <button
            type="button"
            onClick={onToggleFocusMode}
            className={`px-3 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
              focusMode
                ? 'bg-accent border-transparent'
                : 'surface-elevated border-theme hover:opacity-90'
            }`}
            title="Toggle Focus Mode (F)"
          >
            {focusMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{focusMode ? 'Exit Focus' : 'Focus'}</span>
          </button>
        )}

        <PWAInstallHeaderButton />

        {/* Notifications Bell with TRUE Unread Lifecycle */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            className="relative p-2 rounded-full surface-elevated border border-theme hover:opacity-90 transition"
            aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
            title="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span
                className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#FF3B30] text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-sm font-mono tabular-nums"
                data-testid="notif-badge"
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-3xl surface-modal border p-4 z-50 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold tracking-tight">Notifications</h3>
                  <p className="text-[11px] text-muted">
                    {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-accent-soft text-accent hover:opacity-85 transition flex items-center gap-1"
                    >
                      <CheckCheck className="w-3 h-3" />
                      <span>Read all</span>
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearAllNotifications}
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold surface-elevated border border-theme text-muted hover:text-rose-500 transition"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="p-1 rounded-full text-muted hover:opacity-80"
                    aria-label="Close notifications"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto flex flex-col gap-1.5 pr-0.5">
                {notifications.length === 0 ? (
                  <div className="py-8 text-center">
                    <Bell className="w-6 h-6 mx-auto text-muted opacity-40 mb-2" />
                    <p className="text-xs font-semibold">No notifications yet</p>
                    <p className="text-[11px] text-muted mt-0.5">
                      Course progress, lesson completions, and reminders appear here.
                    </p>
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`group rounded-2xl p-3 border transition flex items-start gap-2.5 ${
                        n.read
                          ? 'surface-elevated/50 border-theme opacity-80'
                          : 'bg-accent-soft border-accent/25'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (!n.read) onMarkNotificationRead(n.id);
                          onOpenNotificationTarget(n);
                          if (n.courseId) setNotifOpen(false);
                        }}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />}
                          <span className="text-xs font-semibold truncate">{n.title}</span>
                        </div>
                        <p className="text-[11px] text-muted mt-0.5 leading-snug line-clamp-2">
                          {n.description}
                        </p>
                        <span className="text-[10px] text-muted mt-1 block">
                          {formatRelativeTime(n.createdAt)}
                        </span>
                      </button>
                      <div className="flex flex-col items-center gap-1 shrink-0">
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => onMarkNotificationRead(n.id)}
                            className="p-1 rounded-lg text-[10px] text-accent hover:bg-black/5 dark:hover:bg-white/10"
                            title="Mark as read"
                            aria-label="Mark as read"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteNotification(n.id)}
                          className="p-1 rounded-lg text-muted hover:text-rose-500 transition"
                          title="Delete notification"
                          aria-label="Delete notification"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {!isLearn && hasCourses && (
          <button
            type="button"
            onClick={onResume}
            className="px-3.5 py-1.5 rounded-full bg-accent text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Play className="w-3 h-3 fill-current" />
            <span className="hidden sm:inline">Resume</span>
          </button>
        )}
      </div>
    </header>
  );
}
