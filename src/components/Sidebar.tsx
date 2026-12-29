import {
  BookOpen,
  CheckCircle2,
  Clock,
  LayoutDashboard,
  Library,
  LogOut,
  NotebookPen,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import { AppView, SyncStatus } from '../types';

interface SidebarProps {
  currentView: AppView;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (view: AppView) => void;
  counts: { all: number; inProgress: number; completed: number; notes: number };
  syncStatus: SyncStatus;
  user: { displayName: string; email: string; photoURL?: string | null } | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

const SYNC_LABELS: Record<SyncStatus, string> = {
  guest: 'Local Storage',
  syncing: 'Syncing...',
  synced: 'Cloud Synced',
  offline: 'Offline',
  error: 'Sync Issue',
};

export function Sidebar({
  currentView,
  mobileOpen,
  onCloseMobile,
  onNavigate,
  counts,
  syncStatus,
  user,
  onOpenAuth,
  onSignOut,
}: SidebarProps) {
  const navItems: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard; count?: number }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'courses', label: 'My Courses', icon: Library, count: counts.all || undefined },
    { id: 'in-progress', label: 'In Progress', icon: Clock, count: counts.inProgress || undefined },
    { id: 'completed', label: 'Completed', icon: CheckCircle2, count: counts.completed || undefined },
    { id: 'notes', label: 'Notes', icon: NotebookPen, count: counts.notes || undefined },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const displayName = user ? user.displayName : 'Guest';
  const subtitle = user ? user.email : 'Sign in to sync';
  const initials = displayName.slice(0, 2).toUpperCase();

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
        />
      )}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 lg:z-30 h-screen w-64 shrink-0 surface-sidebar border-r flex flex-col justify-between transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Header */}
          <div className="h-14 lg:h-16 px-5 flex items-center justify-between border-b border-theme shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="flex items-center gap-2.5 text-left group whitespace-nowrap"
            >
              <span className="w-8 h-8 rounded-xl bg-accent flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4 text-white" />
              </span>
              <span className="font-bold text-[17px] tracking-tight">
                Chapter<span className="text-accent">ly</span>
              </span>
            </button>
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 lg:hidden text-muted"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Secondary Action */}
          <div className="px-4 pt-4 pb-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('create')}
              className="w-full py-2.5 px-4 rounded-2xl surface-elevated border border-[var(--border-glass-strong)] text-primary text-xs font-semibold flex items-center justify-center gap-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition"
            >
              <Plus className="w-4 h-4" />
              <span>New Course</span>
            </button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = currentView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition ${
                    active
                      ? 'bg-accent-soft text-accent font-semibold'
                      : 'text-muted hover:text-primary hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className="text-[11px] font-mono tabular-nums opacity-75 shrink-0">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Account & Sync Footer */}
        <div className="p-3 border-t border-theme shrink-0">
          <div className="rounded-2xl surface-elevated border border-theme p-2.5 flex items-center gap-2.5">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-accent-soft text-accent text-xs font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
            )}
            <button
              type="button"
              onClick={user ? () => onNavigate('settings') : onOpenAuth}
              className="flex-1 min-w-0 text-left"
            >
              <div className="text-xs font-semibold truncate">{displayName}</div>
              <div className="text-[10px] text-muted truncate">
                {user ? SYNC_LABELS[syncStatus] : subtitle}
              </div>
            </button>
            {user && (
              <button
                type="button"
                onClick={onSignOut}
                className="p-1.5 rounded-lg text-muted hover:text-rose-500 transition shrink-0"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
