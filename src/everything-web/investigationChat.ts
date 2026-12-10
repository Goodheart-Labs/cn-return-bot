import { execFileSync, spawn } from "child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import * as os from "os";
import * as path from "path";
import type { Plugin } from "vite";
import type { ChatFile, ChatMessage } from "./src/lib/investigationChat";

/* A chat with Claude for the pages that exist only in development, such as
 * the failure viewer of GOO-912. An investigation in src/scripts_jim offers
 * it by keeping a chat_prompt.md in its folder. Each chat has an id, and the
 * prompt's {id} stands for it, so one prompt serves every note of a page.
 *
 * A message is POSTed to /__scripts_jim_chat/<folder>/<id>. The server saves
 * it to <folder>/data/chats/<id>.json, answers at once, and starts
 * `claude -p` on the devbox's own Claude login. Claude's answer lands in the
 * same file, and a later message continues the same Claude session. The page
 * reads the file through the investigation-data middleware, so a reload or a
 * dropped tunnel loses nothing.
 *
 * Claude may read files and the web but may not change anything. It starts in
 * the investigation's folder and may also read ~/dev/data, where the
 * investigations keep their data outside the repository. The note writer's
 * hook that screens every image Claude opens with Read and refuses a PDF
 * (src/claude-notes/imageGuard.ts) runs here too, because the posts come from
 * X's feeds. It reads the Arachnid login from the runner's env file. */

const SCRIPTS_JIM = path.resolve(__dirname, "../scripts_jim");
const REPO = path.resolve(__dirname, "../..");
const CHAT_ROUTE = "/__scripts_jim_chat";
const PROMPT_FILE = "chat_prompt.md";
const LOCAL_DATA = path.join(os.homedir(), "dev/data");
const CHAT_ID = /^[\w-]+$/;
const READ_ONLY_TOOLS = "Read,Grep,Glob,WebSearch,WebFetch";
const CHANGING_TOOLS = "Bash,Edit,Write,NotebookEdit";
/** A Claude still at one answer after this long is stuck and is stopped. */
const ANSWER_MAX_MS = 20 * 60_000;

const chatFile = (folder: string, id: string) => path.join(folder, "data", "chats", `${id}.json`);
const readChat = (file: string): ChatFile => (existsSync(file) ? JSON.parse(readFileSync(file, "utf-8")) : { sessionId: null, messages: [] });

function addMessage(file: string, message: Omit<ChatMessage, "at">, sessionId?: string) {
  const chat = readChat(file);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ sessionId: sessionId ?? chat.sessionId, messages: [...chat.messages, { at: new Date().toISOString(), ...message }] }, null, 1));
}

/** The image guard's settings, for `claude --settings`. The guard module runs
 *  only under Bun, and the development server runs under Node, so Bun writes
 *  them. The chat follows CN_CLAUDE_IMAGES like a runner, so it refuses every
 *  image unless the server was started with CN_CLAUDE_IMAGES=screened. */
const RUNNER_ENV_FILE = process.env.CN_ENV_FILE ?? path.join(os.homedir(), ".config/cn-notes/env");
const imageGuardSettings = () =>
  execFileSync("bun", ["-e", `import { withImageGuard } from "./src/claude-notes/imageGuard"; import { imagePolicy } from "./src/claude-notes/imageScreen"; console.log(JSON.stringify(withImageGuard({}, imagePolicy(), ${JSON.stringify(RUNNER_ENV_FILE)})))`], { cwd: REPO, encoding: "utf-8" }).trim();

/** Runs Claude on the message and saves its answer, or what went wrong. */
function answer(folder: string, id: string, text: string, sessionId: string | null, settings: string, onDone: () => void) {
  const file = chatFile(folder, id);
  const prompt = readFileSync(path.join(folder, PROMPT_FILE), "utf-8").replaceAll("{id}", id);
  const args = ["-p", "--output-format", "json", "--model", "opus", "--effort", "high", "--append-system-prompt", prompt];
  args.push("--add-dir", LOCAL_DATA, "--allowedTools", READ_ONLY_TOOLS, "--disallowedTools", CHANGING_TOOLS, "--settings", settings);
  if (sessionId) args.push("--resume", sessionId);
  const claude = spawn("claude", args, { cwd: folder, stdio: ["pipe", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  claude.stdout.on("data", (chunk) => (stdout += chunk));
  claude.stderr.on("data", (chunk) => (stderr += chunk));
  const timer = setTimeout(() => claude.kill(), ANSWER_MAX_MS);
  claude.on("close", (code) => {
    clearTimeout(timer);
    onDone();
    try {
      const result = JSON.parse(stdout) as { result?: string; session_id?: string; is_error?: boolean };
      if (result.is_error || !result.result) throw new Error(result.result ?? "Claude gave no answer");
      addMessage(file, { from: "claude", text: result.result }, result.session_id);
    } catch (error) {
      addMessage(file, { from: "error", text: `Claude stopped with code ${code}: ${(error as Error).message} ${stderr.slice(-500)}`.trim() });
    }
  });
  claude.stdin.end(text);
}

/** A chat whose last message waits for an answer that no Claude is working
 *  on any more, because the server stopped, gets a note that says so. */
function closeOrphanedChats() {
  for (const investigation of readdirSync(SCRIPTS_JIM)) {
    const chats = path.join(SCRIPTS_JIM, investigation, "data", "chats");
    if (!existsSync(chats)) continue;
    for (const name of readdirSync(chats)) {
      const file = path.join(chats, name);
      if (readChat(file).messages.at(-1)?.from === "jim") addMessage(file, { from: "error", text: "The development server restarted before Claude answered. Send the message again." });
    }
  }
}

export const investigationChat: Plugin = {
  name: "investigation-chat",
  apply: "serve",
  configureServer(server) {
    closeOrphanedChats();
    const settings = imageGuardSettings();
    const running = new Set<string>();
    server.middlewares.use(CHAT_ROUTE, (req, res) => {
      const [investigation, id] = decodeURIComponent(req.url?.split("?")[0] ?? "").split("/").filter(Boolean);
      const folder = path.resolve(SCRIPTS_JIM, investigation ?? "");
      const offersChat = req.method === "POST" && path.dirname(folder) === SCRIPTS_JIM && id && CHAT_ID.test(id) && existsSync(path.join(folder, PROMPT_FILE));
      if (!offersChat) {
        res.statusCode = 404;
        res.end();
        return;
      }
      const key = `${investigation}/${id}`;
      if (running.has(key)) {
        res.statusCode = 409;
        res.end("Claude is still answering the last message.");
        return;
      }
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const text = (JSON.parse(body) as { text?: string }).text?.trim();
        if (!text) {
          res.statusCode = 400;
          res.end("The message is empty.");
          return;
        }
        const file = chatFile(folder, id);
        const { sessionId } = readChat(file);
        addMessage(file, { from: "jim", text });
        running.add(key);
        answer(folder, id, text, sessionId, settings, () => running.delete(key));
        res.statusCode = 202;
        res.end();
      });
    });
  },
};
