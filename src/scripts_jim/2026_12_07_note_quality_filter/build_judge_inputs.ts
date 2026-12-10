/**
 * Write what the judge reads for each note of split.csv (GOO-924): everything
 * the Claude Code note writer reads for a post, then our note.
 *
 * For a post that went to Claude Code we take the input it read from its run's
 * logs. An early run listed the image links instead of describing the images,
 * so we describe those images now with Gemini, as the `described` arm of the
 * A/B test `claude_x_images` does. For a post the pipeline checked we build the
 * same input from the run's logs: the post as it was stored, the descriptions
 * of its images and videos and the author's note history that the pipeline
 * read, rendered as of the moment the run started.
 *
 * Our `notes` table stores the note text with HTML codes such as `&quot;` in
 * place of quotation marks, which X never shows. The first judge read those
 * codes and rewrote notes over them, so the note text is decoded here.
 *
 * Each input lands in data/judge_inputs/<note id>.md, and a note that already
 * has one is skipped.
 *
 *   OPENROUTER_API_KEY=$OPENROUTER_TESTING_KEY bun run src/scripts_jim/2026_12_07_note_quality_filter/build_judge_inputs.ts
 */

import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Post } from "../../api/fetchEligiblePosts";
import type { AuthorNoteHistory } from "../../pipeline/input/authorHistory";
import { IMAGE_LINKS_HEADING } from "../../pipeline/input/claudeTweetInput";
import { describeImageFromUrl, type GeminiMediaResult } from "../../pipeline/media/mediaAnalysisGemini";
import { buildUserMessage, formatMediaItems } from "../../pipeline/prompts/input/userMessage";

const HERE = import.meta.dir;
const OUT_DIR = join(HERE, "data", "judge_inputs");
const RUNS_PER_REQUEST = 20;
// X no longer serves the images of some posts, mostly deleted ones. Such an
// image gets this text in place of a description.
const GONE_IMAGE_ERROR = "Failed to fetch image: 4";
const GONE_IMAGE_TEXT = "(X no longer serves this image, so it has no description.)";

interface SplitRow {
  note_id: string;
  run_id: string;
}

interface RunLogs {
  id: string;
  created_at: string;
  claudeInput: string | null;
  post: Post | null;
  gemini: GeminiMediaResult | null;
  history: AuthorNoteHistory | null;
}

function readSplit(): SplitRow[] {
  const [header, ...lines] = readFileSync(join(HERE, "split.csv"), "utf8").trim().split("\n");
  const columns = header!.split(",");
  return lines.map((line) => Object.fromEntries(line.split(",").map((value, i) => [columns[i], value])) as unknown as SplitRow);
}

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!);

async function fetchRuns(runIds: string[]): Promise<RunLogs[]> {
  const runs: RunLogs[] = [];
  for (let start = 0; start < runIds.length; start += RUNS_PER_REQUEST) {
    const { data, error } = await supabase
      .from("pipeline_runs")
      .select("id, created_at, claudeInput:logs->claude->>input, post:logs->tweet->post, gemini:logs->media->gemini, history:logs->inputs->author->noteHistory")
      .in("id", runIds.slice(start, start + RUNS_PER_REQUEST));
    if (error) throw new Error(`Reading the runs failed: ${error.message}`);
    runs.push(...(data as unknown as RunLogs[]));
  }
  return runs;
}

async function fetchNoteTexts(noteIds: string[]): Promise<Map<string, string>> {
  const texts = new Map<string, string>();
  for (let start = 0; start < noteIds.length; start += RUNS_PER_REQUEST) {
    const { data, error } = await supabase.from("notes").select("note_id, note_text").in("note_id", noteIds.slice(start, start + RUNS_PER_REQUEST));
    if (error) throw new Error(`Reading the notes failed: ${error.message}`);
    for (const row of data) texts.set(row.note_id, row.note_text);
  }
  return texts;
}

const HTML_CODES: Record<string, string> = { "&quot;": '"', "&#39;": "'", "&lt;": "<", "&gt;": ">", "&amp;": "&" };

/** The note as X shows it. `&amp;` comes last, so a code like `&amp;quot;` decodes only once. */
const decodeHtml = (text: string) => text.replace(/&(quot|#39|lt|gt|amp);/g, (code) => HTML_CODES[code]!);

/** Claude's input with its list of image links replaced by Gemini's description of each image. */
async function describeLinkedImages(input: string, runId: string): Promise<string> {
  const at = input.indexOf(IMAGE_LINKS_HEADING);
  if (at < 0) return input;
  const urls = input.slice(at + IMAGE_LINKS_HEADING.length).trim().split("\n").filter(Boolean);
  const described = await Promise.all(urls.map((url, i) => describeImageFromUrl(url, `judge.${runId}.image.${i}`).catch((error: Error) => {
    if (!error.message.startsWith(GONE_IMAGE_ERROR)) throw error;
    return { type: "image" as const, url, description: { description: GONE_IMAGE_TEXT, ocrText: "" } };
  })));
  return `${input.slice(0, at)}${IMAGE_LINKS_HEADING}\n${formatMediaItems(described)}`;
}

function pipelineInput(run: RunLogs): string {
  if (!run.post) throw new Error(`Run ${run.id} stored neither Claude's input nor the post`);
  return buildUserMessage({
    post: run.post,
    tweetMedia: run.gemini?.tweetMedia ?? [],
    quotedTweetMedia: run.gemini?.quotedTweetMedia ?? [],
    authorNoteHistory: run.history ?? undefined,
    now: new Date(run.created_at),
  });
}

async function writerInput(run: RunLogs): Promise<string> {
  return run.claudeInput ? describeLinkedImages(run.claudeInput, run.id) : pipelineInput(run);
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  const todo = readSplit().filter((row) => !existsSync(join(OUT_DIR, `${row.note_id}.md`)));
  console.log(`${todo.length} inputs to write`);
  const runs = new Map((await fetchRuns(todo.map((row) => row.run_id))).map((run) => [run.id, run]));
  const notes = await fetchNoteTexts(todo.map((row) => row.note_id));
  for (const row of todo) {
    const input = await writerInput(runs.get(row.run_id)!);
    writeFileSync(join(OUT_DIR, `${row.note_id}.md`), `# What our note writer read about the post\n\n${input}\n\n# Our note\n\n${decodeHtml(notes.get(row.note_id)!)}\n`);
  }
  console.log(`Wrote ${todo.length} inputs to ${OUT_DIR}`);
}

await main();
