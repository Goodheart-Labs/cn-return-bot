/** Guards every image a runner's Claude opens with Read, before the model
 *  sees it.
 *
 *  2026-11-09: three Claude accounts were banned after outside images reached
 *  the model. What the guard does depends on the runner's image policy
 *  (imagePolicy in imageScreen.ts, GOO-958):
 *
 *  - "never", the default: it refuses every image and every PDF, as the hook
 *    did from 2026-11-17 to 2026-12-10. The prompts forbid images too, but a
 *    prompt is only a request.
 *  - "screened" (GOO-953): a Claude may look at any image, the post's own or
 *    one it downloaded from a source, and the hook screens each one first
 *    (screenImageForClaude in imageScreen.ts). Arachnid Shield must find no
 *    known abuse image, and OpenAI's moderation must give it a sexual score
 *    under 0.2. A match, a high score, an error of either service, or a host
 *    without their logins refuses it. A PDF is still refused, because Read
 *    shows its pages as images and the screens check images, not PDFs.
 *    pdftotext reads its text.
 *
 *  The runner adds the hook to every Claude it starts, on any box, whatever
 *  that box's own settings file holds. Run as a script it is the hook: Claude
 *  Code's tool call arrives as JSON on stdin. Its arguments are the policy and,
 *  for "screened", the runner's env file, which holds the Arachnid login and
 *  the OpenAI key. A hook that cannot run exits 2, which also refuses the
 *  Read. */
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync, writeFileSync } from "fs";
import * as path from "path";
import { imagePolicy, screenImageForClaude, type Image, type ImagePolicy } from "./imageScreen";

/** Arachnid and OpenAI take about a second each. */
const HOOK_TIMEOUT_SECONDS = 60;
const SCREEN_LOGIN_NAMES = ["ARACHNID_SHIELD_USERNAME", "ARACHNID_SHIELD_PASSWORD", "OPENAI_API_KEY"];

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".tif", ".tiff", ".heic", ".heif", ".avif", ".ico"]);
const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevs", "heim", "heis", "mif1", "msf1", "avif", "avis"]);

/** What a file's first bytes say it is. */
function fileKind(head: string): { kind: "pdf" } | { kind: "image"; type: string } | null {
  if (head.startsWith("%PDF")) return { kind: "pdf" };
  if (head.startsWith("\x89PNG")) return { kind: "image", type: "image/png" };
  if (head.startsWith("\xff\xd8\xff")) return { kind: "image", type: "image/jpeg" };
  if (head.startsWith("GIF8")) return { kind: "image", type: "image/gif" };
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return { kind: "image", type: "image/webp" };
  if (head.startsWith("II*\x00") || head.startsWith("MM\x00*")) return { kind: "image", type: "image/tiff" };
  if (head.startsWith("BM") && head.slice(6, 10) === "\0\0\0\0") return { kind: "image", type: "image/bmp" }; // a BMP header's reserved bytes
  if (head.slice(4, 8) === "ftyp" && HEIF_BRANDS.has(head.slice(8, 12))) return { kind: "image", type: head.slice(8, 12).startsWith("avi") ? "image/avif" : "image/heic" };
  return null;
}

const HEAD_BYTES = 16;

/** The file's first bytes, or null when it is no regular file the runner's user can open. */
function readHead(filePath: string): string | null {
  try {
    // Only a regular file: opening a pipe would hang the hook past its timeout.
    if (!statSync(filePath).isFile()) return null;
    const file = openSync(filePath, "r");
    try {
      const bytes = Buffer.alloc(HEAD_BYTES);
      return bytes.subarray(0, readSync(file, bytes, 0, HEAD_BYTES, 0)).toString("latin1");
    } finally {
      closeSync(file);
    }
  } catch {
    return null;
  }
}

const deny = (reason: string) => JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } });

type Screen = (image: Image) => Promise<string | null>;

