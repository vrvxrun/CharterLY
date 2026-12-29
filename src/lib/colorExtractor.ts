import { DynamicPalette } from '../types';
import { apiUrl } from './api';

const PALETTE_CACHE_KEY = 'chapterly_palette_cache_v2';

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360 / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(hn + 1 / 3) * 255),
    Math.round(hue2rgb(hn) * 255),
    Math.round(hue2rgb(hn - 1 / 3) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const to = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

export const DEFAULT_PALETTE: DynamicPalette = {
  videoId: 'default',
  accent: '#0066CC',
  accentHover: '#0052A3',
  accentRgb: '0, 102, 204',
  glowA: 'rgba(10, 132, 255, 0.24)',
  glowB: 'rgba(94, 92, 230, 0.16)',
  glowC: 'rgba(100, 210, 255, 0.14)',
  isDark: false,
};

function readCache(): Record<string, DynamicPalette> {
  try {
    const raw = localStorage.getItem(PALETTE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DynamicPalette>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCache(map: Record<string, DynamicPalette>) {
  try {
    const entries = Object.entries(map).slice(-40);
    localStorage.setItem(PALETTE_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore quota errors
  }
}

export function clearPaletteCache() {
  try {
    localStorage.removeItem(PALETTE_CACHE_KEY);
  } catch {
    // ignore
  }
}

export async function extractVideoPalette(videoId: string): Promise<DynamicPalette> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return DEFAULT_PALETTE;
  const cache = readCache();
  if (cache[videoId]) return cache[videoId];

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Thumbnail load failed'));
      img.src = apiUrl(`/api/youtube/thumbnail?v=${encodeURIComponent(videoId)}`);
    });

    const w = 48;
    const h = 36;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return DEFAULT_PALETTE;
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);

    // 12 hue buckets weighted by saturation & mid-range luminance
    const buckets = Array.from({ length: 12 }, () => ({ weight: 0, hSum: 0, sSum: 0, lSum: 0, count: 0 }));
    let lumSum = 0;
    let totalPixels = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 180) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const [hue, sat, lum] = rgbToHsl(r, g, b);
      lumSum += lum;
      totalPixels++;

      // Ignore near-black, near-white, or washed-out grays
      if (lum < 0.1 || lum > 0.9 || sat < 0.16) continue;
      const idx = Math.floor(hue / 30) % 12;
      const lumWeight = 1 - Math.abs(lum - 0.5) * 1.4;
      const weight = (sat * 1.6 + 0.25) * Math.max(0.2, lumWeight);
      buckets[idx].weight += weight;
      buckets[idx].hSum += hue * weight;
      buckets[idx].sSum += sat * weight;
      buckets[idx].lSum += lum * weight;
      buckets[idx].count++;
    }

    const avgLum = totalPixels > 0 ? lumSum / totalPixels : 0.45;
    const isDarkVideo = avgLum < 0.26;
    const sorted = buckets.filter((b) => b.weight > 0).sort((a, b) => b.weight - a.weight);

    if (sorted.length === 0) {
      const neutral: DynamicPalette = {
        ...DEFAULT_PALETTE,
        videoId,
        accent: '#6E7A8A',
        accentHover: '#525E6D',
        accentRgb: '110, 122, 138',
        glowA: isDarkVideo ? 'rgba(120, 135, 160, 0.13)' : 'rgba(110, 122, 138, 0.18)',
        glowB: isDarkVideo ? 'rgba(90, 105, 130, 0.09)' : 'rgba(148, 163, 184, 0.14)',
        glowC: isDarkVideo ? 'rgba(80, 92, 110, 0.08)' : 'rgba(100, 116, 139, 0.10)',
        isDark: isDarkVideo,
      };
      cache[videoId] = neutral;
      writeCache(cache);
      return neutral;
    }

    const primary = sorted[0];
    const primaryH = primary.hSum / primary.weight;
    const primaryS = Math.max(0.45, Math.min(0.78, primary.sSum / primary.weight));
    const accentL = isDarkVideo ? 0.56 : 0.48;
    const [ar, ag, ab] = hslToRgb(primaryH, primaryS, accentL);
    const [hr, hg, hb] = hslToRgb(primaryH, primaryS, Math.max(0.34, accentL - 0.1));

    const secondary = sorted[1];
    const secondaryH = secondary ? secondary.hSum / secondary.weight : (primaryH + 42) % 360;
    const secondaryS = secondary ? Math.max(0.36, Math.min(0.68, secondary.sSum / secondary.weight)) : primaryS * 0.78;
    const [sr, sg, sb] = hslToRgb(secondaryH, secondaryS, 0.56);

    const tertH = (primaryH + 315) % 360;
    const [tr, tg, tb] = hslToRgb(tertH, primaryS * 0.65, 0.6);

    const alphaScale = isDarkVideo ? 0.62 : 1;
    const palette: DynamicPalette = {
      videoId,
      accent: rgbToHex(ar, ag, ab),
      accentHover: rgbToHex(hr, hg, hb),
      accentRgb: `${ar}, ${ag}, ${ab}`,
      glowA: `rgba(${ar}, ${ag}, ${ab}, ${(0.28 * alphaScale).toFixed(3)})`,
      glowB: `rgba(${sr}, ${sg}, ${sb}, ${(0.20 * alphaScale).toFixed(3)})`,
      glowC: `rgba(${tr}, ${tg}, ${tb}, ${(0.15 * alphaScale).toFixed(3)})`,
      isDark: isDarkVideo,
    };

    cache[videoId] = palette;
    writeCache(cache);
    return palette;
  } catch {
    return DEFAULT_PALETTE;
  }
}
