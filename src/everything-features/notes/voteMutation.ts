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

/** How a vote of one kind is saved. The pill lights up at once, and it goes
 *  dark again if saving fails.
 *
 *  A read of the reader's votes that began before this vote is saved answers
 *  without it and would turn the pill dark again. That happens on a browser's
 *  first vote, because its new account starts that read (CN-041). So the read
 *  is stopped before the pill lights, and made again once the vote settled.
 *  While another vote is still being saved the read waits for that one, or
 *  it would darken that vote's pill the same way. */
export function voteMutation<T extends { id: string }, R>(client: QueryClient, { votesKey, cast, clear, refresh }: Voting<T, R>) {
  return {
    mutationKey: mutationKeys.vote,
    mutationFn: async ({ target, vote, previousVote, user }: VoteVariables<T>) =>
      isRetraction(vote, previousVote) ? (await clear(target.id), null) : cast(target, vote, previousVote, user),
    onMutate: async ({ target, vote, previousVote, user }: VoteVariables<T>) => {
      await client.cancelQueries({ queryKey: votesKey(user.id) });
      setCachedVote(client, votesKey(user.id), target.id, isRetraction(vote, previousVote) ? undefined : vote);
    },
    onError: (err: Error, { target, previousVote, user }: VoteVariables<T>) => {
      console.error("[common-notes] vote failed:", err);
      setCachedVote(client, votesKey(user.id), target.id, previousVote);
    },
    onSettled: async (_result: unknown, _error: unknown, { target, user }: VoteVariables<T>) => {
      // This vote still counts as being saved here, so 1 means no other is.
      const lastVote = client.isMutating({ mutationKey: mutationKeys.vote }) === 1;
      await Promise.all([refresh(client, target), lastVote && client.invalidateQueries({ queryKey: votesKey(user.id) })]);
    },
  };
}