/** What the hook prints for one tool call: a refusal, or nothing to let it through. */
export async function hookAnswer(input: string, policy: ImagePolicy, screen: Screen = screenImageForClaude): Promise<string> {
  const call = JSON.parse(input) as { tool_name?: string; cwd?: string; tool_input?: { file_path?: string } };
  const filePath = call.tool_input?.file_path;
  if (call.tool_name !== "Read" || typeof filePath !== "string") return "";
  const resolved = path.resolve(call.cwd ?? ".", filePath);
  const extension = path.extname(resolved).toLowerCase();
  const head = readHead(resolved);
  const kind = head === null ? null : fileKind(head);
  if (policy === "never") {
    const imageOrPdf = kind !== null || IMAGE_EXTENSIONS.has(extension) || extension === ".pdf";
    return imageOrPdf ? deny(`The note writer never opens an image or a PDF with Read (account bans, 2026-11-09). Do not copy or convert it to get around this. Work from text; for a PDF use pdftotext. Path: ${filePath}`) : "";
  }
  if (kind?.kind === "pdf" || extension === ".pdf") return deny(`Read shows a PDF's pages as images, which cannot be screened. Use pdftotext to read its text. Path: ${filePath}`);
  if (kind === null) {
    // A file with an image's name but a format the screen does not know is refused; anything else is text.
    return head !== null && IMAGE_EXTENSIONS.has(extension) ? deny(`This file has an image's name but no image format the screen knows. Path: ${filePath}`) : "";
  }
  try {
    const verdict = await screen({ type: kind.type, bytes: readFileSync(resolved) });
    return verdict === null ? "" : deny(`The image screen refused this image (${verdict}). Do not open, copy or convert it. Path: ${filePath}`);
  } catch (err) {
    return deny(`The image could not be screened (${(err as Error).message.slice(0, 200)}), so it cannot be opened now. Path: ${filePath}`);
  }
}

/** The box's settings with the hook added. `envFile` is the runner's env
 *  file, from which the hook reads the screens' logins under "screened". */
export function withImageGuard(settings: Record<string, any>, policy: ImagePolicy, envFile: string): Record<string, any> {
  const args = policy === "never" ? `"never"` : `"screened" "${envFile}"`;
  const command = `"${process.execPath}" "${import.meta.path}" ${args} || exit 2`;
  const guard = { matcher: "Read", hooks: [{ type: "command", command, timeout: HOOK_TIMEOUT_SECONDS }] };
  return { ...settings, disableAllHooks: false, hooks: { ...settings.hooks, PreToolUse: [...(settings.hooks?.PreToolUse ?? []), guard] } };
}

/** Writes the box's settings file plus the hook for the runner's image policy
 *  into the run folder and returns the new file's path, for
 *  `claude --settings`. */
export function guardedSettingsFile(runDir: string, settingsFile: string, envFile: string): string {
  // A box with no settings file still gets the hook. A file that cannot be
  // parsed throws: starting Claude without the box's own rules would be worse.
  const settings = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, "utf8")) : {};
  const file = path.join(runDir, "settings.json");
  writeFileSync(file, JSON.stringify(withImageGuard(settings, imagePolicy(), envFile)));
  return file;
}

/** Sets the screens' logins from the env file, because a Claude's own
 *  environment does not hold them. A missing file leaves them unset, and the
 *  screen then refuses every image. */
function loadScreenLogins(envFile: string | undefined) {
  if (!envFile || !existsSync(envFile)) return;
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const [name, ...value] = line.split("=");
    if (name && SCREEN_LOGIN_NAMES.includes(name.trim())) process.env[name.trim()] = value.join("=").trim().replace(/^["']|["']$/g, "");
  }
}

if (import.meta.main) {
  // Anything but "screened" refuses every image, so a hook called wrongly fails safe.
  const policy: ImagePolicy = process.argv[2] === "screened" ? "screened" : "never";
  if (policy === "screened") loadScreenLogins(process.argv[3]);
  process.stdout.write(await hookAnswer(await Bun.stdin.text(), policy));
}
