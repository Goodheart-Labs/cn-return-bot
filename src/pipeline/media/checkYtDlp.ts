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
 * Run it with `bun run check-yt-dlp`. It needs the residential proxy and the
 * PO token provider, so it only works on the services box or in an Actions run.
 */
import { YOUTUBE_VIDEO } from "../../site-checks/pages";
import { fetchYoutubeCaptions } from "./youtubeCaptions";

/** The video is 40 minutes long, so its captions have hundreds of lines. */
const MIN_CAPTION_CUES = 100;

const videoId = new URL(YOUTUBE_VIDEO.url).searchParams.get("v")!;
const captions = await fetchYoutubeCaptions({ videoId, url: YOUTUBE_VIDEO.url, audioLanguage: "en" });
if (captions.kind !== "captions") throw new Error(`yt-dlp read no captions of ${YOUTUBE_VIDEO.url}: ${JSON.stringify(captions)}`);
if (captions.cues.length < MIN_CAPTION_CUES) throw new Error(`yt-dlp read only ${captions.cues.length} caption lines of ${YOUTUBE_VIDEO.url}`);
console.log(`yt-dlp read ${captions.cues.length} caption lines of ${YOUTUBE_VIDEO.url}`);
