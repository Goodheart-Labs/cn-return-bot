// Browser-safe A/B definitions; runtime helpers live in abTests.ts.
// Weights are relative. Zero-weight variants are force-only, not live traffic.
// Historical labels remain readable even after a definition is removed.
// Test and variant names are persisted keys; renaming them splits the history.
// Per-arm numbers: uv run src/scripts_jim/2026_09_01_ab_test_review/ab_readout.py [test ...]
// The commit that changes a weight carries the decision and the numbers it rested on.

import type { BotConfig } from "./botConfig";
import { MISINFO_TOPIC_IDS, CONCEDE_SHAPE_TOPIC_IDS } from "../misinfo-monitoring/topicIds";

export type Prerequisites = {
  [K in keyof BotConfig]?: BotConfig[K] | BotConfig[K][];
};

export interface ABVariant {
  name: string;
  overrides: Partial<BotConfig>;
}

export interface ABTest {
  name: string;
  prerequisites?: Prerequisites;
  variants: { variant: ABVariant; weight: number }[];
  /** Fallback for missing historical picks, not runtime config. Omit on prerequisite-gated tests. */
  defaultVariant?: string;
}

// 2026-10-27 (GOO-527): a third of the tweets go to a Claude Code note writer, then
// on Nathan's ai-box. The X run draws this test itself. While the X share of
// its Claude plan is used up, those tweets fail (deprecated/x-notewriter/src/claude-notes/xShare.ts).
// On 2026-11-10 Jim stopped the Claude tweets, to save the plan's week for his own work,
// and on 2026-11-14 he turned them back on at their old weight. On 2026-11-19 (GOO-787)
// the note writer got a Claude account of its own, and Jim doubled the weight to 100, so
// Claude gets two fifths of the tweets and X 30% of that account's week. On 2026-11-20
// (GOO-829) the tweet Claudes became about half as expensive, and Jim doubled the weight
// again, to 200, so Claude gets 4 of every 7 tweets.
// 2026-11-12 (GOO-734): the agent note writer of src/agent-notes/ on GPT-6.1 Terra and on
// Sonnet 5.5, with our Serper search and page fetch (src/bots/agentBots.ts). Each gets a
// sixth of the tweets, the weight of 25 Jim chose for GPT on 2026-11-09.
export const BOT_TEST: ABTest = {
  name: "bot",
  variants: [
    { variant: { name: "simple-bot",       overrides: { botId: "simple-bot" }},       weight: 100 },
    { variant: { name: "claude-code",      overrides: { botId: "claude-code" }},      weight: 200 },
    { variant: { name: "gpt61terra-agent", overrides: { botId: "gpt61terra-agent" }}, weight: 25 },
    { variant: { name: "sonnet55-agent",   overrides: { botId: "sonnet55-agent" }},   weight: 25 },
  ],
};

