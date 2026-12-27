import type { QueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import type { Vote } from "@cn/core/votes";
import { mutationKeys } from "../query/queryKeys";

/** Writes one vote into the cached vote map, or removes it when `vote` is
 *  undefined. */
function setCachedVote(client: QueryClient, key: readonly unknown[], id: string, vote: Vote | undefined) {
  client.setQueryData<ReadonlyMap<string, Vote>>(key, (votes) => {
    const next = new Map(votes);
    if (vote === undefined) next.delete(id);
    else next.set(id, vote);
    return next;
  });
}

/** Pressing the pill that is already lit retracts the vote. */
const isRetraction = (vote: Vote, previousVote: Vote | undefined) => vote === previousVote;

/** What one kind of vote needs: where the reader's own votes of that kind are
 *  cached, how a vote is saved and retracted, and how the target is read
 *  again once it is saved. */
export interface Voting<T, R> {
  votesKey: (userId: string) => readonly unknown[];
  cast: (target: T, vote: Vote, previousVote: Vote | undefined, user: User) => Promise<R>;
  clear: (targetId: string) => Promise<void>;
  refresh: (client: QueryClient, target: T) => Promise<void>;
  onSignedOut?: (target: T) => void;
}

interface VoteVariables<T> {
  target: T;
  vote: Vote;
  previousVote: Vote | undefined;
  user: User;
}

/** How many votes are not yet saved, per client and per list of the reader's
 *  own votes. */
const unsaved = new WeakMap<QueryClient, Map<string, number>>();

/** Counts one more (or one fewer) unsaved vote in the list under `key`, and
 *  returns how many there are now. */
function countUnsaved(client: QueryClient, key: readonly unknown[], change: 1 | -1): number {
  const counts = unsaved.get(client) ?? new Map<string, number>();
  unsaved.set(client, counts);
  const count = (counts.get(JSON.stringify(key)) ?? 0) + change;
  counts.set(JSON.stringify(key), count);
  return count;
}

/** How a vote of one kind is saved. The pill lights up at once, and it goes
 *  dark again if saving fails.
 *
 *  A read of the reader's votes that began before this vote is saved answers
 *  without it and would turn the pill dark again. That happens on a browser's
 *  first vote, because its new account starts that read (CN-041). So the read
 *  is stopped before the pill lights, and made again once the vote is saved
 *  or has failed. While another vote in the same list is still unsaved, the
 *  read waits for that one, or it would darken that vote's pill the same way. */
export function voteMutation<T extends { id: string }, R>(client: QueryClient, { votesKey, cast, clear, refresh }: Voting<T, R>) {
  return {
    mutationKey: mutationKeys.vote,
    mutationFn: async ({ target, vote, previousVote, user }: VoteVariables<T>) =>
      isRetraction(vote, previousVote) ? (await clear(target.id), null) : cast(target, vote, previousVote, user),
    onMutate: async ({ target, vote, previousVote, user }: VoteVariables<T>) => {
      countUnsaved(client, votesKey(user.id), 1);
      await client.cancelQueries({ queryKey: votesKey(user.id) });
      setCachedVote(client, votesKey(user.id), target.id, isRetraction(vote, previousVote) ? undefined : vote);
      return { counted: true };
    },
    onError: (err: Error, { target, previousVote, user }: VoteVariables<T>) => {
      console.error("[common-notes] vote failed:", err);
      setCachedVote(client, votesKey(user.id), target.id, previousVote);
    },
    // A note that cannot be read again leaves its saved vote as it is: were
    // the failure passed on, the library would treat the vote as failed and
    // turn its pill dark. The library can settle a vote twice, and the vote
    // must come off the count only once.
    onSettled: async (_result: unknown, _error: unknown, { target, user }: VoteVariables<T>, saving: { counted: boolean } | undefined) => {
      if (!saving?.counted) return;
      saving.counted = false;
      const lastUnsaved = countUnsaved(client, votesKey(user.id), -1) === 0;
      const refreshed = refresh(client, target).catch((err: unknown) => console.error("[common-notes] could not read the vote's target again:", err));
      await Promise.all([refreshed, lastUnsaved && client.invalidateQueries({ queryKey: votesKey(user.id) })]);
    },
  };
}
