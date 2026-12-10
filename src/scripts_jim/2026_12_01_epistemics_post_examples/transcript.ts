/**
 * Prints a YouTube video's captions with a timestamp per line, so the exact
 * moment of a claim can be linked. With a pattern it prints only the matching
 * lines and the lines around them, each with a link that starts the video there.
 *
 *   bun run src/scripts_jim/2026_12_01_epistemics_post_examples/transcript.ts <video url or id> [pattern]
 *
 * A video that Common Notes has already read comes from the database. For any
 * other video the extraction service on the services box reads the captions,
 * the same way the pipeline does, because YouTube refuses the devbox's address.
 * Each transcript is kept in ~/dev/data/goo-899/transcripts, outside the
 * repository, so a video is read through the paid proxy only once.
 */

import "dotenv/config";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { getSupabaseClient } from "../../api/supabaseClient";
import { extractYoutubeVideoId } from "../../everything-core/pageUrls";
import type { SubtitleCue } from "../../pipeline/media/youtubeCaptions";
import { requestPageRead } from "../../service/client";

const CACHE_DIR = join(homedir(), "dev/data/goo-899/transcripts");
const CONTEXT_LINES = 4;
/** Captions arrive a few words at a time. Lines of about this many seconds are
 *  long enough to hold a sentence and short enough for a useful timestamp. */
const LINE_SECONDS = 20;

type Transcript = { videoId: string; title: string | null; author: string | null; cues: SubtitleCue[] };

/** A video Common Notes has already read keeps its captions in the database. */
async function readStoredTranscript(videoId: string): Promise<Transcript | null> {
  const { data, error } = await getSupabaseClient()
    .from("everything_items")
    .select("title, caption_cues")
    .ilike("url", `%${videoId}%`)
    .not("caption_cues", "is", null)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? { videoId, title: data.title, author: null, cues: data.caption_cues } : null;
}

async function readTranscriptFromYoutube(videoId: string): Promise<Transcript> {
  const read = await requestPageRead({ url: `https://www.youtube.com/watch?v=${videoId}` });
  if (read.type !== "page" || read.page.source.kind !== "youtube") throw new Error(`no captions for ${videoId}: ${JSON.stringify(read).slice(0, 300)}`);
  return { videoId, title: read.page.title, author: read.page.authorName, cues: read.page.source.cues };
}

async function loadTranscript(videoId: string): Promise<Transcript> {
  const cachePath = join(CACHE_DIR, `${videoId}.json`);
  if (existsSync(cachePath)) return JSON.parse(readFileSync(cachePath, "utf8"));
  const transcript = (await readStoredTranscript(videoId)) ?? (await readTranscriptFromYoutube(videoId));
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(cachePath, JSON.stringify(transcript));
  return transcript;
}

function groupIntoLines(cues: SubtitleCue[]): { start: number; text: string }[] {
  const lines: { start: number; text: string }[] = [];
  for (const cue of cues) {
    const last = lines.at(-1);
    if (last && cue.start - last.start < LINE_SECONDS) last.text += ` ${cue.text}`;
    else lines.push({ start: cue.start, text: cue.text });
  }
  return lines;
}

function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

const [target, pattern] = process.argv.slice(2);
if (!target) throw new Error("usage: transcript.ts <video url or id> [pattern]");
const videoId = extractYoutubeVideoId(target) ?? target;
const transcript = await loadTranscript(videoId);
const lines = groupIntoLines(transcript.cues);
console.error(`${transcript.title} (${transcript.author}), ${lines.length} lines, ${clock(transcript.cues.at(-1)?.end ?? 0)} long`);

const matcher = pattern ? new RegExp(pattern, "i") : null;
const wanted = new Set<number>();
lines.forEach((line, index) => {
  if (matcher && !matcher.test(line.text)) return;
  const spread = matcher ? CONTEXT_LINES : 0;
  for (let near = index - spread; near <= index + spread; near++) wanted.add(near);
});

let previous = -1;
for (const index of [...wanted].filter((i) => i >= 0 && i < lines.length).sort((a, b) => a - b)) {
  if (matcher && index !== previous + 1) console.log(`--- https://youtu.be/${videoId}?t=${Math.floor(lines[index]!.start)}`);
  console.log(`[${clock(lines[index]!.start)}] ${lines[index]!.text}`);
  previous = index;
}