// 2026-11-04 (GOO-698): the research step costs twice what it did in summer, so Jim moved it
// to Sonnet 5.5 (35), GPT 6.1 Terra (35), GLM 5.3 Flash (20) and Haiku 5.5 (10), each new one at
// medium reasoning. Every other arm goes to 0.
// 2026-11-12 (GOO-762): Jim set Haiku 5.5 to 0. The other three keep their relative sizes,
// so Sonnet 5.5 and GPT 6.1 Terra each get about 39% of the posts and GLM 5.3 Flash about 22%.
const SIMPLE_BOT_SEARCH_TEST: ABTest = {
  name: "simple_bot_search",
  prerequisites: { botId: "simple-bot" },
  variants: [
    { variant: { name: "sonnet46-native",         overrides: { search_model: "anthropic/claude-sonnet-4.6",       web_search: "native" }},        weight: 0 },
    { variant: { name: "sonnet5-native",          overrides: { search_model: "anthropic/claude-sonnet-5",         web_search: "native" }},        weight: 0 },
    { variant: { name: "sonnet5-native-medium",   overrides: { search_model: "anthropic/claude-sonnet-5",         web_search: "native", search_reasoning_effort: "medium" }}, weight: 0 },
    { variant: { name: "opus48-native",           overrides: { search_model: "anthropic/claude-opus-4.8",         web_search: "native" }},        weight: 0 },
    { variant: { name: "opus5-native",            overrides: { search_model: "anthropic/claude-opus-5",           web_search: "native" }},        weight: 0 },
    { variant: { name: "opus5-native-medium",     overrides: { search_model: "anthropic/claude-opus-5",           web_search: "native", search_reasoning_effort: "medium" }}, weight: 0 },
    { variant: { name: "haiku45-native",          overrides: { search_model: "anthropic/claude-haiku-4.5",        web_search: "native" }},        weight: 0 },
    { variant: { name: "grok43-native",           overrides: { search_model: "x-ai/grok-4.3",                     web_search: "native_grok" }},   weight: 0 },
    { variant: { name: "grok45-native",           overrides: { search_model: "x-ai/grok-4.5",                     web_search: "native_grok" }},   weight: 0 },
    { variant: { name: "grok46-native",           overrides: { search_model: "x-ai/grok-4.6",                     web_search: "native_grok" }},   weight: 0 },
    { variant: { name: "gemini3flash-native",     overrides: { search_model: "google/gemini-3-flash-preview",     web_search: "native_gemini" }}, weight: 0 },
    { variant: { name: "gemini35flash-native",    overrides: { search_model: "google/gemini-3.5-flash",           web_search: "native_gemini" }}, weight: 0 },
    { variant: { name: "gemini36flash-native",    overrides: { search_model: "google/gemini-3.6-flash",           web_search: "native_gemini" }}, weight: 0 },
    { variant: { name: "gemini38flash-native",    overrides: { search_model: "google/gemini-3.8-flash",           web_search: "native_gemini" }}, weight: 0 },
    { variant: { name: "gemini31pro-native",      overrides: { search_model: "google/gemini-3.1-pro-preview",      web_search: "native_gemini" }}, weight: 0 },
    { variant: { name: "sonar-reasoning-pro",     overrides: { search_model: "perplexity/sonar-reasoning-pro",    web_search: "bundled" }},       weight: 0 },
    { variant: { name: "sonar-pro",               overrides: { search_model: "perplexity/sonar-pro",              web_search: "bundled" }},       weight: 0 },
    { variant: { name: "kimi-k26-searxng",        overrides: { search_model: "moonshotai/kimi-k2.6",              web_search: "serper" }},       weight: 0 },
    { variant: { name: "kimi-k3-searxng",         overrides: { search_model: "moonshotai/kimi-k3",                web_search: "serper" }},       weight: 0 },
    { variant: { name: "kimi-k3-serper",          overrides: { search_model: "moonshotai/kimi-k3",                web_search: "serper" }},       weight: 0 },
    { variant: { name: "deepseek-v4pro-searxng",  overrides: { search_model: "deepseek/deepseek-v4-pro",          web_search: "serper" }},       weight: 0 },
    { variant: { name: "deepseek-v4flash-searxng",overrides: { search_model: "deepseek/deepseek-v4-flash",        web_search: "serper" }},       weight: 0 },
    { variant: { name: "glm5-searxng",            overrides: { search_model: "z-ai/glm-5",                        web_search: "serper" }},       weight: 0 },
    { variant: { name: "glm52-searxng",           overrides: { search_model: "z-ai/glm-5.2",                      web_search: "serper" }},       weight: 0 },
    { variant: { name: "glm52-serper",            overrides: { search_model: "z-ai/glm-5.2",                      web_search: "serper" }},       weight: 0 },
    { variant: { name: "glm53-serper",            overrides: { search_model: "z-ai/glm-5.3",                      web_search: "serper" }},       weight: 0 },
    { variant: { name: "glm53flash-serper",       overrides: { search_model: "z-ai/glm-5.3-flash",                web_search: "serper" }},       weight: 20 },
    { variant: { name: "musespark13c-serper",     overrides: { search_model: "meta/muse-spark-1.3-contributor",   web_search: "serper" }},       weight: 0 },
    { variant: { name: "musespark13c-native",     overrides: { search_model: "meta/muse-spark-1.3-contributor",   web_search: "openrouter_native" }}, weight: 0 },
    { variant: { name: "gpt6luna-native",         overrides: { search_model: "openai/gpt-6-luna",                 web_search: "openrouter_native" }}, weight: 0 },
    { variant: { name: "deepseek-v32exp-searxng", overrides: { search_model: "deepseek/deepseek-v3.2-exp",        web_search: "serper" }},       weight: 0 },
    { variant: { name: "qwen3max-searxng",        overrides: { search_model: "qwen/qwen3-max",                    web_search: "serper" }},       weight: 0 },
    { variant: { name: "gpt5_4mini-native",       overrides: { search_model: "openai/gpt-5.4-mini",               web_search: "native_openai" }}, weight: 0 },
    { variant: { name: "gpt5-native",             overrides: { search_model: "openai/gpt-5",                      web_search: "native_openai" }}, weight: 0 },
    { variant: { name: "gpt5_6luna-native",       overrides: { search_model: "openai/gpt-5.6-luna",               web_search: "native_openai" }}, weight: 0 },
    { variant: { name: "gpt5_6terra-native",      overrides: { search_model: "openai/gpt-5.6-terra",              web_search: "native_openai" }}, weight: 0 },
    { variant: { name: "gpt5_6sol-native",        overrides: { search_model: "openai/gpt-5.6-sol",                web_search: "native_openai" }}, weight: 0 },
    { variant: { name: "mistral-large-3-searxng", overrides: { search_model: "mistralai/mistral-large-2512",      web_search: "serper" }},       weight: 0 },
    { variant: { name: "haiku55-native-medium",   overrides: { search_model: "anthropic/claude-haiku-5.5",        web_search: "native", search_reasoning_effort: "medium" }}, weight: 0 },
    { variant: { name: "sonnet55-native-medium",  overrides: { search_model: "anthropic/claude-sonnet-5.5",       web_search: "native", search_reasoning_effort: "medium" }}, weight: 35 },
    { variant: { name: "gpt6_1terra-native-medium", overrides: { search_model: "openai/gpt-6.1-terra",            web_search: "native_openai", search_reasoning_effort: "medium" }}, weight: 35 },
  ],
};

