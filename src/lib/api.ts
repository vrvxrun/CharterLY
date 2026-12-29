/**
 * Configurable API base URL helper.
 * - On the website (default), VITE_API_BASE_URL is empty, so relative `/api/...` routes are used.
 * - In packaged mobile apps (Capacitor Android/iOS), set VITE_API_BASE_URL to the deployed HTTPS
 *   Node/Express backend proxy URL (e.g. https://your-chapterly-server.run.app).
 */
const RAW_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
export const API_BASE_URL = RAW_BASE.trim().replace(/\/+$/, '');

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

export function isNativeCapacitor(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (typeof w.Capacitor?.isNativePlatform === 'function') {
    return w.Capacitor.isNativePlatform();
  }
  return (
    window.location.protocol === 'capacitor:' ||
    (window.location.hostname === 'localhost' && /Android|iPhone|iPad/i.test(navigator.userAgent))
  );
}

export function isAndroidWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /;\s*wv\)|Version\/\d+\.\d+.*Chrome\/\d+.*Mobile/i.test(ua) || isNativeCapacitor();
}
