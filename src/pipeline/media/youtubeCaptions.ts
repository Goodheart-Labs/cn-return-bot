/**
 * YouTube captions, for both pipelines. Common Notes reads a video's claims
 * off its captions and points each claim at the moment it was said. The X
 * pipeline's source verifier reads a cited video's captions as its transcript.
 *
 * Captions are the one thing about a video that the Data API cannot give us,
 * because its caption endpoints only serve the video's owner. So they come
 * through yt-dlp, acting as YouTube's own web player, through the residential
 * proxy.
 */

import { decodeHtmlEntities } from "../utils/html";
import { hideProxyAddress, withResidentialProxy } from "../utils/residentialProxy";
import type { YoutubeVideo } from "./youtubeDataApi";
import { proxyArgs, runYtDlp } from "./ytDlpDownload";

/** The parts of a video that reading its captions needs. */
type CaptionVideo = Pick<YoutubeVideo, "videoId" | "url" | "audioLanguage">;

/** How much of yt-dlp's complaint goes into an error message. */
const MAX_REASON_LENGTH = 200;

/** How much of yt-dlp's warnings goes into the explanation of a missing
 *  transcript. A few warnings fit, and a flood of them does not fill the log. */
const MAX_WARNINGS_LENGTH = 600;

/** The words in an item's error that say its source could not be reached. The
 *  retry sweep finds such items by them (fetchRetryableErrorItems), so they
 *  must stay in the message of YoutubeUnreachableError. */
export const SOURCE_UNREACHABLE_TEXT = "could not be reached";

/** YouTube could not be reached, as opposed to YouTube answering that the
 *  video has no captions. The caller must treat this as a network failure:
 *  retry later, never record it as a fact about the video. Before GOO-169
 *  every such failure became "No transcript available" and the item was
 *  marked a permanent error. */
export class YoutubeUnreachableError extends Error {
  constructor(url: string, reason: string) {
    super(`YouTube ${SOURCE_UNREACHABLE_TEXT} for ${url}: ${reason}`);
    this.name = "YoutubeUnreachableError";
  }
}

/** What yt-dlp prints when the trouble is the path to YouTube rather than the
 *  video: the residential proxy's requests hanging or being refused, a proxy
 *  address YouTube has flagged as a bot, our own kill of a hung call, or a PO
 *  token YouTube did not accept. YouTube's bot check reads "Sign in to confirm
 *  you're not a bot", with a straight or a curly apostrophe. */
const YOUTUBE_UNREACHABLE_RE =
  /Unable to download (API page|webpage)|operation timed out|ETIMEDOUT|wrong version number|HTTP Error 429|Sign in to confirm you.re not a bot|PO Token/i;

/** What yt-dlp prints for a video YouTube shows only to signed-in adults. No
 *  retry opens such a video without a signed-in account, so it is a fact
 *  about the video and not a failure to reach YouTube (GOO-422). */
const AGE_RESTRICTED_RE = /Sign in to confirm your age/i;

/** How long one caption call may run before it is killed and counted as not
 *  having reached YouTube. A good call through the proxy takes 6 to 25
 *  seconds; one that is still running after a minute is hung on a dead proxy
 *  address, and a fresh address is what helps, not more waiting. */
const CAPTION_CALL_TIMEOUT_MS = 60_000;

/** Where the PO token provider listens: the bgutil server that
 *  ops/cn-pot-provider.service runs on the services machine and that
 *  .github/actions/setup-youtube-captions starts in an Actions run. */
const PO_TOKEN_PROVIDER_URL = process.env.PO_TOKEN_PROVIDER_URL ?? "http://127.0.0.1:4416";

/** A PO token for one video's captions. A PO token ("proof of origin") is
 *  what YouTube's web player presents to show it is a real player; without
 *  one YouTube lists a video's captions and refuses to hand them over. The
 *  provider generates it by running YouTube's own attestation script, in ten
 *  milliseconds once warm.
 *
 *  We ask the provider ourselves instead of letting yt-dlp's bgutil plugin do
 *  it, because the plugin passes yt-dlp's proxy on to the provider. The token
 *  was then generated through the residential proxy, whose path to Google
 *  hangs for hours at a time, and every caption call died waiting for it. A
 *  token is bound to the video, not to an address, so one generated directly
 *  is accepted for a download that goes through the proxy. */
