import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number.parseInt(process.env.PORT || '3000', 10) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Active model aliases per @google/genai guidelines
const PRIMARY_MODEL = 'gemini-helium';
const FALLBACK_MODELS = ['gemini-3.5-flash-lite'];

const YT_CLIENT_CONTEXT = {
  client: {
    clientName: 'WEB',
    clientVersion: '2.20250101.00.00',
    hl: 'en',
    gl: 'US',
  },
};

function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function hasYouTubeApiKey(): boolean {
  return Boolean(process.env.YOUTUBE_DATA_API_KEY && process.env.YOUTUBE_DATA_API_KEY.trim().length > 0);
}

function redactSecrets(input: unknown): string {
  let out = String(input ?? '');
  const keys = [process.env.GEMINI_API_KEY?.trim(), process.env.YOUTUBE_DATA_API_KEY?.trim()];
  for (const key of keys) {
    if (key) out = out.split(key).join('[REDACTED]');
  }
  out = out.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]');
  out = out.replace(
    /(api[_-]?key|x-goog-api-key|authorization)\s*[:=]\s*['"]?[A-Za-z0-9._+/=-]{8,}['"]?/gi,
    '$1=[REDACTED]'
  );
  return out;
}

let cachedAi: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  if (!hasGeminiKey()) return null;
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY!.trim(),
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

// ============================================================
// Timestamp, Duration & Source Parsing Helpers
// ============================================================
function parseTimestampToken(token: string): number | null {
  const cleaned = String(token || '')
    .trim()
    .replace(/,/g, '.')
    .split('.')[0];
  if (!cleaned) return null;
  const parts = cleaned.split(':').map((n) => Number.parseInt(n, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    const [m, s] = parts;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  if (parts.length === 3) {
    const [h, m, s] = parts;
    if (m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }
  return null;
}

function parseIsoDuration(iso: string): number | null {
  const m = String(iso || '').match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return null;
  const h = Number.parseInt(m[1] || '0', 10);
  const min = Number.parseInt(m[2] || '0', 10);
  const s = Number.parseInt(m[3] || '0', 10);
  const total = h * 3600 + min * 60 + s;
  return total > 0 ? total : null;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
    : `${m}:${String(rem).padStart(2, '0')}`;
}

function cleanText(str: string): string {
  return String(str || '').replace(/\s+/g, ' ').trim();
}

function normalizeForMatch(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractYouTubeId(input: string): string | null {
  const val = String(input || '').trim();
  if (!val) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(val)) return val;
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtube\.com\/watch\?.+&v=)([a-zA-Z0-9_-]{11})/,
    /youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/live\/([a-zA-Z0-9_-]{11})/,
    /music\.youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = val.match(re);
    if (m && m[1]) return m[1];
  }
  return null;
}

interface ParsedChapter {
  title: string;
  startSec: number;
}

interface SourceSegment {
  id: string;
  startSec: number;
  endSec: number | null;
  text: string;
}

function parseChaptersFromText(rawText: string): ParsedChapter[] {
  const lines = String(rawText || '').split(/\r?\n/);
  const tsLineRe = /^(?:[\s•·\-*–—|]*)(?:\d+[.)]\s*)?(?:\(|\[)?(\d{1,2}:\d{2}(?::\d{2})?)(?:\)|\])?\s*(?:[\-–—:|•·]\s*)?(.+)$/;
  const tsEndRe = /^(.+?)\s+(?:[\-–—:|]\s*)(?:\(|\[)?(\d{1,2}:\d{2}(?::\d{2})?)(?:\)|\])?$/;
  const raw: ParsedChapter[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let m = trimmed.match(tsLineRe);
    if (m) {
      const startSec = parseTimestampToken(m[1]);
      const title = cleanText(m[2].replace(/[\-–—:|]+$/, ''));
      if (startSec !== null && title.length >= 2 && title.length <= 160 && !/^https?:\/\//i.test(title)) {
        raw.push({ startSec, title });
      }
      continue;
    }
    m = trimmed.match(tsEndRe);
    if (m) {
      const startSec = parseTimestampToken(m[2]);
      const title = cleanText(m[1].replace(/^[\s•·\-*–—|\d.)]+/, ''));
      if (startSec !== null && title.length >= 2 && title.length <= 160 && !/^https?:\/\//i.test(title)) {
        raw.push({ startSec, title });
      }
    }
  }

  raw.sort((a, b) => a.startSec - b.startSec);
  const deduped: ParsedChapter[] = [];
  for (const ch of raw) {
    const prev = deduped[deduped.length - 1];
    if (prev && (prev.startSec === ch.startSec || normalizeForMatch(prev.title) === normalizeForMatch(ch.title))) {
      continue;
    }
    deduped.push(ch);
  }
  return deduped.length >= 2 ? deduped : [];
}

function parseSrtOrVtt(lines: string[]): Array<{ startSec: number; endSec: number | null; text: string }> {
  const rangeRe = /^(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)/;
  const entries: Array<{ startSec: number; endSec: number | null; text: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(rangeRe);
    if (!m) continue;
    const startSec = parseTimestampToken(m[1]);
    const endSec = parseTimestampToken(m[2]);
    if (startSec === null) continue;
    const textParts: string[] = [];
    let j = i + 1;
    while (j < lines.length && lines[j] !== '' && !rangeRe.test(lines[j])) {
      if (!/^\d+$/.test(lines[j])) {
        textParts.push(lines[j].replace(/<[^>]+>/g, ''));
      }
      j++;
    }
    const text = cleanText(textParts.join(' '));
    if (text) {
      entries.push({
        startSec,
        endSec: endSec !== null && endSec >= startSec ? endSec : null,
        text,
      });
    }
    i = j - 1;
  }
  return entries;
}