// 2026-09-17: Sonnet 5 carries the writer, three newcomers at 13 each (numbers in the PR).
// 2026-09-18: GPT-5.6 Sol takes Gemini 3.8 Flash's share. The arm exists to keep a
// non-Anthropic writer qualified, and Sol is priced the same as Sonnet 5.
// 2026-10-13: the ex-Muse share goes to Sonnet 5. Muse's notes netted 2.5% against Sonnet 5's 9.3%,
// and Luna is untested as a writer here (numbers in the PR).
const SIMPLE_BOT_WRITER_TEST: ABTest = {
  name: "simple_bot_writer",
  prerequisites: { botId: "simple-bot" },
  variants: [
    { variant: { name: "sonnet5",          overrides: { writer_model: "anthropic/claude-sonnet-5"      }}, weight: 73 },
    { variant: { name: "gemini38flash",    overrides: { writer_model: "google/gemini-3.8-flash"       }}, weight: 0 },
    { variant: { name: "gpt5_6sol",        overrides: { writer_model: "openai/gpt-5.6-sol"            }}, weight: 13 },
    { variant: { name: "gemini-flash",     overrides: { writer_model: "google/gemini-3-flash-preview" }}, weight: 0 },
    { variant: { name: "fable51",          overrides: { writer_model: "anthropic/claude-fable-5.1"    }}, weight: 13 },
    { variant: { name: "opus5",            overrides: { writer_model: "anthropic/claude-opus-5"       }}, weight: 0 },
    { variant: { name: "sonnet",           overrides: { writer_model: "anthropic/claude-sonnet-4.6"   }}, weight: 0 },
    { variant: { name: "fable5",           overrides: { writer_model: "anthropic/claude-fable-5"      }}, weight: 0 },
    // Common Notes pins its writer arm by name, so both stay defined at weight 0 (GOO-303, GOO-322).
    { variant: { name: "musespark13c",     overrides: { writer_model: "meta/muse-spark-1.3-contributor" }}, weight: 0 },
    { variant: { name: "gpt6luna",         overrides: { writer_model: "openai/gpt-6-luna"             }}, weight: 0 },
    { variant: { name: "deepseek-v4flash", overrides: { writer_model: "deepseek/deepseek-v4-flash"    }}, weight: 0 },
  ],
};

