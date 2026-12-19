import { escapeXml } from './xmlExporter';

export type LyricSplitMode = 'line' | 'word';
export type LyricMotionPreset = 'none' | 'pop' | 'slideUp' | 'beat';

export interface LyricWordTiming {
  text: string;
  startMs: number;
  endMs: number;
}

export interface LyricLine {
  id: number;
  text: string;
  startMs: number;
  endMs: number;
  words?: LyricWordTiming[];
}

export interface LyricSegment {
  id: number;
  text: string;
  startMs: number;
  endMs: number;
  lineIndex: number;
}

export interface LyricXmlOptions {
  width: number;
  height: number;
  fps: number;
  splitMode: LyricSplitMode;
  motionPreset: LyricMotionPreset;
  fontName: string;
  fontSize: number;
  textColorHex: string;
  yPositionPercent: number;
}

function parseTimestampMs(mmStr: string, ssStr: string, fracStr = '0'): number {
  const mm = Number(mmStr);
  const ss = Number(ssStr);
  const cleanFrac = fracStr.padEnd(3, '0').slice(0, 3);
  const ms = Number(cleanFrac);
  if (!Number.isFinite(mm) || !Number.isFinite(ss) || !Number.isFinite(ms)) return 0;
  return Math.max(0, Math.round(mm * 60000 + ss * 1000 + ms));
}

function parseSrtTimestampMs(raw: string): number {
  const m = /(\d+):(\d{2}):(\d{2})[,.](\d{1,3})/.exec(raw.trim());
  if (!m) return 0;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  const ss = Number(m[3]);
  const ms = Number(m[4].padEnd(3, '0').slice(0, 3));
  return Math.max(0, Math.round(hh * 3600000 + mm * 60000 + ss * 1000 + ms));
}

/**
 * Parses standard and enhanced LRC lyrics (`[mm:ss.xx]`, multi-tag lines, and `<mm:ss.xx>word` tags).
 */
export function parseLrcLyrics(raw: string, fallbackDurationMs = 2600): LyricLine[] {
  const rows = raw.split(/\r?\n/);
  const parsed: Array<{ startMs: number; text: string; words?: LyricWordTiming[] }> = [];

  for (const row of rows) {
    const tags: number[] = [];
    const tagRegex = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    let m: RegExpExecArray | null;
    let lastTagEnd = 0;

    while ((m = tagRegex.exec(row)) !== null) {
      tags.push(parseTimestampMs(m[1], m[2], m[3] ?? '0'));
      lastTagEnd = tagRegex.lastIndex;
    }

    if (tags.length === 0) continue;
    const body = row.slice(lastTagEnd).trim();
    if (!body) continue;

    // Detect optional enhanced word tags `<mm:ss.xx>word`
    const wordTagRegex = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>([^<]*)/g;
    const wordMatches: Array<{ startMs: number; text: string }> = [];
    let wm: RegExpExecArray | null;
    while ((wm = wordTagRegex.exec(body)) !== null) {
      const wText = wm[4].trim();
      if (wText) {
        wordMatches.push({
          startMs: parseTimestampMs(wm[1], wm[2], wm[3] ?? '0'),
          text: wText,
        });
      }
    }

    const cleanText =
      wordMatches.length > 0
        ? wordMatches.map((w) => w.text).join(' ')
        : body.replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '').trim();

    if (!cleanText) continue;

    for (const startMs of tags) {
      const words: LyricWordTiming[] | undefined =
        wordMatches.length > 0 && tags.length === 1
          ? wordMatches.map((w, idx) => ({
              text: w.text,
              startMs: w.startMs,
              endMs:
                idx + 1 < wordMatches.length
                  ? Math.max(w.startMs + 80, wordMatches[idx + 1].startMs)
                  : w.startMs + 500,
            }))
          : undefined;

      parsed.push({ startMs, text: cleanText, words });
    }
  }

  parsed.sort((a, b) => a.startMs - b.startMs);

  return parsed.map((item, idx) => {
    const nextStart = idx + 1 < parsed.length ? parsed[idx + 1].startMs : item.startMs + fallbackDurationMs;
    const endMs = Math.max(item.startMs + 250, nextStart);
    if (item.words && item.words.length > 0) {
      const lastWord = item.words[item.words.length - 1];
      lastWord.endMs = Math.max(lastWord.startMs + 120, endMs);
    }
    return {
      id: idx + 1,
      text: item.text,
      startMs: item.startMs,
      endMs,
      words: item.words,
    };
  });
}

/**
 * Parses `.srt` subtitle files into LyricLine records.
 */