function parseSourceSegments(
  rawText: string,
  mode: 'transcript' | 'chapters'
): { segments: SourceSegment[]; warnings: string[] } {
  const warnings: string[] = [];
  let rawEntries: Array<{ startSec: number; endSec: number | null; text: string }> = [];

  if (mode === 'transcript') {
    const rawLines = String(rawText || '').replace(/\r\n/g, '\n').split('\n').map((l) => l.trim());
    if (rawLines.some((l) => l.includes('-->'))) {
      rawEntries = parseSrtOrVtt(rawLines);
    } else {
      const lines = rawLines.filter(Boolean);
      const tsOnlyRe = /^(?:\(|\[)?(\d{1,2}:\d{2}(?::\d{2})?)(?:\)|\])?$/;
      const inlineTsRe = /^(?:\(|\[)?(\d{1,2}:\d{2}(?::\d{2})?)(?:\)|\])?\s*(?:[\-–—:|]\s*)?(.+)$/;
      for (let i = 0; i < lines.length; i++) {
        const mOnly = lines[i].match(tsOnlyRe);
        if (mOnly) {
          const startSec = parseTimestampToken(mOnly[1]);
          if (startSec === null) continue;
          const chunk: string[] = [];
          let j = i + 1;
          while (j < lines.length && !tsOnlyRe.test(lines[j]) && !inlineTsRe.test(lines[j])) {
            chunk.push(lines[j]);
            j++;
          }
          const text = cleanText(chunk.join(' '));
          if (text) rawEntries.push({ startSec, endSec: null, text });
          i = j - 1;
          continue;
        }
        const mInline = lines[i].match(inlineTsRe);
        if (mInline) {
          const startSec = parseTimestampToken(mInline[1]);
          const text = cleanText(mInline[2]);
          if (startSec !== null && text) rawEntries.push({ startSec, endSec: null, text });
        }
      }
    }
  } else {
    rawEntries = parseChaptersFromText(rawText).map((c) => ({
      startSec: c.startSec,
      endSec: null,
      text: c.title,
    }));
  }

  rawEntries.sort((a, b) => a.startSec - b.startSec);

  const deduped: Array<{ startSec: number; endSec: number | null; text: string }> = [];
  for (const e of rawEntries) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.startSec === e.startSec) {
      prev.text = mode === 'transcript' ? cleanText(`${prev.text} ${e.text}`) : prev.text;
      continue;
    }
    deduped.push({ ...e });
  }

  let working = deduped;
  if (mode === 'transcript' && deduped.length > 120) {
    const groupCount = Math.ceil(deduped.length / 100);
    const merged: typeof deduped = [];
    for (let i = 0; i < deduped.length; i += groupCount) {
      const slice = deduped.slice(i, i + groupCount);
      merged.push({
        startSec: slice[0].startSec,
        endSec: slice[slice.length - 1].endSec,
        text: cleanText(slice.map((s) => s.text).join(' ')).slice(0, 600),
      });
    }
    working = merged;
    warnings.push(`Condensed ${deduped.length} transcript cues into ${working.length} timestamped segments.`);
  }

  const prefix = mode === 'transcript' ? 'S' : 'C';
  const segments: SourceSegment[] = working.map((e, idx) => ({
    id: `${prefix}${String(idx + 1).padStart(3, '0')}`,
    startSec: e.startSec,
    endSec: e.endSec,
    text: e.text.slice(0, 600),
  }));

  return { segments, warnings };
}

function quoteMatchesSource(anchorQuote: string, sourceSliceText: string): boolean {
  const normQuote = normalizeForMatch(anchorQuote);
  if (!normQuote) return false;
  const normSource = normalizeForMatch(sourceSliceText);
  if (normSource.includes(normQuote)) return true;
  const tokens = normQuote.split(' ').filter((w) => w.length >= 2);
  if (tokens.length === 0) return false;
  const sourceSet = new Set(normSource.split(' '));
  const matched = tokens.filter((t) => sourceSet.has(t)).length;
  return matched / tokens.length >= 0.7;
}

// ============================================================
// Multi-Layer Real YouTube Metadata Fetcher
// Priority: 1. YouTube Data API v3 (if key set)
//           2. YouTube InnerTube /next + /search (no API key needed; returns title, channel, duration, full description, real chapters)
//           3. oEmbed fallback (title, channel, thumbnail)
// ============================================================
interface YouTubeMetadataResult {
  videoId: string;
  title: string;
  channel: string;
  totalDurationSec: number | null;
  thumbnailUrl: string;
  description: string;
  chapters: ParsedChapter[];
  transcriptAvailable: boolean;
  metadataSource: 'youtube-data-api' | 'youtube-innertube' | 'oembed';
  warnings: string[];
}

async function fetchJsonWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 8000): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: controller.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractInnerTubeNextDetails(nextJson: unknown) {
  let title = '';
  let channel = '';
  let description = '';
  let durationFromBarSec: number | null = null;
  const chapters: ParsedChapter[] = [];
  const seenChapters = new Set<string>();

  function walk(node: unknown) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;

    if (!title && obj.videoPrimaryInfoRenderer && typeof obj.videoPrimaryInfoRenderer === 'object') {
      const vpi = obj.videoPrimaryInfoRenderer as { title?: { runs?: Array<{ text?: string }>; simpleText?: string } };
      title = vpi.title?.simpleText || vpi.title?.runs?.map((r) => r.text || '').join('') || '';
    }
    if (!channel && obj.videoOwnerRenderer && typeof obj.videoOwnerRenderer === 'object') {
      const vor = obj.videoOwnerRenderer as { title?: { runs?: Array<{ text?: string }>; simpleText?: string } };
      channel = vor.title?.simpleText || vor.title?.runs?.map((r) => r.text || '').join('') || '';
    }
    if (!description && obj.expandableVideoDescriptionBodyRenderer && typeof obj.expandableVideoDescriptionBodyRenderer === 'object') {
      const evd = obj.expandableVideoDescriptionBodyRenderer as {
        attributedDescriptionBodyText?: { content?: string };
      };
      if (typeof evd.attributedDescriptionBodyText?.content === 'string') {
        description = evd.attributedDescriptionBodyText.content;
      }
    }
    if (obj.macroMarkersListItemRenderer && typeof obj.macroMarkersListItemRenderer === 'object') {
      const m = obj.macroMarkersListItemRenderer as {
        title?: { simpleText?: string; runs?: Array<{ text?: string }> };
        timeDescription?: { simpleText?: string; runs?: Array<{ text?: string }> };
      };
      const chTitle = cleanText(m.title?.simpleText || m.title?.runs?.map((r) => r.text || '').join('') || '');
      const chTime = m.timeDescription?.simpleText || m.timeDescription?.runs?.map((r) => r.text || '').join('') || '';
      const startSec = parseTimestampToken(chTime);
      if (chTitle && startSec !== null) {
        const key = `${startSec}:${normalizeForMatch(chTitle)}`;
        if (!seenChapters.has(key)) {
          seenChapters.add(key);
          chapters.push({ title: chTitle.slice(0, 160), startSec });
        }
      }
    }
    if (obj.multiMarkersPlayerBarRenderer && typeof obj.multiMarkersPlayerBarRenderer === 'object') {
      const bar = obj.multiMarkersPlayerBarRenderer as {
        markersMap?: Array<{
          key?: string;
          value?: {
            chapters?: Array<{
              chapterRenderer?: { timeRangeStartMillis?: number | string };
            }>;
          };
        }>;
      };
      if (Array.isArray(bar.markersMap)) {
        for (const entry of bar.markersMap) {
          const chs = entry.value?.chapters;
          if (Array.isArray(chs) && chs.length > 0) {
            const last = chs[chs.length - 1]?.chapterRenderer?.timeRangeStartMillis;
            if (last !== undefined) {
              const sec = Math.floor(Number(last) / 1000);
              if (Number.isFinite(sec) && sec > 0) durationFromBarSec = sec;
            }
          }
        }
      }
    }

    for (const k of Object.keys(obj)) {
      walk(obj[k]);
    }
  }

  walk(nextJson);
  chapters.sort((a, b) => a.startSec - b.startSec);
  const dedupedChapters: ParsedChapter[] = [];
  for (const ch of chapters) {
    const prev = dedupedChapters[dedupedChapters.length - 1];
    if (prev && prev.startSec === ch.startSec) continue;
    dedupedChapters.push(ch);
  }
  return { title: cleanText(title), channel: cleanText(channel), description, chapters: dedupedChapters, durationFromBarSec };
}

