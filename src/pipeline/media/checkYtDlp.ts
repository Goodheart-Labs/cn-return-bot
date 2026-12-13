/**
 * Checks that the yt-dlp first on PATH can still read a video's captions, the
 * way the services read them. It exits with an error when it cannot.
 *
 * The services box installs a new yt-dlp into a trial folder once a day
 * (ops/autodeploy.sh) and runs this with that folder first on PATH. Only when
 * it passes does the new version reach the services. yt-dlp 2026.12.06 crashed on every call that asks for the web
 * player first, which is what our caption calls do. Nothing caught that, and no
 * captions could be read for most of a day (GOO-916).
 *
 * YouTube sometimes refuses the proxy for a while, with its bot check or with
 * empty caption files, whatever the yt-dlp version. Such a read says nothing
 * about the yt-dlp on trial. On 2026-12-08 it rejected a good version for a day
 * (GOO-930). So this exits with its own code then, and the autodeploy tries
 * the version again later instead of rejecting it.
 *
 * Run it with `bun run check-yt-dlp`. It needs the residential proxy and the
 * PO token provider, so it only works on the services box or in an Actions run.
 */
import { YOUTUBE_VIDEO } from "../../site-checks/pages";
import { fetchYoutubeCaptions, YoutubeUnreachableError } from "./youtubeCaptions";

/** The video is 40 minutes long, so its captions have hundreds of lines. */
const MIN_CAPTION_CUES = 100;

/** The exit code for a read that never reached YouTube. ops/autodeploy.sh
 *  matches it. 75 is EX_TEMPFAIL, the usual code for "try again later". */
const EXIT_YOUTUBE_UNREACHABLE = 75;

const videoId = new URL(YOUTUBE_VIDEO.url).searchParams.get("v")!;
try {
  const captions = await fetchYoutubeCaptions({ videoId, url: YOUTUBE_VIDEO.url, audioLanguage: "en" });
  if (captions.kind !== "captions") throw new Error(`yt-dlp read no captions of ${YOUTUBE_VIDEO.url}: ${JSON.stringify(captions)}`);
  if (captions.cues.length < MIN_CAPTION_CUES) throw new Error(`yt-dlp read only ${captions.cues.length} caption lines of ${YOUTUBE_VIDEO.url}`);
  console.log(`yt-dlp read ${captions.cues.length} caption lines of ${YOUTUBE_VIDEO.url}`);
} catch (err) {
  if (!(err instanceof YoutubeUnreachableError)) throw err;
  console.error(`This says nothing about yt-dlp, because YouTube was not reached: ${err.message}`);
  process.exit(EXIT_YOUTUBE_UNREACHABLE);
}