async function fetchPoToken(videoId: string): Promise<string> {
  let answer: { poToken?: string; error?: string };
  try {
    const response = await fetch(`${PO_TOKEN_PROVIDER_URL}/get_pot`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content_binding: videoId }),
      signal: AbortSignal.timeout(CAPTION_CALL_TIMEOUT_MS),
    });
    answer = (await response.json()) as { poToken?: string; error?: string };
  } catch (err: any) {
    throw new Error(`The PO token provider at ${PO_TOKEN_PROVIDER_URL} did not answer (${err?.message}). YouTube captions cannot be fetched without it; see ops/README.md.`);
  }
  if (!answer.poToken) throw new Error(`The PO token provider gave no token: ${answer.error ?? "empty answer"}`);
  return answer.poToken;
}

/** The arguments that make yt-dlp fetch captions as YouTube's own web player
 *  with the given token. Every other client yt-dlp would try first spends a
 *  minute and a half timing out on YouTube's internal API through the proxy. */
const webPlayerArgs = (poToken: string): string[] => ["--extractor-args", `youtube:player_client=web;po_token=web.subs+${poToken}`];

/** One yt-dlp process that dumps the video's details as JSON, through the
 *  given proxy and as the web player with its token, returning what it wrote
 *  on both streams. Unlike execYtDlp it never throws on a non-zero exit,
 *  because the caller has to read stderr in every case: with
 *  --ignore-no-formats-error yt-dlp exits zero after a request that never got
 *  an answer, and stderr is the only place that says so. A call we killed for
 *  taking too long is reported as a timeout, which YOUTUBE_UNREACHABLE_RE
 *  counts as not having reached YouTube. */
async function dumpVideoJson(video: CaptionVideo, proxyUrl: string | undefined): Promise<{ stdout: string; stderr: string }> {
  const args = [...proxyArgs(proxyUrl), ...webPlayerArgs(await fetchPoToken(video.videoId)), "--dump-single-json", "--skip-download", "--ignore-no-formats-error", video.url];
  const run = await runYtDlp(args, CAPTION_CALL_TIMEOUT_MS);
  // Node gives a text code such as ENOENT when yt-dlp could not be started at
  // all, and a number when it ran and exited with an error. A process that
  // never ran says nothing about the video, so it must not end up as "no
  // captions".
  if (typeof run.error?.code === "string") throw new Error(`yt-dlp could not run: ${hideProxyAddress(run.error.message).slice(0, MAX_REASON_LENGTH)}`);
  return { stdout: run.stdout, stderr: run.error?.killed ? `${run.stderr}\nyt-dlp operation timed out` : run.stderr };
}

/** One caption track of a video, as yt-dlp's JSON dump describes it. */
export interface CaptionTrack {
  /** yt-dlp's name for the track, such as `en`, `en-US-orig` or `en-ko`. */
  code: string;
  /** "uploaded" means a person wrote it. "automatic" means YouTube's speech
   *  recognition made it. */
  kind: "uploaded" | "automatic";
  /** The track's WebVTT file. */
  url: string;
}

/** The track's language without its region or variant: `en` for `en-US-orig`. */
const baseLanguage = (code: string): string => code.split("-")[0]!.toLowerCase();

/** YouTube offers every video's captions machine-translated into a hundred
 *  languages, made on request. Such a file's address carries the target
 *  language as `tlang`. YouTube answers "HTTP Error 429: Too Many Requests"
 *  to almost every such request, whatever the address, the timing or the PO
 *  token (GOO-276). The video's own tracks it serves every time. So we never
 *  ask for a translation. */
const isMachineTranslation = (track: CaptionTrack): boolean => new URL(track.url).searchParams.has("tlang");

/** The tracks in yt-dlp's JSON dump of a video, the uploaded ones first. Only
 *  the WebVTT form of each is kept, because that is the form we parse. */