function extractDurationFromSearch(searchJson: unknown, targetVideoId: string): {
  durationSec: number | null;
  title: string;
  channel: string;
} {
  let durationSec: number | null = null;
  let title = '';
  let channel = '';

  function walk(node: unknown) {
    if (!node || typeof node !== 'object' || durationSec !== null) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
      const vr = obj.videoRenderer as {
        videoId?: string;
        lengthText?: { simpleText?: string };
        title?: { runs?: Array<{ text?: string }> };
        ownerText?: { runs?: Array<{ text?: string }> };
      };
      if (vr.videoId === targetVideoId) {
        const lenStr = vr.lengthText?.simpleText || '';
        const parsed = parseTimestampToken(lenStr);
        if (parsed !== null && parsed > 0) durationSec = parsed;
        title = cleanText(vr.title?.runs?.map((r) => r.text || '').join('') || '');
        channel = cleanText(vr.ownerText?.runs?.map((r) => r.text || '').join('') || '');
        return;
      }
    }
    for (const k of Object.keys(obj)) walk(obj[k]);
  }

  walk(searchJson);
  return { durationSec, title, channel };
}

async function fetchYouTubeMetadata(videoId: string): Promise<{ ok: true; metadata: YouTubeMetadataResult } | { ok: false; status: number; code: string; message: string }> {
  const canonicalUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  const warnings: string[] = [];

  // Layer 1: Official YouTube Data API v3 (if key is configured in Secrets)
  if (hasYouTubeApiKey()) {
    const apiKey = process.env.YOUTUBE_DATA_API_KEY!.trim();
    const apiUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(apiKey)}`;
    const data = (await fetchJsonWithTimeout(apiUrl)) as {
      items?: Array<{
        snippet?: {
          title?: string;
          channelTitle?: string;
          description?: string;
          thumbnails?: { maxres?: { url?: string }; high?: { url?: string }; medium?: { url?: string } };
        };
        contentDetails?: { duration?: string };
        status?: { embeddable?: boolean; privacyStatus?: string };
      }>;
    } | null;

    if (data && Array.isArray(data.items)) {
      if (data.items.length === 0) {
        return {
          ok: false,
          status: 404,
          code: 'VIDEO_UNAVAILABLE',
          message: 'This YouTube video is private, deleted, or unavailable.',
        };
      }
      const item = data.items[0];
      if (item.status?.embeddable === false) {
        warnings.push('The video owner disabled third-party embedding; playback may need to open on YouTube.');
      }
      const desc = String(item.snippet?.description || '');
      const chapters = parseChaptersFromText(desc);
      const bestThumb =
        item.snippet?.thumbnails?.maxres?.url ||
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        thumbnailUrl;
      return {
        ok: true,
        metadata: {
          videoId,
          title: cleanText(item.snippet?.title || 'Untitled Video').slice(0, 220),
          channel: cleanText(item.snippet?.channelTitle || 'YouTube').slice(0, 140),
          totalDurationSec: parseIsoDuration(item.contentDetails?.duration || ''),
          thumbnailUrl: bestThumb,
          description: desc.slice(0, 12000),
          chapters,
          transcriptAvailable: false,
          metadataSource: 'youtube-data-api',
          warnings,
        },
      };
    }
  }

  // Layer 2: YouTube public InnerTube (/next + /search) + oEmbed in parallel
  const [nextRes, searchRes, oembedRes, noembedRes] = await Promise.all([
    fetchJsonWithTimeout('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoId, context: YT_CLIENT_CONTEXT }),
    }),
    fetchJsonWithTimeout('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: videoId, context: YT_CLIENT_CONTEXT }),
    }),
    fetchJsonWithTimeout(`https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`),
    fetchJsonWithTimeout(`https://noembed.com/embed?url=${encodeURIComponent(canonicalUrl)}`),
  ]);

  const nextDetails = nextRes ? extractInnerTubeNextDetails(nextRes) : null;
  const searchDetails = searchRes ? extractDurationFromSearch(searchRes, videoId) : null;
  const oembed = oembedRes as { title?: string; author_name?: string; thumbnail_url?: string } | null;
  const noembed = noembedRes as { title?: string; author_name?: string; thumbnail_url?: string; error?: string } | null;

  const title =
    nextDetails?.title ||
    oembed?.title ||
    (noembed && !noembed.error ? noembed.title : '') ||
    searchDetails?.title ||
    '';

  if (!title) {
    return {
      ok: false,
      status: 404,
      code: 'VIDEO_UNAVAILABLE',
      message: 'This YouTube video could not be found. It may be private, deleted, or restricted.',
    };
  }

  const channel =
    nextDetails?.channel ||
    oembed?.author_name ||
    (noembed && !noembed.error ? noembed.author_name : '') ||
    searchDetails?.channel ||
    'YouTube';

  const description = nextDetails?.description || '';
  const chaptersFromNext = nextDetails?.chapters || [];
  const chaptersFromDesc = parseChaptersFromText(description);
  const chapters = chaptersFromNext.length >= chaptersFromDesc.length ? chaptersFromNext : chaptersFromDesc;

  const totalDurationSec =
    searchDetails?.durationSec ||
    (nextDetails?.durationFromBarSec && nextDetails.durationFromBarSec > 0 ? nextDetails.durationFromBarSec : null) ||
    null;

  if (!totalDurationSec) {
    warnings.push('Exact total duration was not publicly returned; you can enter it manually if needed.');
  }

  const metadataSource: YouTubeMetadataResult['metadataSource'] = nextDetails?.title
    ? 'youtube-innertube'
    : 'oembed';

  return {
    ok: true,
    metadata: {
      videoId,
      title: cleanText(title).slice(0, 220),
      channel: cleanText(channel).slice(0, 140),
      totalDurationSec,
      thumbnailUrl: oembed?.thumbnail_url || thumbnailUrl,
      description: description.slice(0, 12000),
      chapters,
      transcriptAvailable: false,
      metadataSource,
      warnings,
    },
  };
}

