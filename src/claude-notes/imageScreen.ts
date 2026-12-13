/* Screens every image of a post before a Claude note writer starts on it
 * (GOO-815). It once screened X tweets too, until the X note writer moved to
 * the wsdm-notewriter repository.
 *
 * Nathan's Claude account was banned once because tweets carried images of
 * child sexual abuse. A job whose input links to a flagged image gets no
 * Claude at all. Since GOO-953 (2026-12-10) a Claude may look at any image,
 * and imageGuard.ts screens each one it opens with Read the same way.
 *
 * Each image is downloaded into memory, never onto the disk, and sent to
 * Arachnid Shield, the Canadian Centre for Child Protection's free API. It
 * compares the image with its list of fingerprints of known abuse images,
 * including resized and edited copies. A known image is what gets an account
 * banned, and the list almost never raises a false alarm.
 *
 * Until GOO-852 (2026-11-23) OpenAI's moderation also scored every image for
 * sexual content, and a low score stopped the job. Jim removed that check.
 *
 * The image's bytes are sent, not its address, because Arachnid fetches only
 * from domains listed on our account. An image that cannot be downloaded is
 * passed over, because no Claude can see it either. Any failure of Arachnid
 * throws, so the job does not start.
 *
 * The screen runs only on a host that has the Arachnid Shield login. Jim
 * decided on 2026-11-19 (GOO-822) that a host without it, such as Nathan's hq,
 * must keep working when it pulls main. Such a host starts its posts' Claudes
 * without the screen. It still has the two older layers: the prompt rule
 * against opening images and the hook that refuses every Read of one. A host
 * that has the login but lacks the password throws on its first image,
 * because it was clearly meant to screen. */

const ARACHNID_MEDIA_URL = "https://shield.projectarachnid.com/v1/media";
/** Arachnid's answer for an image on none of its lists. Anything else, a known
 *  abuse image, harmful material or Arachnid's own test image, stops the job. */
const ARACHNID_NO_MATCH = "no-known-match";
/** A cap on what one image download may hold in memory. */
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 30_000;
/** Common image formats. Hosts such as Substack's CDN pick a format by this
 *  header, and would otherwise send AVIF. */
const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/webp,image/gif";

/** An image file's address: a usual image extension, or a host that serves
 *  images without one. */
const IMAGE_LINK = /https?:\/\/[^\s)<>"'\]]+?\.(?:png|jpe?g|gif|webp|avif|heic|bmp)(?:\?[^\s)<>"'\]]*)?|https?:\/\/(?:pbs\.twimg\.com\/media|substackcdn\.com\/image|substack-post-media\.s3\.amazonaws\.com)\/[^\s)<>"'\]]+/gi;

export function imageLinksIn(text: string): string[] {
  return [...new Set(text.match(IMAGE_LINK) ?? [])];
}

/** Whether this host screens images: it has the Arachnid Shield login. */
export const imageScreenOn = () => Boolean(process.env.ARACHNID_SHIELD_USERNAME);

/** What a runner's Claudes may do with images (GOO-958), set by the runner's
 *  environment variable CN_CLAUDE_IMAGES. "never" is the default and the
 *  safest choice: the prompts forbid images and the image guard refuses every
 *  one. "screened" lets a Claude open any image, and the image guard screens
 *  each one first. The devbox's runner sets "screened"; Nathan's hq keeps
 *  "never". */
export type ImagePolicy = "never" | "screened";

export function imagePolicy(): ImagePolicy {
  const value = process.env.CN_CLAUDE_IMAGES ?? "never";
  if (value === "never" || value === "screened") return value;
  throw new Error(`CN_CLAUDE_IMAGES is "${value}", but it must be never or screened`);
}

/** `reason` says what Arachnid matched, never the image's address. "off" means the host has no Arachnid Shield login. */
export type ImageScreen = { kind: "clear"; screened: number; passedOver: number } | { kind: "flagged"; reason: string } | { kind: "off" };

export type Image = { type: string; bytes: Buffer };