export function captionTracksFromDump(dump: { subtitles?: Record<string, any[]>; automatic_captions?: Record<string, any[]> }): CaptionTrack[] {
  const tracksOf = (kind: CaptionTrack["kind"], byCode: Record<string, any[]> | undefined): CaptionTrack[] =>
    Object.entries(byCode ?? {}).flatMap(([code, files]) => files.filter((file) => file.ext === "vtt").map((file) => ({ code, kind, url: file.url as string })));
  return [...tracksOf("uploaded", dump.subtitles), ...tracksOf("automatic", dump.automatic_captions)];
}

/**
 * The one track we download, or null when the video has no original track at
 * all. English comes first, because everything downstream of the transcript
 * is written in English. After that comes the language the video is spoken
 * in, which the Data API reports, and then any other original track. Within
 * one language, a track a person wrote beats speech recognition, and the
 * shortest code is the plain track: `en` before `en-JkeT_87f4cc`.
 *
 * Many channels let YouTube dub their videos into other languages. Such a
 * video has an audio track per language and a speech recognition track per
 * audio track, so an English dub of a Spanish video brings its own English
 * captions. yt-dlp names these `<language>-orig`. On such a video it gives the
 * plain name `en` to a machine translation. So a code alone never says whether
 * a track is a translation, and we look at the track's address instead.
 */
export function chooseCaptionTrack(tracks: CaptionTrack[], audioLanguage: string | null): CaptionTrack | null {
  const preferredLanguages = ["en", ...(audioLanguage ? [baseLanguage(audioLanguage)] : [])];
  const languageRank = (track: CaptionTrack): number => {
    const rank = preferredLanguages.indexOf(baseLanguage(track.code));
    return rank === -1 ? preferredLanguages.length : rank;
  };
  const kindRank = (track: CaptionTrack): number => (track.kind === "uploaded" ? 0 : 1);
  const byPreference = (a: CaptionTrack, b: CaptionTrack): number =>
    languageRank(a) - languageRank(b) || kindRank(a) - kindRank(b) || a.code.length - b.code.length;
  return tracks.filter((track) => !isMachineTranslation(track)).toSorted(byPreference)[0] ?? null;
}

/** The video's caption tracks, as yt-dlp's dump of its player response lists
 *  them. The player response is what a YouTube player downloads before it
 *  plays a video, and its list of caption tracks is the list a viewer's CC
 *  button offers. */
type CaptionListing =
  | { kind: "tracks"; tracks: CaptionTrack[] }
  | { kind: "none"; why: string }
  | { kind: "age_restricted" };

/** Every caption track the video has, or why there is none: YouTube answered
 *  and listed no tracks, or YouTube shows the video only to signed-in adults.
 *  The addresses carry the PO token.
 *
 *  Success is judged by the tracks in the dump and never by the warnings,
 *  because a call that got the tracks can still print "HTTP Error 429" for a
 *  page it did not need. A call that got no tracks and whose output says
 *  YouTube was not reached throws YoutubeUnreachableError, and the proxy
 *  wrapper runs it again on a fresh connection until its tries run out. */
async function listCaptionTracks(video: CaptionVideo, proxyUrl: string | undefined): Promise<CaptionListing> {
  const { stdout, stderr } = await dumpVideoJson(video, proxyUrl);
  const dump = stdout.trim() ? JSON.parse(stdout) : {};
  const tracks = dump ? captionTracksFromDump(dump) : [];
  if (tracks.length) return { kind: "tracks", tracks };
  const answer = readTracklessAnswer(stderr);
  if (answer.kind === "unreachable") throw new YoutubeUnreachableError(video.url, answer.line.trim().slice(0, MAX_REASON_LENGTH));
  if (answer.kind === "age_restricted") return answer;
  // Sometimes yt-dlp prints the word null instead of the video's
  // description. Then it learned nothing about the video. Both times this
  // happened, on 2026-10-27, the videos had captions. So a null dump means
  // we did not reach YouTube, and it is never "no captions" (GOO-652).
  if (dump === null) throw new YoutubeUnreachableError(video.url, `yt-dlp described no video${ytDlpWarnings(stderr)}`.slice(0, MAX_REASON_LENGTH));
  return { kind: "none", why: `YouTube listed no caption tracks${ytDlpWarnings(stderr)}` };
}