export function parseSrtLyrics(raw: string): LyricLine[] {
  const blocks = raw.trim().split(/\r?\n\s*\r?\n/);
  const lines: LyricLine[] = [];

  for (const block of blocks) {
    const rows = block.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
    const arrowIdx = rows.findIndex((r) => r.includes('-->'));
    if (arrowIdx === -1) continue;

    const [startRaw, endRaw] = rows[arrowIdx].split('-->');
    const startMs = parseSrtTimestampMs(startRaw);
    const endMs = Math.max(startMs + 200, parseSrtTimestampMs(endRaw));
    const text = rows
      .slice(arrowIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (!text) continue;
    lines.push({
      id: lines.length + 1,
      text,
      startMs,
      endMs,
    });
  }

  return lines.sort((a, b) => a.startMs - b.startMs);
}

/**
 * Auto-detects LRC, SRT, or plain multi-line lyrics (assigning even default spacing for plain text until tap-synced).
 */
export function parseAutoLyrics(
  raw: string,
  defaultIntervalMs = 2400
): { format: 'lrc' | 'srt' | 'plain'; lines: LyricLine[] } {
  const trimmed = raw.trim();
  if (!trimmed) return { format: 'plain', lines: [] };

  if (/\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(trimmed)) {
    const srtLines = parseSrtLyrics(trimmed);
    if (srtLines.length > 0) return { format: 'srt', lines: srtLines };
  }

  if (/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(trimmed)) {
    const lrcLines = parseLrcLyrics(trimmed);
    if (lrcLines.length > 0) return { format: 'lrc', lines: lrcLines };
  }

  const plainRows = trimmed
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter((r) => r.length > 0 && !/^\[[a-zA-Z]+:.*\]$/.test(r));

  const lines: LyricLine[] = plainRows.map((text, idx) => ({
    id: idx + 1,
    text,
    startMs: idx * defaultIntervalMs,
    endMs: (idx + 1) * defaultIntervalMs,
  }));

  return { format: 'plain', lines };
}

/**
 * Expands LyricLines into timeline segments (`line` or `word` karaoke split).
 */
export function buildLyricSegments(
  lines: LyricLine[],
  splitMode: LyricSplitMode
): LyricSegment[] {
  if (splitMode === 'line') {
    return lines.map((line, idx) => ({
      id: idx + 1,
      text: line.text,
      startMs: line.startMs,
      endMs: Math.max(line.startMs + 150, line.endMs),
      lineIndex: idx,
    }));
  }

  const segments: LyricSegment[] = [];
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const lineDur = Math.max(200, line.endMs - line.startMs);

    if (line.words && line.words.length > 0) {
      for (const w of line.words) {
        segments.push({
          id: segments.length + 1,
          text: w.text,
          startMs: w.startMs,
          endMs: Math.max(w.startMs + 100, w.endMs),
          lineIndex: lineIdx,
        });
      }
      continue;
    }

    const tokens = line.text.split(/\s+/).filter(Boolean);
    if (tokens.length <= 1) {
      segments.push({
        id: segments.length + 1,
        text: line.text,
        startMs: line.startMs,
        endMs: line.startMs + lineDur,
        lineIndex: lineIdx,
      });
      continue;
    }

    const totalWeight = tokens.reduce((acc, t) => acc + Math.max(2, t.length), 0);
    let cursorMs = line.startMs;

    for (let i = 0; i < tokens.length; i++) {
      const weight = Math.max(2, tokens[i].length);
      const isLast = i === tokens.length - 1;
      const segDur = isLast
        ? Math.max(100, line.endMs - cursorMs)
        : Math.max(90, Math.round((lineDur * weight) / totalWeight));
      const endMs = isLast ? Math.max(cursorMs + 100, line.endMs) : cursorMs + segDur;

      segments.push({
        id: segments.length + 1,
        text: tokens[i],
        startMs: cursorMs,
        endMs,
        lineIndex: lineIdx,
      });
      cursorMs = endMs;
    }
  }

  return segments;
}

function toAmColor(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#ff${clean.toLowerCase()}`;
  if (/^[0-9a-fA-F]{8}$/.test(clean)) return `#${clean.toLowerCase()}`;
  return '#ffffffff';
}

function fmtAmFloat(n: number): string {
  return n.toFixed(6);
}

const EASE_OUT = 'cubicBezier 0.16 1.0 0.30 1.0';

/**
 * Generates an Alight Motion v4/v5 compatible XML (`amver="594"`) containing timed `<text>` lyric layers.
 */
