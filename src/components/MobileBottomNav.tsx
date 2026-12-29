import { Home, Library, NotebookPen, PlusCircle, Settings } from 'lucide-react';
import { AppView } from '../types';

interface MobileBottomNavProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  notesCount?: number;
}

export function MobileBottomNav({ currentView, onNavigate, notesCount }: MobileBottomNavProps) {
  const items: Array<{
    id: AppView;
    label: string;
    icon: typeof Home;
    match: AppView[];
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Home', icon: Home, match: ['dashboard'] },
    { id: 'courses', label: 'Courses', icon: Library, match: ['courses', 'in-progress', 'completed', 'learn'] },
    { id: 'create', label: 'Import', icon: PlusCircle, match: ['create'] },
    { id: 'notes', label: 'Notes', icon: NotebookPen, match: ['notes'], badge: notesCount },
    { id: 'settings', label: 'Settings', icon: Settings, match: ['settings'] },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 surface-topbar border-t border-theme pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.match.includes(currentView);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative min-h-[44px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition active:scale-95 ${
                active ? 'text-accent' : 'text-muted hover:text-primary'
              }`}
            >
              <span
                className={`relative px-3 py-1 rounded-full transition ${
                  active ? 'bg-accent-soft' : ''
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute -top-0.5 right-1 min-w-[14px] h-[14px] px-1 rounded-full bg-accent text-white text-[9px] font-bold flex items-center justify-center leading-none">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </span>
              <span className="leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