// Text verifier model only. Cited media is described by the media_description arm.
// 2026-09-25: Gemini Flash alone again, as before 14 Sep. Muse killed more notes that should
// have posted (numbers in the PR).
const SIMPLE_BOT_VERIFIER_TEST: ABTest = {
  name: "simple_bot_verifier",
  prerequisites: { botId: "simple-bot" },
  variants: [
    { variant: { name: "gemini-flash",     overrides: { verifier_model: "google/gemini-3-flash-preview"   }}, weight: 100 },
    { variant: { name: "musespark13c",     overrides: { verifier_model: "meta/muse-spark-1.3-contributor" }}, weight: 0 },
    { variant: { name: "gpt6luna",         overrides: { verifier_model: "openai/gpt-6-luna"               }}, weight: 0 },
    { variant: { name: "deepseek-v4flash", overrides: { verifier_model: "deepseek/deepseek-v4-flash"      }}, weight: 0  },
  ],
};

// The model that describes images and video frames, both on the post and on
// cited media sources. Gemini runs on Google's own API; every other arm runs
// through OpenRouter. Common Notes forces gemini3flash.
const MEDIA_DESCRIPTION_TEST: ABTest = {
  name: "media_description",
  prerequisites: { botId: "simple-bot" },
  variants: [
    { variant: { name: "gemini3flash", overrides: { media_model: "google/gemini-3-flash-preview"   }}, weight: 50 },
    { variant: { name: "musespark13c", overrides: { media_model: "meta/muse-spark-1.3-contributor" }}, weight: 0 },
    { variant: { name: "gpt6luna",     overrides: { media_model: "openai/gpt-6-luna"               }}, weight: 50 },
  ],
};

// Retained for historical picks; central-claim wording is the live experiment.
const WRITER_LAST_CHECK_TEST: ABTest = {
  name: "writer_last_check",
  prerequisites: { botId: "simple-bot" },
  variants: [
    { variant: { name: "off", overrides: { writer_last_check: false } }, weight: 0 },
    { variant: { name: "on",  overrides: { writer_last_check: true  } }, weight: 0 },
  ],
};

// Two fixes for side-detail notes, never on the same run: gate on the
// materiality judge, or aim the writer at the post's central argument.
const MATERIALITY_TREATMENT_TEST: ABTest = {
  name: "materiality_treatment",
  prerequisites: { botId: "simple-bot" },
  variants: [
    { variant: { name: "judge_gate",     overrides: { materiality_gate_threshold: 0.5, writer_central_claim: false } }, weight: 50 },
    { variant: { name: "writer_central", overrides: { materiality_gate_threshold: undefined, writer_central_claim: true } }, weight: 50 },
  ],
};

// Common Notes forces on for extracted claims; ordinary X runs use off.
const COMMONNOTES_PIPELINE_TEST: ABTest = {
  name: "commonnotes_pipeline",
  prerequisites: { botId: "simple-bot" },
  variants: [
    { variant: { name: "off", overrides: { commonnotes_pipeline: false } }, weight: 100 },
    { variant: { name: "on",  overrides: { commonnotes_pipeline: true  } }, weight: 0   },
  ],
};

