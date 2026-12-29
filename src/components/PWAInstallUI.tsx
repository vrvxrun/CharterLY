import { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

function IOSInstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-sm surface-modal border rounded-t-3xl sm:rounded-3xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-2xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold tracking-tight">Install Chapterly on iPhone / iPad</h3>
              <p className="text-[11px] text-muted">Runs fullscreen with offline notes & courses</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full surface-elevated text-muted hover:opacity-80 shrink-0"
            aria-label="Close install instructions"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="text-xs text-primary space-y-2.5 bg-black/[0.03] dark:bg-white/[0.04] rounded-2xl p-3.5 border border-theme">
          <li className="flex items-start gap-2">
            <span className="w-5 h-5 rounded-full bg-accent text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              1
            </span>
            <span>
              Tap the <strong className="inline-flex items-center gap-1"><Share className="w-3 h-3 inline" /> Share</strong> button in Safari&apos;s toolbar.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="w-5 h-5 rounded-full bg-accent text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              2
            </span>
            <span>
              Scroll down and tap <strong>Add to Home Screen</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="w-5 h-5 rounded-full bg-accent text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              3
            </span>
            <span>
              Tap <strong>Add</strong> in the top right corner to launch Chapterly as an app.
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-2xl bg-accent text-xs font-semibold"
        >
          Got it
        </button>
      </div>
    </div>
  );
}

/**
 * Subtle header install action (only shows when installable or on iOS Safari and not dismissed/installed).
 */
export function PWAInstallHeaderButton() {
  const { isInstallable, isInstalled, isIOS, dismissed, install, dismiss } = usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  if (isInstalled || dismissed || (!isInstallable && !isIOS)) return null;

  return (
    <>
      <div className="inline-flex items-center rounded-full surface-elevated border border-theme overflow-hidden shrink-0">
        <button
          type="button"
          onClick={() => (isInstallable ? void install() : setIosGuideOpen(true))}
          className="px-2.5 py-1.5 text-[11px] font-semibold flex items-center gap-1.5 text-primary hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition whitespace-nowrap"
          aria-label="Install Chapterly App"
          title="Install Chapterly App"
        >
          <Download className="w-3.5 h-3.5 text-accent shrink-0" />
          <span className="hidden sm:inline">Install App</span>
        </button>
        <button
          type="button"
          onClick={dismiss}
          className="pr-2 pl-1 py-1.5 text-muted hover:text-primary transition"
          aria-label="Dismiss install prompt"
          title="Dismiss"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
      <IOSInstallSheet open={iosGuideOpen} onClose={() => setIosGuideOpen(false)} />
    </>
  );
}

/**
 * Settings page install control (always shows status/action cleanly even if header pill was dismissed).
 */
export function PWAInstallSettingsCard() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  if (isInstalled) {
    return (
      <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold whitespace-nowrap">
        Installed
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isInstallable) void install();
          else setIosGuideOpen(true);
        }}
        className="px-3.5 py-2 rounded-xl surface-elevated border border-[var(--border-glass-strong)] text-xs font-semibold flex items-center gap-1.5 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5 text-accent" />
        <span>{isInstallable ? 'Install Chapterly App' : isIOS ? 'Add to Home Screen' : 'How to Install'}</span>
      </button>
      <IOSInstallSheet open={iosGuideOpen} onClose={() => setIosGuideOpen(false)} />
    </>
  );
}

/**
 * Non-intrusive offline connectivity banner.
 */
export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] lg:top-16 z-20 px-4 py-2 bg-amber-500/95 text-white text-xs font-semibold flex items-center justify-center gap-2 backdrop-blur-md shadow-sm"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline — Saved local courses &amp; notes stay available. Sync resumes when reconnected.</span>
    </div>
  );
}
