import { expect, test } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import type { Vote } from "@cn/core/votes";
import { voteMutation } from "./voteMutation";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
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
  const vote = (cast: () => Promise<void>, noteId = "note-1", refresh: number | Error = 0) => {
    const options = voteMutation<{ id: string }, void>(client, { votesKey, cast, clear: async () => {}, refresh: () => (typeof refresh === "number" ? wait(refresh) : Promise.reject(refresh)) });
    return client.getMutationCache().build(client, options).execute({ target: { id: noteId }, vote: 1, previousVote: undefined, user });
  };
  const lit = (noteId: string) => votes.getCurrentResult().data?.get(noteId) === 1;
  return { saved, votes, stop, vote, lit };
}

test("a vote cast while the reader's votes are still being read stays lit, also while it is being saved (CN-041)", async () => {
  const { saved, stop, vote, lit } = backend();
  const voting = vote(async () => {
    await wait(80);
    saved.set("note-1", 1);
  });
  await wait(60);
  expect(lit("note-1")).toBe(true);
  await voting;
  await wait(100);
  expect(lit("note-1")).toBe(true);
  stop();
});

test("a second vote stays lit while the first one settles", async () => {
  const { saved, stop, vote, lit } = backend();
  await wait(60);
  const first = vote(async () => {
    await wait(5);
    saved.set("note-1", 1);
  });
  const second = vote(async () => {
    await wait(120);
    saved.set("note-2", 1);
  }, "note-2");
  await wait(80);
  expect(lit("note-2")).toBe(true);
  await Promise.all([first, second]);
  await wait(100);
  expect([lit("note-1"), lit("note-2")]).toEqual([true, true]);
  stop();
});

test("the reader's other votes come back when one vote is saved while another's note is still being read again", async () => {
  const { saved, votes, stop, vote } = backend(new Map([["note-0", -1]]));
  const first = vote(async () => void saved.set("note-1", 1), "note-1", 150);
  await wait(20);
  const second = vote(async () => void saved.set("note-2", 1), "note-2");
  await Promise.all([first, second]);
  await wait(100);
  expect([...(votes.getCurrentResult().data ?? [])].sort()).toEqual([["note-0", -1], ["note-1", 1], ["note-2", 1]]);
  stop();
});

test("the reader's other votes come back once the vote is saved", async () => {
  const { saved, votes, stop, vote } = backend(new Map([["note-0", -1]]));
  await vote(async () => void saved.set("note-1", 1));
  await wait(100);
  expect([...(votes.getCurrentResult().data ?? [])]).toEqual([["note-0", -1], ["note-1", 1]]);
  stop();
});

test("a saved vote stays lit when its note cannot be read again, and later votes still read the votes again", async () => {
  const { saved, votes, stop, vote, lit } = backend();
  const error = console.error;
  console.error = () => {};
  await vote(async () => void saved.set("note-1", 1), "note-1", new Error("offline"));
  console.error = error;
  expect(lit("note-1")).toBe(true);
  saved.set("note-0", -1);
  await vote(async () => void saved.set("note-2", 1), "note-2");
  await wait(100);
  expect(votes.getCurrentResult().data?.get("note-0")).toBe(-1);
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