// Concede-then-correct wording, only for enrolled curated topics.
// Must run after MISINFO_TOPIC_TEST, whose config field supplies the prerequisite.
const MISINFO_CONCEDE_SHAPE_TEST: ABTest = {
  name: "misinfo_concede_shape",
  prerequisites: { botId: "simple-bot", misinfo_topic: CONCEDE_SHAPE_TOPIC_IDS },
  variants: [
    { variant: { name: "off", overrides: { concede_shape: false } }, weight: 50 },
    { variant: { name: "on",  overrides: { concede_shape: true  } }, weight: 50 },
  ],
};

// Blocked-topic gate before the prefilter; off is the holdout.
const TOPIC_FILTER_TEST: ABTest = {
  name: "topic_filter",
  defaultVariant: "off",
  variants: [
    { variant: { name: "off", overrides: { topic_filter: false } }, weight: 0 },
    { variant: { name: "on",  overrides: { topic_filter: true  } }, weight: 100 },
  ],
};

// The cascade replaces the note-needed prefilter, so it has to run before it.
// The "precheck" arm is the search step as it was before the cascade existed,
// with the prefilter where one is configured.
// 2026-11-04 (GOO-698): every X post takes the cascading path, so the strong
// research model runs only when the cheap step is unsure.
const SEARCH_CASCADE_TEST: ABTest = {
  name: "search_cascade",
  prerequisites: { botId: "simple-bot" },
  variants: [
    { variant: { name: "cascading", overrides: { search_cascade: true,  note_prefilter: false } }, weight: 100 },
    { variant: { name: "precheck",  overrides: { search_cascade: false } }, weight: 0 },
  ],
};

// How sure the cheap step must be to send its findings straight to the writer, for X posts. Common Notes keeps 0.9.
const CASCADE_THRESHOLD_TEST: ABTest = {
  name: "cascade_threshold",
  prerequisites: { search_cascade: true, commonnotes_pipeline: false },
  variants: [
    { variant: { name: "0.8", overrides: { cascade_note_at_or_above: 0.8 } }, weight: 50 },
    { variant: { name: "0.9", overrides: { cascade_note_at_or_above: 0.9 } }, weight: 50 },
  ],
};

// One more research turn after the source verifier rejected a note. It is live on 20% of X posts. Common Notes
// does not check sources, so it has no rejection to answer. A post whose search model cannot take a follow-up turn
// keeps the rejection.
const SECOND_ROUND_TEST: ABTest = {
  name: "second_round",
  prerequisites: { commonnotes_pipeline: false },
  variants: [
    { variant: { name: "off", overrides: { second_round: false } }, weight: 80 },
    { variant: { name: "on",  overrides: { second_round: true  } }, weight: 20 },
  ],
};

// Closed on deepseek (2026-08-06). Common Notes and discard audits still need off.
const NOTE_PREFILTER_TEST: ABTest = {
  name: "note_prefilter",
  prerequisites: { search_cascade: false },
  defaultVariant: "off",
  variants: [
    { variant: { name: "off",      overrides: { note_prefilter: false } }, weight: 0 },
    { variant: { name: "deepseek", overrides: { note_prefilter: true  } }, weight: 100 },
  ],
};

// Allow media URLs to be verified using automated media analysis.
const VERIFIER_MEDIA_SOURCES_TEST: ABTest = {
  name: "verifier_media_sources",
  variants: [
    { variant: { name: "reject", overrides: { verifier_accepts_media_sources: false } }, weight: 0 },
    { variant: { name: "accept", overrides: { verifier_accepts_media_sources: true  } }, weight: 100 },
  ],
};

// Closed on claim-based (2026-09-02). Common Notes still forces classic.
const VERIFIER_CLAIM_BASED_TEST: ABTest = {
  name: "verifier_claim_based",
  defaultVariant: "classic",
  variants: [
    { variant: { name: "classic",     overrides: { verifier_claim_based: false } }, weight: 0 },
    { variant: { name: "claim-based", overrides: { verifier_claim_based: true  } }, weight: 100 },
  ],
};