// ============================================================
// Zod Request & Strict AI Output Schemas
// ============================================================
const GenerateCourseRequestSchema = z.object({
  videoId: z.string().trim().max(20).optional().default(''),
  url: z.string().trim().max(500).optional().default(''),
  title: z.string().trim().max(260).optional().default(''),
  channel: z.string().trim().max(160).optional().default(''),
  totalDurationSec: z.number().int().positive().max(172800).nullable().optional().default(null),
  description: z.string().trim().max(20000).optional().default(''),
  chapters: z
    .array(z.object({ title: z.string().trim().min(1).max(160), startSec: z.number().int().min(0).max(172800) }))
    .max(200)
    .optional()
    .default([]),
  rawChapters: z.string().trim().max(100000).optional().default(''),
  rawTranscript: z.string().trim().max(300000).optional().default(''),
  targetSections: z.number().int().min(2).max(30).optional().default(8),
  // Backward-compatible legacy fields
  mode: z.enum(['auto', 'transcript', 'chapters', 'syllabus']).optional().default('auto'),
  rawText: z.string().trim().max(300000).optional().default(''),
});

const ObjectivesRequestSchema = z.object({
  title: z.string().trim().min(1).max(260),
  channel: z.string().trim().max(160).optional().default(''),
  description: z.string().trim().max(15000).optional().default(''),
  lessons: z
    .array(
      z.object({
        id: z.string().trim().max(128),
        module: z.string().trim().max(160),
        title: z.string().trim().max(220),
        description: z.string().trim().max(800).optional().default(''),
      })
    )
    .max(120)
    .optional()
    .default([]),
  rawTranscript: z.string().trim().max(200000).optional().default(''),
});

const GroundedCourseSchema = z.object({
  modules: z
    .array(z.object({ name: z.string().trim().min(2).max(120), summary: z.string().trim().min(2).max(320) }))
    .min(1)
    .max(25),
  lessons: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(160),
        moduleName: z.string().trim().min(2).max(120),
        startSegmentId: z.string().trim().regex(/^[CS]\d{3,}$/),
        endSegmentId: z.string().trim().regex(/^[CS]\d{3,}$/),
        description: z.string().trim().min(2).max(500),
        objective: z.string().trim().min(2).max(320),
        anchorQuote: z.string().trim().max(260),
        keyTopics: z.array(z.string().trim().min(1).max(60)).max(6),
      })
    )
    .min(1)
    .max(120),
  objectives: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(140),
        description: z.string().trim().min(5).max(500),
        understand: z.string().trim().min(3).max(300),
        outcome: z.string().trim().min(3).max(300),
        module: z.string().trim().min(2).max(120),
        lessonTitle: z.string().trim().max(160),
      })
    )
    .max(12),
});

const SyllabusCourseSchema = z.object({
  modules: z
    .array(z.object({ name: z.string().trim().min(2).max(120), summary: z.string().trim().min(2).max(320) }))
    .min(1)
    .max(12),
  lessons: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(160),
        moduleName: z.string().trim().min(2).max(120),
        startSec: z.number().int().min(0).max(172800),
        description: z.string().trim().min(2).max(500),
        objective: z.string().trim().min(2).max(320),
        keyTopics: z.array(z.string().trim().min(1).max(60)).max(6),
      })
    )
    .min(2)
    .max(24),
  objectives: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(140),
        description: z.string().trim().min(5).max(500),
        understand: z.string().trim().min(3).max(300),
        outcome: z.string().trim().min(3).max(300),
        module: z.string().trim().min(2).max(120),
        lessonTitle: z.string().trim().max(160),
      })
    )
    .max(12),
});

const ObjectivesOutputSchema = z.object({
  objectives: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(140),
        description: z.string().trim().min(5).max(500),
        understand: z.string().trim().min(3).max(300),
        outcome: z.string().trim().min(3).max(300),
        module: z.string().trim().min(2).max(120),
        lessonTitle: z.string().trim().max(160),
      })
    )
    .min(1)
    .max(12),
});

const OBJECTIVES_JSON_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      description: { type: 'string' },
      understand: { type: 'string' },
      outcome: { type: 'string' },
      module: { type: 'string' },
      lessonTitle: { type: 'string' },
    },
    required: ['title', 'description', 'understand', 'outcome', 'module', 'lessonTitle'],
  },
};

const GROUNDED_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    modules: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, summary: { type: 'string' } },
        required: ['name', 'summary'],
      },
    },
    lessons: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          moduleName: { type: 'string' },
          startSegmentId: { type: 'string' },
          endSegmentId: { type: 'string' },
          description: { type: 'string' },
          objective: { type: 'string' },
          anchorQuote: { type: 'string' },
          keyTopics: { type: 'array', items: { type: 'string' } },
        },
        required: ['title', 'moduleName', 'startSegmentId', 'endSegmentId', 'description', 'objective', 'anchorQuote', 'keyTopics'],
      },
    },
    objectives: OBJECTIVES_JSON_SCHEMA,
  },
  required: ['modules', 'lessons', 'objectives'],
};

const SYLLABUS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    modules: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, summary: { type: 'string' } },
        required: ['name', 'summary'],
      },
    },
    lessons: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          moduleName: { type: 'string' },
          startSec: { type: 'integer' },
          description: { type: 'string' },
          objective: { type: 'string' },
          keyTopics: { type: 'array', items: { type: 'string' } },
        },
        required: ['title', 'moduleName', 'startSec', 'description', 'objective', 'keyTopics'],
      },
    },
    objectives: OBJECTIVES_JSON_SCHEMA,
  },
  required: ['modules', 'lessons', 'objectives'],
};

// Local smart grouping fallback when Gemini is unavailable AND real chapters exist
function inferModuleLabel(title: string, index: number, total: number): string {
  const lower = title.toLowerCase();
  if (/intro|overview|welcome|install|setup|getting started|environment/.test(lower)) {
    return 'Module 1: Setup & Foundations';
  }
  if (/variable|type|string|number|basic|syntax|fundamental|concept|table|key/.test(lower)) {
    return 'Module 2: Core Fundamentals';
  }
  if (/project|build|app|exercise|practice|quiz|demo|example|challenge/.test(lower)) {
    return 'Module 5: Applied Practice & Projects';
  }
  if (/class|oop|object|inherit|advanced|deploy|optim|debug|test|api|file/.test(lower)) {
    return 'Module 4: Intermediate & Advanced';
  }
  const chunk = Math.max(1, Math.ceil(total / 4));
  const num = Math.min(4, Math.floor(index / chunk) + 1);
  const names = [
    'Module 1: Foundations',
    'Module 2: Core Concepts',
    'Module 3: Practical Techniques',
    'Module 4: Deep Dive & Mastery',
  ];
  return names[num - 1];
}