/** yt-dlp's complaints, quoted after a sentence that explains a missing
 *  transcript, or nothing when yt-dlp printed none. On 2026-10-27 the CNN
 *  videos without served captions printed only warnings about video formats
 *  (GOO-603). Quoting them anyway means a new complaint from yt-dlp shows up
 *  in the run log the first time it happens. */
function ytDlpWarnings(stderr: string): string {
  const complaints = hideProxyAddress(stderr).split("\n").map((line) => line.trim()).filter(Boolean).join(" | ");
  return complaints ? `. yt-dlp said: ${complaints.slice(0, MAX_WARNINGS_LENGTH)}` : "";
}

/** What a dump without caption tracks means, read from yt-dlp's complaints:
 *  YouTube was not reached, the video is age-restricted, or the video simply
 *  has no captions. */
export function readTracklessAnswer(stderr: string): { kind: "none" } | { kind: "age_restricted" } | { kind: "unreachable"; line: string } {
  if (AGE_RESTRICTED_RE.test(stderr)) return { kind: "age_restricted" };
  const unreachableLine = stderr.split("\n").find((line) => YOUTUBE_UNREACHABLE_RE.test(line));
  return unreachableLine ? { kind: "unreachable", line: unreachableLine } : { kind: "none" };
}

/** The caption file's text, fetched through the given proxy. Any failure
 *  means YouTube was not reached. */
async function downloadCaptionFile(videoUrl: string, track: CaptionTrack, proxyUrl: string | undefined): Promise<string> {
  try {
    const response = await fetch(track.url, { proxy: proxyUrl, signal: AbortSignal.timeout(CAPTION_CALL_TIMEOUT_MS) } as RequestInit);
    if (!response.ok) throw new Error(`HTTP ${response.status} for the caption file`);
    return await response.text();
  } catch (err) {
    throw new YoutubeUnreachableError(videoUrl, hideProxyAddress(err instanceof Error ? err.message : String(err)).slice(0, MAX_REASON_LENGTH));
  }
}

/** What YouTube answered about a video's captions. */
export type YoutubeCaptions =
  | { kind: "captions"; cues: SubtitleCue[] }
  /** The video has no captions in its own language. `why` says which step
   *  found none, for the run log. */
  | { kind: "none"; why: string }
  /** YouTube shows the video only to signed-in adults. */
  | { kind: "age_restricted" };

/**
 * The video's captions as timestamped cues, or what YouTube answered instead.
 * When YouTube could not be reached at all, this throws a
 * YoutubeUnreachableError, so that a proxy outage is never recorded as a
 * video without captions (GOO-169).
 *
 * This is the only retry loop for captions. Each try runs on a fresh proxy
 * connection. A try lists the tracks unless an earlier try already did, and
 * then downloads one. The listing can be kept, because its track addresses
 * work from any connection (GOO-776). The one exception is a refused caption
 * file. The addresses carry the PO token, and after a refusal that token's
 * integrity token is dropped, so the next try lists again.
 */
export async function fetchYoutubeCaptions(video: CaptionVideo): Promise<YoutubeCaptions> {
  let listing: CaptionListing | null = null;
  return withResidentialProxy(
    video.url,
    async (proxyUrl) => {
      const current = (listing ??= await listCaptionTracks(video, proxyUrl));
      if (current.kind !== "tracks") return current;
      const track = chooseCaptionTrack(current.tracks, video.audioLanguage);
      if (!track) return { kind: "none", why: `YouTube listed only machine translations (${current.tracks.map((t) => t.code).join(", ")})` };
      const file = await downloadCaptionFile(video.url, track, proxyUrl);
      if (isRefusedCaptionFile(file)) {
        listing = null;
        await invalidateIntegrityToken();
        throw new YoutubeUnreachableError(video.url, `YouTube listed the ${track.kind} ${track.code} track and served ${file.length} characters that are not a caption file`);
      }
      const cues = parseSubtitleToCues(file);
      return cues.length ? { kind: "captions", cues } : { kind: "none", why: `the ${track.kind} ${track.code} track's file holds no captions` };
    },
    (err) => err instanceof YoutubeUnreachableError,
  );
}