// Closed on off for X (2026-09-02). Common Notes forces on for public source quotes.
const VERIFIER_CITATIONS_TEST: ABTest = {
  name: "verifier_citations",
  defaultVariant: "off",
  variants: [
    { variant: { name: "off", overrides: { verifier_citations: false } }, weight: 100 },
    { variant: { name: "on",  overrides: { verifier_citations: true  } }, weight: 0 },
  ],
};

// Provenance, not an experiment: processPosts forces the fetched feed tier.
// Missing historical picks mean small, the original feed.
const FEED_SIZE_TEST: ABTest = {
  name: "feed_size",
  defaultVariant: "small",
  variants: [
    { variant: { name: "small", overrides: {} }, weight: 100 },
    { variant: { name: "large", overrides: {} }, weight: 0 },
    { variant: { name: "xl",    overrides: {} }, weight: 0 },
    { variant: { name: "xxl",   overrides: {} }, weight: 0 },
  ],
};

// Provenance: processPosts forces yes and misinfo_topic for curated-topic posts.
const MISINFO_MONITORING_TEST: ABTest = {
  name: "misinfo_monitoring",
  defaultVariant: "no",
  variants: [
    { variant: { name: "no",  overrides: {} }, weight: 100 },
    { variant: { name: "yes", overrides: {} }, weight: 0 },
  ],
};

// Mirror the forced topic into config so concede-shape can gate on the topic roster.
const MISINFO_TOPIC_TEST: ABTest = {
  name: "misinfo_topic",
  defaultVariant: "none",
  variants: [
    { variant: { name: "none", overrides: {} }, weight: 100 },
    ...MISINFO_TOPIC_IDS.map((id) => ({ variant: { name: id, overrides: { misinfo_topic: id } }, weight: 0 })),
  ],
};

// Provenance: Pangram candidates record yes; ordinary runs record no.
const PANGRAM_MONITORING_TEST: ABTest = {
  name: "pangram_monitoring",
  defaultVariant: "no",
  variants: [
    { variant: { name: "no",  overrides: {} }, weight: 100 },
    { variant: { name: "yes", overrides: {} }, weight: 0 },
  ],
};

// 2026-10-29 (GOO-612): two halves of the Claude Code note writer's prompt on X
// tweets. with_thoughts adds Jim's sentences on what makes a good note to the
// examples in the system prompt; on adds his nudge to research more. The X run
// draws both for a tweet that drew claude-code (handTweetToClaude), and the
// runner builds the prompt from the picks. Since 2026-11-12 (GOO-734)
// the agent bots, which share Claude's tweet prompt, draw them too.
const CLAUDE_PROMPT_BOTS = ["claude-code", "gpt61terra-agent", "sonnet55-agent"];

const CLAUDE_X_TASTE_TEST: ABTest = {
  name: "claude_x_taste",
  prerequisites: { botId: CLAUDE_PROMPT_BOTS },
  variants: [
    { variant: { name: "examples_only", overrides: {} }, weight: 50 },
    { variant: { name: "with_thoughts", overrides: {} }, weight: 50 },
  ],
};

const CLAUDE_X_RESEARCH_NUDGE_TEST: ABTest = {
  name: "claude_x_research_nudge",
  prerequisites: { botId: CLAUDE_PROMPT_BOTS },
  variants: [
    { variant: { name: "off", overrides: {} }, weight: 0 },
    { variant: { name: "on",  overrides: {} }, weight: 100 },
  ],
};

