/* The agent note writer (GOO-682, GOO-734): one agent per Common Notes post,
 * built with the OpenAI Agents SDK, on GPT-6.1 Terra or Sonnet 5.5 (model.ts). It gets the same task as the Claude note writer and
 * the same examples as its system prompt.
 *
 * The agent's tools are our web tools (webTools.ts: a Serper search, and
 * opening a page and finding text in it through the pipeline's fetch ladder),
 * our own tools that save its answers, and a subagent tool. A
 * subagent is the SDK's own: an agent that starts from a fresh conversation
 * with the examples and the task its parent wrote, does research with the web
 * tools, and answers in text.
 *
 * Prompt caching works at two levels. The examples end in a cache breakpoint,
 * so every post reads them from the cache (model.ts). And every turn
 * reads the turns before it: OpenAI's implicit mode, its default, puts a
 * breakpoint after the latest message or tool results, and for Sonnet the
 * harness marks the latest message itself. The tools are part of
 * the cached prefix too. The main agent and the subagents have different
 * tools, so each keeps its own cached copy of the examples.
 *
 * The harness only records what the agent produced. Its caller, the dry-run
 * command (cli.ts), writes it to a folder. Until 2026-12-10 two X bots also
 * ran it on tweets; they moved to deprecated/x-notewriter/. */

import { readFileSync } from "fs";
import * as path from "path";
import { Agent, run, tool, type AgentInputItem, type ModelSettings, type Tool } from "@openai/agents";
import type OpenAI from "openai";
import { z } from "zod";
import type { NewDraft } from "../claude-notes/store";
import { HARNESS_MODELS, openAIClient, TrackedModel, type HarnessModel, type Provider, type RunLog } from "./model";
import type { ServiceTier } from "./pricing";
import { postMessage, subagentBrief, type Job } from "./prompts";
import { webTools, type WebToolUse } from "./webTools";

const REPO = path.resolve(import.meta.dir, "../..");
const POST_EXAMPLES_PATH = path.join(REPO, "docs/note-examples.md");

/** The most model requests one agent may make. The SDK's own default is 10,
 *  far too few for a long post. */
const MAX_TURNS = 200;

export type ReasoningEffort = "low" | "medium" | "high" | "xhigh" | "max";

export interface HarnessSettings {
  model: HarnessModel;
  effort: ReasoningEffort;
  /** OpenAI's tier for GPT; Sonnet ignores it. Flex for posts.
   *  Experiments use the standard tier, which OpenAI calls "default", so they
   *  run faster and never wait for capacity. */
  tier: ServiceTier;
  provider: Provider;
  /** The examples file for the system prompt, when an experiment replaces the
   *  usual one. */
  examplesPath?: string;
}

/** Everything one run produced. */
export interface RunRecord extends RunLog {
  drafts: NewDraft[];
  /** Why the post is not worth checking, when the agent skipped it. */
  skipReason: string | null;
  web: WebToolUse;
}

/** What every agent of one run shares. The SDK hands it to every tool as the
 *  run's context. */
interface HarnessState {
  job: Job;
  settings: HarnessSettings;
  client: OpenAI;
  record: RunRecord;
  /** The examples, as the first message of every conversation. */
  examples: AgentInputItem;
  /** One set for the whole run, so every agent shares the fetched pages. */
  webTools: Tool[];
}

/** A skipped post ends the run. A checked post ends when the agent stops. */
const isSkipped = (record: RunRecord) => record.skipReason !== null;

// ---------------------------------------------------------------------------
// Tools that save the agent's answers
// ---------------------------------------------------------------------------

const draftSource = z.object({
  url: z.string(),
  quote: z.string().describe("At most 2 sentences copied exactly from the page"),
  explanation: z.string().describe("What it supports"),
});

const draftParameters = z.object({
  passage: z.string().describe("Copied verbatim from the post, the shortest span that carries the claim"),
  claim: z.string().describe("The passage's claim in neutral self-contained words"),
  kind: z.enum(["small_mistake", "missing_context", "wrong_or_misleading", "background"]),
  outcome: z.enum(["note", "no_note_needed", "too_hard"]),
  note: z.string().describe("The note text, without links, or empty"),
  reasoning: z.string().describe("2 to 4 sentences: what you found and why the note says what it says"),
  sources: z.array(draftSource),
});

/** A passage the post does not contain word for word could not be shown on
 *  the page, so the tool refuses it and the model copies it again. */
function saveDraftTool(state: HarnessState, job: Job): Tool<HarnessState> {
  const postText = postMessage(job, HARNESS_MODELS[state.settings.model].name);
  return tool({
    name: "save_draft",
    description: "Saves your finding on one passage of the post. A draft with outcome note is posted at once.",
    parameters: draftParameters,
    execute: async (draft) => {
      if (!postText.includes(draft.passage)) return "Not saved. The passage is not in the post word for word. Copy it exactly from the post.";
      state.record.drafts.push({ itemId: job.item.id, ...draft });
      return "Saved.";
    },
  });
}