/** Makes the PO token provider throw away its integrity token, so the next
 *  try's PO token is built on a fresh one.
 *
 *  The provider gets an integrity token from Google's BotGuard check and
 *  builds every PO token on it for 12 hours. Google hands out two kinds. With
 *  one kind, YouTube serves caption files. With the other, YouTube still lists
 *  a video's caption tracks but answers every caption file with nothing. On
 *  the services machine the provider logs every integrity token it gets. From
 *  2026-11-14 to 2026-11-17 it got six. The three 89-character tokens served
 *  captions (100 of 113 reads, and none of the 13 failures was an empty
 *  file), and the three 93-character tokens did not (1 of 86 reads). A GitHub
 *  runner with the same yt-dlp, provider and proxy read the same videos
 *  without trouble on 2026-11-17 (GOO-776). Before this, one bad token meant
 *  12 hours without any transcript. */
async function invalidateIntegrityToken(): Promise<void> {
  const response = await fetch(`${PO_TOKEN_PROVIDER_URL}/invalidate_it`, { method: "POST", signal: AbortSignal.timeout(CAPTION_CALL_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`The PO token provider at ${PO_TOKEN_PROVIDER_URL} refused to drop its integrity token (HTTP ${response.status}).`);
}

/** Whether what YouTube served for a listed track is not a caption file at
 *  all: an empty answer or a page. That is YouTube refusing the download, not
 *  a video without captions. From 2026-11-11 to 2026-11-16, 49 of 57 videos
 *  got no transcript, against 9 of 132 on 2026-11-08 and 2026-11-09. The
 *  young ones failed with "the track's file holds no captions", and the older
 *  ones were finished as videos nobody can check. A caption file with a
 *  WEBVTT header and no cues is a real empty track. */
export function isRefusedCaptionFile(content: string): boolean {
  return !/^WEBVTT(\s|$)/.test(content.trimStart()) && !/\d\s*-->\s*\d/.test(content);
}

export interface SubtitleCue {
  /** Start time in seconds (float). */
  start: number;
  /** End time in seconds (float). */
  end: number;
  text: string;
}

/** Turn a subtitle timecode into seconds. It accepts the forms "00:01:23.456",
 *  "01:23,456" and "83.4". */
function parseTimecode(tc: string): number {
  return tc.replace(",", ".").split(":").reduce((acc, part) => acc * 60 + Number(part), 0);
}

/**
 * Parse a WEBVTT or SRT subtitle file into cues that carry a start and an end
 * time. Every line is stripped of its cue tags and its HTML entities, and a
 * line that repeats the line before it is dropped. Each surviving line is
 * tagged with the start and the end of the cue it sits in. The plain text
 * version below builds on this function and joins the cue texts together.
 */
export function parseSubtitleToCues(content: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  let prev = "";
  let curStart = 0;
  let curEnd = 0;
  // No spoken text can come before the first timing line, so everything above
  // it is a header and is thrown away. Naming the headers one by one is not
  // enough: a file can open with a style block whose CSS would otherwise be
  // read as the video's first words.
  let started = false;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line === "WEBVTT") continue;
    if (line.startsWith("NOTE ")) continue;
    const arrow = line.indexOf("-->");
    if (arrow === -1 && !started) continue;
    if (arrow !== -1) {
      started = true;
      // A timing line looks like "00:00:00.000 --> 00:00:02.000 align:start position:0%".
      // It can carry extra layout settings, so we keep only the word next to
      // the arrow on each side.
      curStart = parseTimecode(line.slice(0, arrow).trim().split(/\s+/).pop() ?? "0");
      curEnd = parseTimecode(line.slice(arrow + 3).trim().split(/\s+/)[0] ?? "0");
      continue;
    }
    if (/^\d+$/.test(line)) continue; // A line of only digits is an SRT cue number.
    const cleaned = decodeHtmlEntities(line.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
    if (!cleaned) continue;
    // YouTube's automatic captions build a line up word by word, so they repeat
    // the same line many times.
    if (cleaned === prev) continue;
    cues.push({ start: curStart, end: curEnd, text: cleaned });
    prev = cleaned;
  }
  return cues;
}

/** The captions as one plain text, for a reader that needs no timestamps. */
export function captionsToText(cues: SubtitleCue[]): string {
  return cues.map((cue) => cue.text).join(" ");
}