// 2026-11-20 (GOO-838): which Claude writes the claude-code bot's tweets, and
// whether its system prompt has the 100 example notes. Jim asked for Sonnet
// and medium effort next to Opus at high effort, the only setup until then.
// The runner turns the picks into its command (deprecated/x-notewriter/src/claude-notes/tweetArms.ts).
const CLAUDE_X_MODEL_TEST: ABTest = {
  name: "claude_x_model",
  prerequisites: { botId: ["claude-code"] },
  variants: [
    { variant: { name: "opus_high",     overrides: {} }, weight: 25 },
    { variant: { name: "opus_medium",   overrides: {} }, weight: 25 },
    { variant: { name: "sonnet_high",   overrides: {} }, weight: 25 },
    { variant: { name: "sonnet_medium", overrides: {} }, weight: 25 },
  ],
};

const CLAUDE_X_EXAMPLES_TEST: ABTest = {
  name: "claude_x_examples",
  prerequisites: { botId: ["claude-code"] },
  variants: [
    { variant: { name: "with",    overrides: {} }, weight: 50 },
    { variant: { name: "without", overrides: {} }, weight: 50 },
  ],
};

// 2026-12-05: whether the Claude sees each image of the post described in words.
// It may never open an image, so until now a post whose claim sits in a picture
// ended as "the image could not be checked": 168 of the WSDM Cup account's 827
// declined posts read before 2026-12-01 said so, and other writers' notes were
// rated Helpful on 14 of those. `described` adds Gemini's description and the
// text it reads in each image to the input, as the agent bots get it. The image
// links stay in the input either way, so the image screen checks the same files.
export const CLAUDE_X_IMAGES_DESCRIBED = "described";
const CLAUDE_X_IMAGES_TEST: ABTest = {
  name: "claude_x_images",
  prerequisites: { botId: ["claude-code"] },
  variants: [
    { variant: { name: "links",                   overrides: {} }, weight: 50 },
    { variant: { name: CLAUDE_X_IMAGES_DESCRIBED, overrides: {} }, weight: 50 },
  ],
};

// 2026-12-06: whether the Claude's system prompt also has the posts of this
// feed it declined where another writer's note was rated Helpful
// (deprecated/x-notewriter/docs/x-missed-examples.md, deprecated/x-notewriter/src/claude-notes/missedExamples.ts). Those posts
// pay as well as the ones it noted, and there are ten times as many.
export const CLAUDE_X_MISSED_ON = "on";
const CLAUDE_X_MISSED_TEST: ABTest = {
  name: "claude_x_missed",
  prerequisites: { botId: ["claude-code"] },
  variants: [
    { variant: { name: "off",              overrides: {} }, weight: 50 },
    { variant: { name: CLAUDE_X_MISSED_ON, overrides: {} }, weight: 50 },
  ],
};

export const CLAUDE_X_TESTS = [CLAUDE_X_TASTE_TEST, CLAUDE_X_RESEARCH_NUDGE_TEST, CLAUDE_X_MODEL_TEST, CLAUDE_X_EXAMPLES_TEST, CLAUDE_X_IMAGES_TEST, CLAUDE_X_MISSED_TEST];

// The taste test for the Claude note writer's Common Notes posts, closed on
// examples_only (2026-11-25): over 45 days it gave 0.127 publicly Helpful
// notes a post against 0.088 for with_thoughts. The runner still draws it when
// it takes a post and records the pick on the post's everything_pipeline_runs
// row. Not in AB_TESTS, because no pipeline run reads it.
export const CLAUDE_CN_TASTE_TEST: ABTest = {
  name: "claude_cn_taste",
  variants: [
    { variant: { name: "examples_only", overrides: {} }, weight: 100 },
    { variant: { name: "with_thoughts", overrides: {} }, weight: 0 },
  ],
};

