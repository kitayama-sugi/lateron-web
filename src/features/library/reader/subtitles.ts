interface Cue {
  start: number;
  duration?: number;
  text: string;
}

export interface ReaderSubtitle {
  id: string;
  label: string;
  language: string;
  cues?: Cue[];
  url?: string;
  format?: "vtt" | "bilibili";
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function string(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function number(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function cues(rows: unknown, bilibili = false): Cue[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(value => {
    const row = record(value);
    const start = number(bilibili ? row.from : row.start);
    const text = string(bilibili ? row.content : row.text);
    if (start === undefined || start < 0 || !text) return [];
    const end = number(row.to);
    const duration = bilibili && end !== undefined ? end - start : number(row.duration);
    if (duration === undefined || duration <= 0) return [];
    return [{ start, duration, text }];
  });
}

function remoteUrl(value: unknown) {
  try {
    const url = new URL(string(value));
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch { /* Missing or invalid saved URL. */ }
  return undefined;
}

export function readReaderSubtitles(subtitleResult: unknown): ReaderSubtitle[] {
  const result = record(subtitleResult);
  const track = record(result.track);
  if (typeof track.id !== "string") return [];
  const segments = cues(result.cues);
  if (!segments.length) return [];
  const language = string(track.language) || "und";
  return [{ id: track.id, language, label: string(track.name) || language, cues: segments }];
}

export function withoutSavedTranscript(markdown: string, tracks: ReaderSubtitle[]): string {
  if (!tracks.some(track => track.cues?.length)) return markdown;
  const headings = markdown.matchAll(/^## Transcript(?: \([^\r\n]*\))?[ \t]*\r?$/gm);
  const last = Array.from(headings).at(-1);
  if (!last) return markdown;
  const suffix = markdown.slice(last.index + last[0].length).trim();
  const timestamp = /^\*\*\[\d+(?::\d{2}){1,2}\]\*\*[ \t]*/gm;
  if (suffix.search(timestamp) !== 0) return markdown;
  const normalize = (text: string) => text.replace(/\s+/g, " ").trim();
  const text = normalize(suffix.replace(timestamp, ""));
  const matches = tracks.some(track => track.cues?.length &&
    normalize(track.cues.map(cue => cue.text).join(" ")) === text);
  return matches ? markdown.slice(0, last.index).trimEnd() : markdown;
}

function timestamp(seconds: number) {
  const ms = Math.round(seconds * 1000);
  const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${pad(ms / 3600000)}:${pad(ms / 60000 % 60)}:${pad(ms / 1000 % 60)}.${String(ms % 1000).padStart(3, "0")}`;
}

function render(rows: Cue[]) {
  if (!rows.length) throw new Error("No subtitle cues");
  return "WEBVTT\n\n" + rows.map((cue, index) => {
    const next = rows[index + 1]?.start;
    const end = cue.duration ? cue.start + cue.duration : next && next > cue.start ? next : cue.start + 2;
    const plain = cue.text.replace(/\s+/g, " ").trim().replace(/&/g, "&amp;")
      .replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return `${timestamp(cue.start)} --> ${timestamp(end)}\n${plain}\n`;
  }).join("\n");
}

function readVtt(source: string): Cue[] {
  const blocks = source.trimStart().replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/);
  if (!/^WEBVTT(?:[ \t\n]|$)/.test(blocks.shift() ?? "")) return [];
  const clock = "(?:(?:\\d{2,}):)?[0-5]\\d:[0-5]\\d\\.\\d{3}";
  const timing = new RegExp(`^(${clock})[ \\t]+-->[ \\t]+(${clock})(?:[ \\t].*)?$`);
  const seconds = (time: string) => time.split(":").reduce((n, part) => n * 60 + Number(part), 0);
  return blocks.flatMap(block => {
    const lines = block.split("\n");
    if (/^(?:NOTE(?:\s|$)|STYLE$|REGION$)/.test(lines[0] ?? "")) return [];
    let match = timing.exec(lines.shift() ?? "");
    if (!match) match = timing.exec(lines.shift() ?? "");
    if (!match) return [];
    const start = seconds(match[1]!);
    const duration = seconds(match[2]!) - start;
    const text = lines.join(" ").replace(/<[^>]*>/g, "").replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
    return duration > 0 && text ? [{ start, duration, text }] : [];
  });
}

export async function loadSubtitleCues(track: ReaderSubtitle, signal: AbortSignal): Promise<Cue[]> {
  signal.throwIfAborted();
  if (track.cues?.length) return track.cues;
  const url = remoteUrl(track.url);
  if (!url) throw new Error("Missing subtitle URL");
  const response = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error(`Subtitle request failed (${response.status})`);
  if (track.format === "bilibili") {
    const data = record(await response.json());
    return cues(data.body ?? record(data.data).body, true);
  }
  return readVtt(await response.text());
}

export async function loadSubtitleVtt(track: ReaderSubtitle, signal: AbortSignal): Promise<string> {
  return render(await loadSubtitleCues(track, signal));
}
