import { Lesson } from '../types';
import { buildLesson, makeSafeId, parseTimestampToken } from './utils';

export function inferSmartModuleName(title: string, index: number, total: number): string {
  const t = title.toLowerCase();
  if (/\b(intro|setup|install|overview|welcome|getting started|environment|hello world)\b/.test(t)) {
    return 'Module 1: Setup & Foundations';
  }
  if (/\b(variable|data type|string|number|basic|syntax|input|operator)\b/.test(t)) {
    return 'Module 2: Core Basics & Data';
  }
  if (/\b(list|array|tuple|dict|object|set|collection|table|key)\b/.test(t)) {
    return 'Module 3: Data Structures';
  }
  if (/\b(if|else|loop|while|for|condition|logic|control|error|try|except)\b/.test(t)) {
    return 'Module 4: Control Flow & Logic';
  }
  if (/\b(function|method|class|oop|inherit|module|async|api|query|join)\b/.test(t)) {
    return 'Module 5: Functions, OOP & Advanced';
  }
  if (/\b(project|build|game|calculator|quiz|app|deploy|practice|final|summary)\b/.test(t)) {
    return 'Module 6: Hands-On Projects';
  }
  const bucket = Math.floor((index / Math.max(1, total)) * 4) + 1;
  const names = ['Foundations', 'Core Concepts', 'Applied Techniques', 'Projects & Mastery'];
  return `Module ${bucket}: ${names[bucket - 1] || 'Deep Dive'}`;
}

export function parseSmartChapters(rawText: string): Lesson[] {
  const lines = String(rawText || '').split(/\r?\n/);
  const items: Array<{ startSec: number; title: string }> = [];
  const tsRegex = /(?:\(|\[)?(\d{1,2}:\d{2}(?::\d{2})?)(?:\)|\])?/;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(tsRegex);
    if (!m) continue;
    const sec = parseTimestampToken(m[1]);
    if (sec === null) continue;
    let title = line
      .replace(m[0], '')
      .replace(/^[\s\-–—:|•·\d.)]+/, '')
      .replace(/[\s\-–—:|]+$/, '')
      .trim();
    if (!title) title = `Lesson ${items.length + 1}`;
    items.push({ startSec: sec, title });
  }
  items.sort((a, b) => a.startSec - b.startSec);
  const unique = items.filter((it, i) => i === 0 || it.startSec !== items[i - 1].startSec);
  return unique.map((it, idx) =>
    buildLesson(
      makeSafeId(`ch${idx}`),
      inferSmartModuleName(it.title, idx, unique.length),
      it.title,
      it.startSec
    )
  );
}

export function analyzeTranscriptText(rawText: string, targetSections: number): Lesson[] {
  const rawLines = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((s) => s.trim());

  const entries: Array<{ sec: number; text: string }> = [];

  if (rawLines.some((l) => l.includes('-->'))) {
    const rangeRe = /^(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->/;
    for (let i = 0; i < rawLines.length; i++) {
      const m = rawLines[i].match(rangeRe);
      if (!m) continue;
      const sec = parseTimestampToken(m[1]);
      if (sec === null) continue;
      const chunk: string[] = [];
      let j = i + 1;
      while (j < rawLines.length && rawLines[j] !== '' && !rangeRe.test(rawLines[j])) {
        if (!/^\d+$/.test(rawLines[j])) chunk.push(rawLines[j].replace(/<[^>]+>/g, ''));
        j++;
      }
      const text = chunk.join(' ').replace(/\s+/g, ' ').trim();
      if (text) entries.push({ sec, text });
      i = j - 1;
    }
  } else {
    const lines = rawLines.filter(Boolean);
    const lineTsOnly = /^(?:\(|\[)?(\d{1,2}:\d{2}(?::\d{2})?)(?:\)|\])?$/;
    const inlineTs = /^(?:\(|\[)?(\d{1,2}:\d{2}(?::\d{2})?)(?:\)|\])?\s+(?:[-–—:|]\s*)?(.+)$/;
    for (let i = 0; i < lines.length; i++) {
      const mOnly = lines[i].match(lineTsOnly);
      if (mOnly && lines[i + 1] && !lines[i + 1].match(lineTsOnly)) {
        const sec = parseTimestampToken(mOnly[1]);
        if (sec !== null) entries.push({ sec, text: lines[i + 1] });
        i++;
        continue;
      }
      const mIn = lines[i].match(inlineTs);
      if (mIn) {
        const sec = parseTimestampToken(mIn[1]);
        if (sec !== null) entries.push({ sec, text: mIn[2] });
      }
    }
  }

  if (!entries.length) return [];
  const desired = Math.min(entries.length, Math.max(2, targetSections || 6));
  const step = Math.max(1, Math.floor(entries.length / desired));
  const out: Lesson[] = [];
  for (let k = 0; k < desired; k++) {
    const e = entries[Math.min(entries.length - 1, k * step)];
    if (out.length && out[out.length - 1].startSec === e.sec) continue;
    const rawTitle = e.text.split(/\s+/).slice(0, 7).join(' ').replace(/[,.;:]+$/, '');
    const title = rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1);
    out.push(
      buildLesson(
        makeSafeId(`tr${k}`),
        inferSmartModuleName(title, k, desired),
        title,
        e.sec,
        e.text.slice(0, 140)
      )
    );
  }
  return out;
}