// 2026-12-01: background notes on Common Notes posts, on Nathan's word ("let's try and see
// how much helpful it gets? But be sensitive if people hate it"). Until now the writer left a
// note only where it found something wrong or misleading, so half of reader visits landed on
// a post with no note. The arm on lets it also leave up to two sourced notes of the new kind
// "background" on a post (src/claude-notes/prompts.ts). The arm is drawn from the post's id
// (cnPostPicks), so a post that is checked again stays in its arm. Read it per post after
// two weeks, about 2026-12-15: publicly Helpful notes a post in each arm, and the Not
// helpful votes on the background notes. Not in AB_TESTS, like the taste test.
// 2026-12-09: on for every post, on Nathan's word ("if they liked the notes written by desk
// write more"). By then 12 of the 15 background notes with a public vote were publicly
// Helpful, against 83 of 99 ordinary notes.
export const CLAUDE_CN_BACKGROUND_TEST: ABTest = {
  name: "claude_cn_background",
  variants: [
    { variant: { name: "off", overrides: {} }, weight: 0 },
    { variant: { name: "on",  overrides: {} }, weight: 100 },
  ],
};

// Standalone Pangram wording experiment; sampled in generatePangramCandidates only.
// Do not add to AB_TESTS: ordinary notes receive neither treatment.
export const PANGRAM_NOTE_TEST: ABTest = {
  name: "pangram_note",
  variants: [
    { variant: { name: "plain",      overrides: {} }, weight: 50 },
    { variant: { name: "fp_context", overrides: {} }, weight: 50 },
  ],
};

// Fixed submission cutoff -3. Missing historical picks used the original cutoff 0.
const EVAL_SUBMIT_THRESHOLD_TEST: ABTest = {
  name: "eval_submit_threshold",
  defaultVariant: "0",
  variants: [
    { variant: { name: "-3", overrides: { eval_submit_threshold: -3 } }, weight: 100 },
    { variant: { name: "0",  overrides: { eval_submit_threshold: 0  } }, weight: 0   },
    { variant: { name: "-6", overrides: { eval_submit_threshold: -6 } }, weight: 0   },
  ],
};

// Closed on on_with_unhelpful (2026-09-02). Missing historical picks had no author context.
const AUTHOR_HISTORY_TEST: ABTest = {
  name: "author_history",
  defaultVariant: "off",
  variants: [
    { variant: { name: "off", overrides: { author_history: false } }, weight: 0 },
    { variant: { name: "on",  overrides: { author_history: true  } }, weight: 0 },
    {
      variant: {
        name: "on_with_unhelpful",
        overrides: { author_history: true, author_history_unhelpful: true },
      },
      weight: 100,
    },
  ],
};

// Chosen once per batch in runPipeline and forced onto each post; names identify scorers.
export const RANKING_POLICY_TEST: ABTest = {
  name: "ranking_policy",
  defaultVariant: "velocity_only",
  variants: [
    { variant: { name: "velocity_only",   overrides: { ranking_policy: "velocity_only"   } }, weight: 50 },
    { variant: { name: "flags_then_eval", overrides: { ranking_policy: "flags_then_eval" } }, weight: 50 },
  ],
};

export const AB_TESTS: ABTest[] = [
  BOT_TEST,
  SIMPLE_BOT_SEARCH_TEST,
  SIMPLE_BOT_WRITER_TEST,
  SIMPLE_BOT_VERIFIER_TEST,
  MEDIA_DESCRIPTION_TEST,
  WRITER_LAST_CHECK_TEST,
  MATERIALITY_TREATMENT_TEST,
  COMMONNOTES_PIPELINE_TEST,
  TOPIC_FILTER_TEST,
  SEARCH_CASCADE_TEST,
  CASCADE_THRESHOLD_TEST,
  NOTE_PREFILTER_TEST,
  VERIFIER_MEDIA_SOURCES_TEST,
  VERIFIER_CLAIM_BASED_TEST,
  VERIFIER_CITATIONS_TEST,
  SECOND_ROUND_TEST,
  EVAL_SUBMIT_THRESHOLD_TEST,
  FEED_SIZE_TEST,
  MISINFO_MONITORING_TEST,
  MISINFO_TOPIC_TEST,
  MISINFO_CONCEDE_SHAPE_TEST,
  PANGRAM_MONITORING_TEST,
  AUTHOR_HISTORY_TEST,
  RANKING_POLICY_TEST,
  ...CLAUDE_X_TESTS,
];
