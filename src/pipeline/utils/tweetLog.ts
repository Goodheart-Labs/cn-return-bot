/**
 * Tweet log.
 *
 * This module provides structured per-tweet logging built on AsyncLocalStorage.
 * Each tweet being processed gets its own isolated Map. Any function in the
 * call stack can write to that Map, so we never have to thread a log parameter
 * through every function in between.
 *
 * Pipeline functions call getTweetLog()?.set("key", value) to capture data.
 * generateCandidates.ts wraps each tweet in withTweetLog(). It then prints a
 * compact summary and a collapsible ::group:: JSON dump.
 */

import { AsyncLocalStorage } from "node:async_hooks";

// ---------------------------------------------------------------------------
// Core types
// ---------------------------------------------------------------------------

export type TweetLogMap = Map<string, unknown>;

const logStorage = new AsyncLocalStorage<TweetLogMap>();

export function createTweetLog(): TweetLogMap {
  return new Map();
}

/** Returns the current tweet's log. Returns undefined when there is no tweet
 *  context. */
export function getTweetLog(): TweetLogMap | undefined {
  return logStorage.getStore();
}

/** Runs a function inside a tweet log context. */
export function withTweetLog<T>(log: TweetLogMap, fn: () => T): T {
  return logStorage.run(log, fn);
}

/**
 * Returns the short bot id written to the log, for example "simple-bot".
 * Returns the fallback when the pipeline did not get far enough to set it.
 */
export function getLoggedBotId(fallback: string, log?: TweetLogMap): string {
  const source = log ?? getTweetLog();
  return (source?.get("bot.id") as string | undefined) ?? fallback;
}

/**
 * Returns the bot identity captured during the pipeline run, ready to persist
 * in pipeline_runs.
 * `name` is the short bot id, such as "simple-bot" or "agent". It is the same
 * value as ab_test_picks.bot.
 * `picks` holds this run's A/B test picks, such as bot, simple_bot_search and
 * simple_bot_writer.
 * `config` is a snapshot of the fully resolved BotConfig.
 */
export function getLoggedBotIdentity(
  fallbackName: string,
  log?: TweetLogMap,
): { name: string; picks?: Record<string, string>; config?: Record<string, unknown> } {
  const source = log ?? getTweetLog();
  const name = (source?.get("bot.id") as string | undefined) ?? fallbackName;
  const picks = source?.get("bot.picks") as Record<string, string> | undefined;
  const config = source?.get("bot.config") as Record<string, unknown> | undefined;
  return { name, picks, config };
}

// ---------------------------------------------------------------------------
// Dot-key nesting: turning a flat map into a nested object for serialization
// ---------------------------------------------------------------------------

/**
 * Converts a flat map whose keys use dot notation into a nested object.
 * For example {"search.context": "...", "search.model": "sonar"} becomes
 * {search: {context: "...", model: "sonar"}}.
 * Values that are already objects or arrays are carried across untouched. Only
 * the dots in the keys drive the nesting.
 */
export function nestDotKeys(flat: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(flat)) {
    const parts = key.split(".");
    let target = result;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i]!;
      if (!target[p] || typeof target[p] !== "object" || Array.isArray(target[p])) {
        target[p] = {};
      }
      target = target[p] as Record<string, unknown>;
    }
    target[parts[parts.length - 1]!] = value;
  }
  return result;
}