function buildLocalLessonsFromChapters(
  chapters: ParsedChapter[],
  totalDurationSec: number | null
) {
  const lessons = chapters.map((ch, idx) => {
    const next = chapters[idx + 1];
    const endSec = next
      ? Math.max(ch.startSec + 1, next.startSec)
      : totalDurationSec && totalDurationSec > ch.startSec
        ? totalDurationSec
        : null;
    const module = inferModuleLabel(ch.title, idx, chapters.length);
    return {
      id: `ch-${Date.now()}-${idx + 1}`,
      module,
      title: ch.title,
      startSec: ch.startSec,
      endSec,
      durationSec: endSec !== null ? Math.max(1, endSec - ch.startSec) : null,
      endTimeVerified: Boolean(next || totalDurationSec),
      description: `Chapter walkthrough covering ${ch.title}.`,
      objective: `Understand and apply the key ideas from ${ch.title}.`,
      anchorQuote: ch.title,
      keyTopics: [ch.title.split(/[:\-–—]/)[0].trim().slice(0, 48)].filter(Boolean),
      sourceRef: `C${String(idx + 1).padStart(3, '0')} (${formatTime(ch.startSec)})`,
    };
  });

  // Group one objective per module
  const byMod = new Map<string, typeof lessons>();
  for (const l of lessons) {
    if (!byMod.has(l.module)) byMod.set(l.module, []);
    byMod.get(l.module)!.push(l);
  }
  const objectives = Array.from(byMod.entries()).slice(0, 8).map(([mod, list], idx) => ({
    id: `obj-${Date.now()}-${idx + 1}`,
    title: `Master ${mod.replace(/^Module\s+\d+:\s*/i, '')}`,
    description: `Complete the lessons covering ${list.slice(0, 3).map((l) => l.title).join(', ')}${list.length > 3 ? ', and more' : ''}.`,
    understand: `Explain the core concepts introduced in ${mod}.`,
    outcome: `Confidently apply techniques from ${list[0]?.title || mod} in practice.`,
    module: mod,
    lessonId: list[0]?.id || '',
    completed: false,
  }));

  return { lessons, objectives };
}

// ============================================================
// Simple In-Memory Rate Limiter
// ============================================================
const rateHits = new Map<string, number[]>();
function checkRateLimit(req: express.Request, res: express.Response, max = 18, windowMs = 10 * 60 * 1000): boolean {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (rateHits.get(ip) || []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      ok: false,
      code: 'RATE_LIMITED',
      message: `Too many generation requests. Please retry in ${retryAfterSec}s.`,
      retryAfterSec,
    });
    return false;
  }
  recent.push(now);
  rateHits.set(ip, recent);
  return true;
}

function stripJsonFence(text: string): string {
  return String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

async function callGeminiWithFallback(
  inputPrompt: string,
  systemInstruction: string,
  schema: Record<string, unknown>
) {
  const ai = getGeminiClient();
  if (!ai) {
    const err = new Error('GEMINI_API_KEY is not configured in Settings > Secrets.') as Error & {
      status?: number;
      code?: string;
    };
    err.status = 503;
    err.code = 'GEMINI_NOT_CONFIGURED';
    throw err;
  }

  const models = [PRIMARY_MODEL, ...FALLBACK_MODELS];
  let lastErr: unknown = null;

  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const interaction = await ai.interactions.create({
          model,
          input: inputPrompt,
          system_instruction: systemInstruction,
          store: false,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
        });
        const raw = stripJsonFence(interaction.output_text || '');
        if (!raw) throw new Error('Empty output from Gemini.');
        const parsed = JSON.parse(raw);
        return { parsed, modelUsed: model };
      } catch (err) {
        lastErr = err;
        const msg = redactSecrets((err as Error)?.message || err);
        const lower = msg.toLowerCase();
        if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('unauthenticated')) {
          const authErr = new Error('The attached Gemini API key was rejected. Check Settings > Secrets.') as Error & {
            status?: number;
            code?: string;
          };
          authErr.status = 502;
          authErr.code = 'GEMINI_AUTH_ERROR';
          throw authErr;
        }
        if (
          attempt < 2 &&
          (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('503') || lower.includes('unavailable'))
        ) {
          await new Promise((r) => setTimeout(r, 1100 * attempt));
          continue;
        }
        break;
      }
    }
  }
  throw lastErr || new Error('Gemini service is temporarily unavailable.');
}