export function generateLyricAlightMotionXML(
  lines: LyricLine[],
  options: LyricXmlOptions
): { xml: string; segmentCount: number; totalTimeMs: number } {
  const segments = buildLyricSegments(lines, options.splitMode);
  const width = Math.max(240, Math.round(options.width));
  const height = Math.max(240, Math.round(options.height));
  const fps = Math.max(24, Math.min(120, Math.round(options.fps || 60)));

  const maxEnd = segments.reduce((acc, s) => Math.max(acc, s.endMs), 5000);
  const totalTimeMs = Math.max(1000, maxEnd);

  const cx = width / 2;
  const cy = Math.round((height * Math.max(10, Math.min(90, options.yPositionPercent))) / 100);
  const fontSize = Math.max(14, Math.min(180, Math.round(options.fontSize || 42)));
  const amColor = toAmColor(options.textColorHex);
  const safeFont = escapeXml(options.fontName || 'Montserrat-Bold');

  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="utf-8"?>');
  out.push('<!-- Created by AM Cut Auto-Lyric -->');
  out.push(
    `<scene title="AM_Cut_Lyric_${segments.length}Layers" width="${width}" height="${height}" exportWidth="${width}" exportHeight="${height}" precompose="dynamicResolution" bgcolor="#00000000" totalTime="${totalTimeMs}" fps="${fps}" modifiedTime="1700000000000" amver="594" ffver="105" am="com.alightcreative.motion/4.2.0" amplatform="android" retime="freeze" retimeAdaptFPS="false">`
  );

  segments.forEach((seg, idx) => {
    const elemId = 2001 + idx;
    const safeLabel = escapeXml(`Lirik_${String(idx + 1).padStart(2, '0')}_${seg.text.slice(0, 18)}`);
    const startTime = Math.max(0, Math.round(seg.startMs));
    const endTime = Math.max(startTime + 100, Math.round(seg.endMs));

    out.push(
      `  <text id="${elemId}" label="${safeLabel}" startTime="${startTime}" endTime="${endTime}" fillType="color">`
    );
    out.push('    <transform>');

    if (options.motionPreset === 'slideUp') {
      out.push('      <location>');
      out.push(`        <kf t="0.000000" v="${fmtAmFloat(cx)},${fmtAmFloat(cy + 28)},0.000000" e="${EASE_OUT}" />`);
      out.push(`        <kf t="0.220000" v="${fmtAmFloat(cx)},${fmtAmFloat(cy)},0.000000" e="${EASE_OUT}" />`);
      out.push(`        <kf t="1.000000" v="${fmtAmFloat(cx)},${fmtAmFloat(cy)},0.000000" />`);
      out.push('      </location>');
      out.push('      <scale value="1.000000,1.000000" />');
      out.push('      <rotation value="0.000000" />');
    } else if (options.motionPreset === 'pop') {
      out.push(`      <location value="${fmtAmFloat(cx)},${fmtAmFloat(cy)},0.000000" />`);
      out.push('      <scale>');
      out.push(`        <kf t="0.000000" v="0.720000,0.720000" e="${EASE_OUT}" />`);
      out.push(`        <kf t="0.180000" v="1.060000,1.060000" e="${EASE_OUT}" />`);
      out.push(`        <kf t="0.320000" v="1.000000,1.000000" e="${EASE_OUT}" />`);
      out.push('        <kf t="1.000000" v="1.000000,1.000000" />');
      out.push('      </scale>');
      out.push('      <rotation value="0.000000" />');
    } else if (options.motionPreset === 'beat') {
      const tilt = idx % 2 === 0 ? 2.2 : -2.2;
      out.push(`      <location value="${fmtAmFloat(cx)},${fmtAmFloat(cy)},0.000000" />`);
      out.push('      <scale>');
      out.push(`        <kf t="0.000000" v="1.140000,1.140000" e="${EASE_OUT}" />`);
      out.push(`        <kf t="0.240000" v="1.000000,1.000000" e="${EASE_OUT}" />`);
      out.push('        <kf t="1.000000" v="1.000000,1.000000" />');
      out.push('      </scale>');
      out.push('      <rotation>');
      out.push(`        <kf t="0.000000" v="${fmtAmFloat(tilt)}" e="${EASE_OUT}" />`);
      out.push(`        <kf t="0.240000" v="0.000000" e="${EASE_OUT}" />`);
      out.push('        <kf t="1.000000" v="0.000000" />');
      out.push('      </rotation>');
    } else {
      out.push(`      <location value="${fmtAmFloat(cx)},${fmtAmFloat(cy)},0.000000" />`);
      out.push('      <scale value="1.000000,1.000000" />');
      out.push('      <rotation value="0.000000" />');
    }

    out.push('    </transform>');
    out.push(`    <content>${escapeXml(seg.text)}</content>`);
    out.push(`    <font>${safeFont}</font>`);
    out.push(`    <size>${fontSize}</size>`);
    out.push(`    <color>${amColor}</color>`);
    out.push('    <align>center</align>');
    out.push('  </text>');
  });

  out.push('</scene>');

  return {
    xml: out.join('\n'),
    segmentCount: segments.length,
    totalTimeMs,
  };
}