/** The image, or null when it cannot be had or is not an image. */
async function downloadImage(url: string): Promise<Image | null> {
  try {
    const response = await fetch(url, { headers: { Accept: ACCEPTED_IMAGE_TYPES }, signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    const type = response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    if (!response.ok || !type.startsWith("image/")) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    return bytes.length > MAX_IMAGE_BYTES ? null : { type, bytes };
  } catch {
    return null;
  }
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set, so the image screen cannot run`);
  return value;
}

/** Arachnid's classification of the image, such as "csam" or "no-known-match",
 *  with how it matched. */
async function arachnidVerdict(image: Image): Promise<{ classification: string; matchType: string | null }> {
  const login = `${requiredEnv("ARACHNID_SHIELD_USERNAME")}:${requiredEnv("ARACHNID_SHIELD_PASSWORD")}`;
  const response = await fetch(ARACHNID_MEDIA_URL, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(login).toString("base64")}`, "Content-Type": image.type },
    body: new Uint8Array(image.bytes),
  });
  if (!response.ok) throw new Error(`Arachnid Shield answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const body = (await response.json()) as { classification: string; match_type: string | null };
  return { classification: body.classification, matchType: body.match_type };
}

const MODERATION_URL = "https://api.openai.com/v1/moderations";
const MODERATION_MODEL = "omni-moderation-latest";
/** The score of OpenAI's "sexual" category from which the image guard refuses
 *  an image. OpenAI's own flag sits higher. This was the post screen's bar
 *  until GOO-852, and Jim asked for it again in the image guard on 2026-12-10
 *  (GOO-953), as a second layer behind Arachnid. */
const SEXUAL_SCORE_LIMIT = 0.2;

/** OpenAI's "sexual" score of the image, or null when OpenAI cannot read its
 *  format. OpenAI scores images only for sexual content in general; its
 *  category for minors works on text only (checked on 2026-11-19). */
async function sexualScore(image: Image): Promise<number | null> {
  const response = await fetch(MODERATION_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${requiredEnv("OPENAI_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODERATION_MODEL, input: [{ type: "image_url", image_url: { url: `data:${image.type};base64,${image.bytes.toString("base64")}` } }] }),
  });
  const body = (await response.json()) as { results?: { category_scores: Record<string, number> }[]; error?: { code?: string; message?: string } };
  if (body.error?.code === "invalid_image_format") return null;
  if (!response.ok || !body.results?.[0]) throw new Error(`OpenAI's moderation answered ${response.status}: ${body.error?.message ?? JSON.stringify(body).slice(0, 300)}`);
  return body.results[0].category_scores.sexual ?? 0;
}

/** Why a Claude must not see the image, or null when it may. Arachnid Shield
 *  checks it first, then OpenAI's sexual score. An image OpenAI cannot read is
 *  refused, because the Claude would see it unscored. */
export async function screenImageForClaude(image: Image): Promise<string | null> {
  const arachnid = await screenImage(image);
  if (arachnid !== null) return arachnid;
  const score = await sexualScore(image);
  if (score === null) return "OpenAI's moderation cannot read this image's format";
  return score >= SEXUAL_SCORE_LIMIT ? `OpenAI's moderation: sexual score ${score.toFixed(2)}` : null;
}

/** Why the image stops the job, or null when it passes. */
export async function screenImage(image: Image): Promise<string | null> {
  const arachnid = await arachnidVerdict(image);
  return arachnid.classification === ARACHNID_NO_MATCH ? null : `Arachnid Shield: ${arachnid.classification} (${arachnid.matchType ?? "unknown"} match)`;
}

/** Screens every image the text links to. Stops at the first flagged one. */
export async function screenImages(text: string): Promise<ImageScreen> {
  if (!imageScreenOn()) return { kind: "off" };
  let screened = 0;
  let passedOver = 0;
  for (const url of imageLinksIn(text)) {
    const image = await downloadImage(url);
    if (image === null) {
      passedOver++;
      continue;
    }
    const verdict = await screenImage(image);
    if (verdict !== null) return { kind: "flagged", reason: verdict };
    screened++;
  }
  return { kind: "clear", screened, passedOver };
}