// ============================================================
// Express Application Setup
// ============================================================
async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const extraOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowedOriginSet = new Set([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
    ...extraOrigins,
  ]);

  app.use((req, res, next) => {
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const origin = req.headers.origin;
    if (req.path.startsWith('/api/') && origin && allowedOriginSet.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    next();
  });

  app.use(express.json({ limit: '4mb' }));

  app.use((err: { type?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ ok: false, code: 'INVALID_JSON', message: 'Malformed JSON body.' });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 4 MB.' });
    }
    next(err);
  });

  // Health & integration readiness
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      version: '2.0.0',
      aiConfigured: hasGeminiKey(),
      youtubeApiConfigured: hasYouTubeApiKey(),
      primaryModel: PRIMARY_MODEL,
      fallbackModels: FALLBACK_MODELS,
      persistence: 'firestore',
    });
  });

  // SSRF-safe YouTube Metadata Endpoint
  app.get('/api/youtube/metadata', async (req, res) => {
    const rawUrl = String(req.query.url || req.query.v || '').trim();
    const videoId = extractYouTubeId(rawUrl);
    if (!videoId) {
      return res.status(400).json({
        ok: false,
        code: 'INVALID_YOUTUBE_URL',
        message: 'Enter a valid public YouTube URL (watch, youtu.be, Shorts, or live) or 11-character video ID.',
      });
    }

    const result = await fetchYouTubeMetadata(videoId);
    if (!result.ok) {
      return res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
    }
    return res.json({ ok: true, metadata: result.metadata });
  });

  // Same-origin YouTube Thumbnail Proxy (enables CORS-free canvas dominant colour extraction)
  app.get('/api/youtube/thumbnail', async (req, res) => {
    const raw = String(req.query.v || '').trim();
    if (!/^[a-zA-Z0-9_-]{11}$/.test(raw)) {
      return res.status(400).json({ ok: false, message: 'Invalid video ID.' });
    }
    const candidates = [
      `https://i.ytimg.com/vi/${raw}/hqdefault.jpg`,
      `https://i.ytimg.com/vi/${raw}/mqdefault.jpg`,
    ];
    for (const imgUrl of candidates) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const resp = await fetch(imgUrl, { signal: controller.signal });
        clearTimeout(timer);
        if (!resp.ok) continue;
        const contentType = resp.headers.get('content-type') || '';
        if (!contentType.toLowerCase().startsWith('image/')) continue;
        const buf = Buffer.from(await resp.arrayBuffer());
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(buf);
      } catch {
        // try next thumbnail resolution
      }
    }
    return res.status(404).end();
  });

  // Unified Intelligent Lesson & Objectives Generator
  // Priority: 1. Real YouTube chapters -> 2. Transcript -> 3. Video description + metadata (estimated syllabus)
  app.post('/api/course/generate', async (req, res) => {
    if (!checkRateLimit(req, res)) return;

    const parsedReq = GenerateCourseRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      return res.status(400).json({
        ok: false,
        code: 'INVALID_REQUEST',
        message: parsedReq.error.issues[0]?.message || 'Invalid course generation request.',
      });
    }

    const input = parsedReq.data;
    const warnings: string[] = [];

    let videoId = extractYouTubeId(input.videoId || input.url || '') || '';
    let title = input.title;
    let channel = input.channel;
    let totalDurationSec = input.totalDurationSec;
    let description = input.description;
    let chapters: ParsedChapter[] = [...input.chapters];

    // If videoId is given and metadata is missing, auto-fetch from YouTube right here
    if (videoId && (!title || !totalDurationSec || (!description && chapters.length === 0))) {
      const meta = await fetchYouTubeMetadata(videoId);
      if (meta.ok) {
        if (!title) title = meta.metadata.title;
        if (!channel) channel = meta.metadata.channel;
        if (!totalDurationSec && meta.metadata.totalDurationSec) totalDurationSec = meta.metadata.totalDurationSec;
        if (!description) description = meta.metadata.description;
        if (chapters.length === 0 && meta.metadata.chapters.length > 0) chapters = meta.metadata.chapters;
      }
    }

    // Parse any user-supplied raw chapters or raw text
    if (input.rawChapters) {
      const parsedCh = parseChaptersFromText(input.rawChapters);
      if (parsedCh.length > 0) chapters = parsedCh;
    } else if (chapters.length === 0 && description) {
      const descCh = parseChaptersFromText(description);
      if (descCh.length > 0) chapters = descCh;
    }

    const transcriptText = input.rawTranscript || (input.mode === 'transcript' ? input.rawText : '');
    if (input.mode === 'chapters' && input.rawText && chapters.length === 0) {
      chapters = parseChaptersFromText(input.rawText);
    }

    // Deduplicate chapters
    const uniqueChapters: ParsedChapter[] = [];
    const chSeen = new Set<string>();
    for (const ch of [...chapters].sort((a, b) => a.startSec - b.startSec)) {
      const k = `${ch.startSec}:${normalizeForMatch(ch.title)}`;
      if (chSeen.has(k)) continue;
      chSeen.add(k);
      uniqueChapters.push(ch);
    }

    try {
      // PRIORITY 1: Actual YouTube Chapters
      if (uniqueChapters.length >= 2) {
        const cappedChapters = uniqueChapters.slice(0, 100);
        if (uniqueChapters.length > 100) {
          warnings.push(`Showing the first 100 of ${uniqueChapters.length} chapters.`);
        }
        const segments: SourceSegment[] = cappedChapters.map((c, idx) => ({
          id: `C${String(idx + 1).padStart(3, '0')}`,
          startSec: c.startSec,
          endSec: null,
          text: c.title,
        }));

        if (!hasGeminiKey()) {
          const local = buildLocalLessonsFromChapters(cappedChapters, totalDurationSec);
          warnings.push('Organized directly from real YouTube chapters (add GEMINI_API_KEY in Secrets for AI-enriched objectives).');
          return res.json({
            ok: true,
            analysisMode: 'chapters',
            modelUsed: 'chapter-parser',
            sourceSegmentCount: segments.length,
            lessons: local.lessons,
            objectives: local.objectives,
            warnings,
          });
        }

        // If a video has many chapters (> 45), use concise prompt keeping exact IDs
        const segLines = segments.map((s) => `[${s.id} @ ${formatTime(s.startSec)}] ${s.text}`).join('\n');
        const systemInstruction = `
You are an instructional designer turning REAL YouTube chapters into a clean, organized course.
Rules:
1. Preserve EVERY chapter chronologically as its own lesson with NO duplicates (set startSegmentId and endSegmentId to the exact matching ID, e.g. "C001").
2. Group chapters into 3 to 8 descriptive modules (e.g. "Module 1: Setup & Foundations").
3. Write a concise, helpful 1-sentence description and 1-sentence learning objective for each lesson.
4. Set anchorQuote to the exact chapter title.
5. Also generate 4 to 8 meaningful course-level learning objectives (title, description, understand, outcome, module, lessonTitle).
6. Output ONLY valid JSON matching the schema.`.trim();

        const prompt = [
          `Course title: ${title || 'YouTube Course'}`,
          channel ? `Channel: ${channel}` : null,
          totalDurationSec ? `Total duration: ${formatTime(totalDurationSec)} (${totalDurationSec}s)` : null,
          description ? `Video description excerpt:\n${description.slice(0, 2000)}` : null,
          `\nREAL YOUTUBE CHAPTERS (${segments.length}):`,
          segLines,
        ]
          .filter(Boolean)
          .join('\n');

        try {
          const { parsed, modelUsed } = await callGeminiWithFallback(prompt, systemInstruction, GROUNDED_RESPONSE_SCHEMA);
          const validated = GroundedCourseSchema.safeParse(parsed);
          if (validated.success) {
            const segIdxMap = new Map(segments.map((s, idx) => [s.id, idx]));
            const usedStarts = new Set<number>();
            const usedTitles = new Set<string>();
            const lessons: Array<{
              id: string;
              module: string;
              title: string;
              startSec: number;
              endSec: number | null;
              durationSec: number | null;
              endTimeVerified: boolean;
              description: string;
              objective: string;
              anchorQuote: string;
              keyTopics: string[];
              sourceRef: string;
            }> = [];

            for (let i = 0; i < validated.data.lessons.length; i++) {
              const rawL = validated.data.lessons[i];
              const sIdx = segIdxMap.get(rawL.startSegmentId);
              if (sIdx === undefined) continue;
              const seg = segments[sIdx];
              const normT = normalizeForMatch(rawL.title);
              if (usedStarts.has(seg.startSec) || usedTitles.has(normT)) continue;
              usedStarts.add(seg.startSec);
              usedTitles.add(normT);
              lessons.push({
                id: `ch-${Date.now()}-${lessons.length + 1}`,
                module: rawL.moduleName,
                title: rawL.title,
                startSec: seg.startSec,
                endSec: null as number | null,
                durationSec: null as number | null,
                endTimeVerified: true,
                description: rawL.description,
                objective: rawL.objective,
                anchorQuote: quoteMatchesSource(rawL.anchorQuote, seg.text) ? rawL.anchorQuote : seg.text,
                keyTopics: rawL.keyTopics,
                sourceRef: `${seg.id} (${formatTime(seg.startSec)})`,
              });
            }

            // Ensure any chapter dropped by model is NOT lost if chapters <= 60
            if (lessons.length < segments.length * 0.7) {
              const local = buildLocalLessonsFromChapters(cappedChapters, totalDurationSec);
              warnings.push('Used verified chapter list directly to ensure complete coverage.');
              return res.json({
                ok: true,
                analysisMode: 'chapters',
                modelUsed: 'chapter-parser',
                sourceSegmentCount: segments.length,
                lessons: local.lessons,
                objectives: local.objectives,
                warnings,
              });
            }

            lessons.sort((a, b) => a.startSec - b.startSec);
            lessons.forEach((l, idx) => {
              const next = lessons[idx + 1];
              if (next) {
                l.endSec = next.startSec;
                l.durationSec = Math.max(1, next.startSec - l.startSec);
                l.endTimeVerified = true;
              } else if (totalDurationSec && totalDurationSec > l.startSec) {
                l.endSec = totalDurationSec;
                l.durationSec = Math.max(1, totalDurationSec - l.startSec);
                l.endTimeVerified = true;
              } else {
                l.endTimeVerified = false;
              }
            });

            const lessonByTitle = new Map(lessons.map((l) => [normalizeForMatch(l.title), l.id]));
            const objectives = validated.data.objectives.map((o, idx) => ({
              id: `obj-${Date.now()}-${idx + 1}`,
              title: o.title,
              description: o.description,
              understand: o.understand,
              outcome: o.outcome,
              module: o.module,
              lessonId: lessonByTitle.get(normalizeForMatch(o.lessonTitle)) || lessons.find((l) => l.module === o.module)?.id || lessons[0]?.id || '',
              completed: false,
            }));

            return res.json({
              ok: true,
              analysisMode: 'chapters',
              modelUsed,
              sourceSegmentCount: segments.length,
              lessons,
              objectives,
              warnings,
            });
          }
        } catch (aiErr) {
          console.error('[Chapterly] AI chapter enrichment failed, falling back to local parser:', redactSecrets(aiErr));
        }

        const local = buildLocalLessonsFromChapters(cappedChapters, totalDurationSec);
        warnings.push('Organized directly from real YouTube chapters.');
        return res.json({
          ok: true,
          analysisMode: 'chapters',
          modelUsed: 'chapter-parser',
          sourceSegmentCount: segments.length,
          lessons: local.lessons,
          objectives: local.objectives,
          warnings,
        });
      }

      // PRIORITY 2: Video Transcript (when chapters unavailable)
      if (transcriptText && transcriptText.trim().length >= 30) {
        const { segments, warnings: txWarnings } = parseSourceSegments(transcriptText, 'transcript');
        warnings.push(...txWarnings);
        if (segments.length >= 2) {
          const segLines = segments.map((s) => `[${s.id} @ ${formatTime(s.startSec)}] ${s.text}`).join('\n');
          const systemInstruction = `
You are an instructional designer converting a real video transcript into a structured course.
Rules:
1. Cite exact startSegmentId and endSegmentId from the provided segments only.
2. NEVER invent timestamps or duplicate lessons.
3. Group lessons into descriptive modules (e.g. "Module 1: Core Concepts").
4. Copy anchorQuote verbatim (3 to 12 words) from the source text.
5. Also generate 4 to 8 meaningful course-level learning objectives.
6. Output ONLY valid JSON matching the schema.`.trim();

          const prompt = [
            `Course title: ${title || 'YouTube Course'}`,
            channel ? `Channel: ${channel}` : null,
            totalDurationSec ? `Total duration: ${formatTime(totalDurationSec)} (${totalDurationSec}s)` : null,
            `Target lesson count: ~${Math.min(input.targetSections, segments.length)} lessons.`,
            '\nVERIFIED TRANSCRIPT SEGMENTS:',
            segLines,
          ]
            .filter(Boolean)
            .join('\n');

          const { parsed, modelUsed } = await callGeminiWithFallback(prompt, systemInstruction, GROUNDED_RESPONSE_SCHEMA);
          const validated = GroundedCourseSchema.safeParse(parsed);
          if (validated.success) {
            const segIdxMap = new Map(segments.map((s, idx) => [s.id, idx]));
            const usedStarts = new Set<number>();
            const lessons: Array<{
              id: string;
              module: string;
              title: string;
              startSec: number;
              endSec: number | null;
              durationSec: number | null;
              endTimeVerified: boolean;
              description: string;
              objective: string;
              anchorQuote: string;
              keyTopics: string[];
              sourceRef: string;
            }> = [];
            for (const rawL of validated.data.lessons) {
              const sIdx = segIdxMap.get(rawL.startSegmentId);
              const eIdx = segIdxMap.get(rawL.endSegmentId);
              if (sIdx === undefined || eIdx === undefined || eIdx < sIdx) continue;
              const startSeg = segments[sIdx];
              if (usedStarts.has(startSeg.startSec)) continue;
              usedStarts.add(startSeg.startSec);
              const sliceText = segments.slice(sIdx, eIdx + 1).map((s) => s.text).join(' ');
              lessons.push({
                id: `tx-${Date.now()}-${lessons.length + 1}`,
                module: rawL.moduleName,
                title: rawL.title,
                startSec: startSeg.startSec,
                endSec: null as number | null,
                durationSec: null as number | null,
                endTimeVerified: true,
                description: rawL.description,
                objective: rawL.objective,
                anchorQuote: quoteMatchesSource(rawL.anchorQuote, sliceText) ? rawL.anchorQuote : '',
                keyTopics: rawL.keyTopics,
                sourceRef: `${startSeg.id} (${formatTime(startSeg.startSec)})`,
              });
            }
            lessons.sort((a, b) => a.startSec - b.startSec);
            lessons.forEach((l, idx) => {
              const next = lessons[idx + 1];
              if (next) {
                l.endSec = next.startSec;
                l.durationSec = Math.max(1, next.startSec - l.startSec);
              } else if (totalDurationSec && totalDurationSec > l.startSec) {
                l.endSec = totalDurationSec;
                l.durationSec = Math.max(1, totalDurationSec - l.startSec);
              } else {
                l.endTimeVerified = false;
              }
            });
            if (lessons.length > 0) {
              const lessonByTitle = new Map(lessons.map((l) => [normalizeForMatch(l.title), l.id]));
              const objectives = validated.data.objectives.map((o, idx) => ({
                id: `obj-${Date.now()}-${idx + 1}`,
                title: o.title,
                description: o.description,
                understand: o.understand,
                outcome: o.outcome,
                module: o.module,
                lessonId: lessonByTitle.get(normalizeForMatch(o.lessonTitle)) || lessons.find((l) => l.module === o.module)?.id || lessons[0]?.id || '',
                completed: false,
              }));
              return res.json({
                ok: true,
                analysisMode: 'transcript',
                modelUsed,
                sourceSegmentCount: segments.length,
                lessons,
                objectives,
                warnings,
              });
            }
          }
        }
      }

      // PRIORITY 3: Estimated Syllabus from Description + Metadata
      if (!title) {
        return res.status(400).json({
          ok: false,
          code: 'INSUFFICIENT_INFO',
          message: 'Enter a valid YouTube link or course title so Chapterly can generate lessons.',
        });
      }

      const estDuration = totalDurationSec || 1800;
      const targetCount = Math.min(12, Math.max(4, input.targetSections));
      const systemInstruction = `
You are an instructional designer drafting an ESTIMATED study syllabus from a YouTube video's title, channel, duration, and description.
Rules:
1. Create 2 to 4 clear descriptive modules.
2. Create ${targetCount} chronological, non-duplicate lessons with startSec spread realistically from 0 to strictly below ${estDuration}.
3. Clearly reflect topics actually mentioned in the description/title; do not invent unrelated claims.
4. Also generate 4 to 6 concrete learning objectives (title, description, understand, outcome, module, lessonTitle).
5. Output ONLY valid JSON matching the schema.`.trim();

      const prompt = [
        `Video title: ${title}`,
        channel ? `Channel: ${channel}` : null,
        `Total duration: ${formatTime(estDuration)} (${estDuration}s)${totalDurationSec ? '' : ' (estimated)'}`,
        description ? `Video description:\n${description.slice(0, 6000)}` : 'No video description was available.',
      ]
        .filter(Boolean)
        .join('\n');

      const { parsed, modelUsed } = await callGeminiWithFallback(prompt, systemInstruction, SYLLABUS_RESPONSE_SCHEMA);
      const validated = SyllabusCourseSchema.safeParse(parsed);
      if (!validated.success) {
        return res.status(422).json({
          ok: false,
          code: 'INVALID_AI_OUTPUT',
          message: 'Could not generate a clean syllabus. Try adding lessons manually.',
        });
      }

      const sorted = [...validated.data.lessons].sort((a, b) => a.startSec - b.startSec);
      const seenTitles = new Set<string>();
      const deduped = sorted.filter((l, idx) => {
        const nt = normalizeForMatch(l.title);
        if (seenTitles.has(nt)) return false;
        if (idx > 0 && l.startSec <= sorted[idx - 1].startSec) return false;
        seenTitles.add(nt);
        return true;
      });

      const lessons = deduped.map((l, idx) => {
        const next = deduped[idx + 1];
        const endSec = next ? next.startSec : estDuration;
        return {
          id: `syl-${Date.now()}-${idx + 1}`,
          module: l.moduleName,
          title: l.title,
          startSec: Math.max(0, l.startSec),
          endSec: Math.max(l.startSec + 1, endSec),
          durationSec: Math.max(1, endSec - l.startSec),
          endTimeVerified: false,
          description: l.description,
          objective: l.objective,
          anchorQuote: '',
          keyTopics: l.keyTopics,
          sourceRef: 'Estimated syllabus (timestamps approximated from video length)',
        };
      });

      const lessonByTitle = new Map(lessons.map((l) => [normalizeForMatch(l.title), l.id]));
      const objectives = validated.data.objectives.map((o, idx) => ({
        id: `obj-${Date.now()}-${idx + 1}`,
        title: o.title,
        description: o.description,
        understand: o.understand,
        outcome: o.outcome,
        module: o.module,
        lessonId: lessonByTitle.get(normalizeForMatch(o.lessonTitle)) || lessons.find((l) => l.module === o.module)?.id || lessons[0]?.id || '',
        completed: false,
      }));

      warnings.push(
        'This video did not expose chapters or a transcript, so Chapterly created an estimated syllabus from the video description and length. Timestamps are approximate and can be edited anytime.'
      );

      return res.json({
        ok: true,
        analysisMode: 'syllabus',
        modelUsed,
        sourceSegmentCount: 0,
        lessons,
        objectives,
        warnings,
      });
    } catch (err) {
      const e = err as { status?: number; code?: string; message?: string };
      console.error('[Chapterly Server] Generation error:', redactSecrets(e?.message || e));
      return res.status(e.status || 502).json({
        ok: false,
        code: e.code || 'AI_UNAVAILABLE',
        message: redactSecrets(e.message || 'Could not generate lessons right now. You can build them manually.'),
      });
    }
  });

  // Dedicated Learning Objectives Generator
  app.post('/api/course/objectives', async (req, res) => {
    if (!checkRateLimit(req, res)) return;
    const parsedReq = ObjectivesRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      return res.status(400).json({ ok: false, message: 'Invalid objectives request.' });
    }
    const { title, channel, description, lessons, rawTranscript } = parsedReq.data;

    try {
      const systemInstruction = `
You are an instructional designer generating clear, actionable learning objectives for a YouTube course.
Use sources in priority order: video description, lesson/chapter structure, transcript.
For each objective provide:
- title (short action-oriented heading)
- description (2 sentences explaining the concept and why it matters)
- understand (what the learner should understand)
- outcome (what the learner should be able to do independently)
- module (exact module name from the course if provided)
- lessonTitle (closest matching lesson title if provided)
Generate 4 to 8 distinct objectives. Output ONLY valid JSON matching the schema.`.trim();

      const prompt = [
        `Course title: ${title}`,
        channel ? `Channel: ${channel}` : null,
        description ? `Video description:\n${description.slice(0, 5000)}` : null,
        lessons.length
          ? `Course lessons:\n${lessons.slice(0, 60).map((l) => `- [${l.module}] ${l.title}`).join('\n')}`
          : null,
        rawTranscript ? `Transcript excerpt:\n${rawTranscript.slice(0, 6000)}` : null,
      ]
        .filter(Boolean)
        .join('\n\n');

      const schema = {
        type: 'object',
        properties: { objectives: OBJECTIVES_JSON_SCHEMA },
        required: ['objectives'],
      };

      const { parsed, modelUsed } = await callGeminiWithFallback(prompt, systemInstruction, schema);
      const validated = ObjectivesOutputSchema.safeParse(parsed);
      if (!validated.success) {
        return res.status(422).json({ ok: false, message: 'Could not structure objectives cleanly.' });
      }
      const lessonByTitle = new Map(lessons.map((l) => [normalizeForMatch(l.title), l.id]));
      const objectives = validated.data.objectives.map((o, idx) => ({
        id: `obj-${Date.now()}-${idx + 1}`,
        title: o.title,
        description: o.description,
        understand: o.understand,
        outcome: o.outcome,
        module: o.module,
        lessonId:
          lessonByTitle.get(normalizeForMatch(o.lessonTitle)) ||
          lessons.find((l) => l.module === o.module)?.id ||
          lessons[0]?.id ||
          '',
        completed: false,
      }));
      return res.json({ ok: true, modelUsed, objectives });
    } catch (err) {
      const e = err as { status?: number; message?: string };
      return res.status(e.status || 502).json({
        ok: false,
        message: redactSecrets(e.message || 'Unable to generate objectives right now.'),
      });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'API endpoint not found.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Chapterly v2 server listening at http://localhost:${PORT}`);
    console.log(`GEMINI_API_KEY configured: ${hasGeminiKey() ? 'Yes' : 'No'}`);
    console.log(`YOUTUBE_DATA_API_KEY configured: ${hasYouTubeApiKey() ? 'Yes' : 'No'}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Chapterly server:', redactSecrets(err));
  process.exit(1);
});