function skipPostTool(state: HarnessState): Tool<HarnessState> {
  return tool({
    name: "skip_post",
    description: "Ends your work on a post that has nothing worth checking.",
    parameters: z.object({ reason: z.string() }),
    execute: async ({ reason }) => {
      state.record.skipReason = reason;
      return "Skipped.";
    },
  });
}

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

/** Every setting here is part of the cached prefix, so the main agent and the
 *  subagents send the same. */
function modelSettings(state: HarnessState): ModelSettings {
  return HARNESS_MODELS[state.settings.model].api === "responses" ? gptSettings(state) : anthropicSettings(state);
}

/** Sonnet's thinking follows the effort through Chat Completions'
 *  reasoning_effort, as the pipeline's Sonnet arms set it. */
function anthropicSettings(state: HarnessState): ModelSettings {
  return {
    reasoning: { effort: state.settings.effort },
    parallelToolCalls: true,
    providerData: { provider: { only: [HARNESS_MODELS[state.settings.model].maker] }, usage: { include: true } },
  };
}

/** GPT-6.1 finds its cache without a cache key. The key only splits OpenAI's
 *  cache accounting. */
function gptSettings(state: HarnessState): ModelSettings {
  const shared = { service_tier: state.settings.tier, prompt_cache_key: "cn-notes-post" };
  return {
    // The summary of its reasoning shows in the trajectory why the model made
    // each tool call.
    reasoning: { effort: state.settings.effort, summary: "auto" },
    parallelToolCalls: true,
    ...(state.settings.provider === "openai" ? { providerData: shared } : openRouterSettings(shared)),
  };
}

/** OpenRouter keeps no conversations, so it refuses stored responses. The
 *  model's reasoning then travels back in encrypted form with each request.
 *  Only OpenAI's own endpoints are allowed, because Azure's copy of the model
 *  costs 20% more and keeps a cache of its own. */
function openRouterSettings(shared: Record<string, string>): ModelSettings {
  return {
    store: false,
    providerData: { ...shared, include: ["reasoning.encrypted_content"], provider: { only: ["openai"] } },
  };
}

/** The SDK's subagent: an agent run as a tool. Its conversation starts with
 *  the examples and the task its parent wrote. Several subagents started in
 *  one turn run at the same time. */
function subagentTool(state: HarnessState): Tool<HarnessState> {
  const subagent = new Agent<HarnessState>({
    name: "subagent",
    model: new TrackedModel(state.client, state.settings.model, state.settings.provider, "subagent", state.record),
    modelSettings: modelSettings(state),
    tools: state.webTools,
  });
  return subagent.asTool({
    toolName: "subagent",
    toolDescription: "Starts a subagent that does one research task with search, open_page and find_in_page, and answers with what it found. It sees only the examples and the task you give it.",
    parameters: z.object({ task: z.string().describe("What to check, and everything you found that might help, with the facts, quotes and links") }),
    inputBuilder: ({ params }) => [state.examples, { role: "user", content: subagentBrief(params.task) }],
    runOptions: { maxTurns: MAX_TURNS },
  });
}

/** The main agent stops as soon as the post is skipped. */
function mainAgent(state: HarnessState): Agent<HarnessState> {
  const tools = [...state.webTools, saveDraftTool(state, state.job), skipPostTool(state), subagentTool(state)];
  return new Agent<HarnessState>({
    name: "main",
    model: new TrackedModel(state.client, state.settings.model, state.settings.provider, "main", state.record),
    modelSettings: modelSettings(state),
    tools,
    toolUseBehavior: () =>
      isSkipped(state.record) ? { isFinalOutput: true, isInterrupted: undefined, finalOutput: "Answered" } : { isFinalOutput: false, isInterrupted: undefined },
  });
}

/** The model works from text only, like the Claude note writer since
 *  2026-11-09: it is never sent an image. */
function taskMessage(job: Job, model: HarnessModel): AgentInputItem {
  const modelName = HARNESS_MODELS[model].name;
  return { role: "user", content: postMessage(job, modelName) };
}

export const emptyRunRecord = (): RunRecord => ({ drafts: [], skipReason: null, web: { searches: 0, pagesFetched: 0, calls: [] }, requests: [], trajectory: [], failedRequests: [] });

/** The run writes into `record` as it goes, so a caller still has the costs of
 *  a run that failed halfway. */
export async function runJob(job: Job, settings: HarnessSettings, record: RunRecord = emptyRunRecord()): Promise<RunRecord> {
  const examples: AgentInputItem = { role: "system", content: readFileSync(settings.examplesPath ?? POST_EXAMPLES_PATH, "utf8") };
  const state = { job, settings, client: openAIClient(settings.provider), record, examples, webTools: webTools(record.web) };
  await run(mainAgent(state), [examples, taskMessage(job, settings.model)], { context: state, maxTurns: MAX_TURNS });
  return record;
}
