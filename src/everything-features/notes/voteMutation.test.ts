import { expect, test } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import type { Vote } from "@cn/core/votes";
import { voteMutation } from "./voteMutation";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const user = { id: "reader-1" } as User;
const votesKey = (userId: string) => ["ownVotes", "notes", userId] as const;

/** A backend whose list of the reader's votes takes 40 ms to answer, and
 *  answers with the votes saved when the question was asked. */
function backend(saved: Map<string, Vote> = new Map()) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const queryFn = async () => {
    const answer = new Map(saved);
    await wait(40);
    return answer;
  };
  const votes = new QueryObserver<ReadonlyMap<string, Vote>>(client, { queryKey: votesKey(user.id), queryFn });
  const stop = votes.subscribe(() => {});
  const vote = (cast: () => Promise<void>, previousVote?: Vote) => {
    const options = voteMutation<{ id: string }, void>(client, { votesKey, cast, clear: async () => {}, refresh: async () => {} });
    return client.getMutationCache().build(client, options).execute({ target: { id: "note-1" }, vote: 1, previousVote, user });
  };
  return { saved, votes, stop, vote };
}

test("a vote cast while the reader's votes are still being read stays lit (CN-041)", async () => {
  const { saved, votes, stop, vote } = backend();
  await vote(async () => {
    await wait(5);
    saved.set("note-1", 1);
  });
  expect(votes.getCurrentResult().data?.get("note-1")).toBe(1);
  await wait(100);
  expect(votes.getCurrentResult().data?.get("note-1")).toBe(1);
  stop();
});

test("the reader's other votes come back once the vote is saved", async () => {
  const { saved, votes, stop, vote } = backend(new Map([["note-0", -1]]));
  await vote(async () => void saved.set("note-1", 1));
  await wait(100);
  expect([...(votes.getCurrentResult().data ?? [])]).toEqual([["note-0", -1], ["note-1", 1]]);
  stop();
});

test("a vote that fails to save goes dark again", async () => {
  const { votes, stop, vote } = backend();
  const error = console.error;
  console.error = () => {};
  await vote(() => Promise.reject(new Error("offline"))).catch(() => {});
  console.error = error;
  await wait(100);
  expect(votes.getCurrentResult().data?.has("note-1")).toBe(false);
  stop();
});
