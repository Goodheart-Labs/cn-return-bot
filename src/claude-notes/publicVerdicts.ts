/* Which notes outside readers have settled on, for the writer's examples.
 * The public decides what is Helpful, so its clearest verdicts go in the
 * prompt beside Jim's and Nathan's. */

/** The site's crowd bar, used both ways: at least this many votes one way,
 *  and over twice the votes the other way. */
export const MIN_PUBLIC_VOTES = 3;
/** The most-voted Helpful notes the examples show, so the prompt grows by a bounded amount. */
export const MAX_PUBLIC_HELPFUL = 40;

/** A voter who pressed Not helpful this many times or more, never Helpful, all
 *  within ONE_SITTING_MS, voted on the page and not on the notes: on 2026-12-23
 *  six visitors from one tweet cast 86 such votes, none with a reason. */
export const ONE_SITTING_VOTES = 5;
export const ONE_SITTING_MS = 60 * 60 * 1000;

export interface PublicVote {
  note_id: string;
  voter_id: string;
  vote: number;
  created_at: string;
}

/** The voters whose every vote is Not helpful, cast in one sitting. */
export function oneSittingVoters(votes: PublicVote[]): Set<string> {
  const byVoter = new Map<string, { notHelpful: number; helpful: number; first: number; last: number }>();
  for (const v of votes) {
    if (v.vote === 0) continue;
    const at = Date.parse(v.created_at);
    const s = byVoter.get(v.voter_id) ?? { notHelpful: 0, helpful: 0, first: at, last: at };
    if (v.vote > 0) s.helpful++;
    else s.notHelpful++;
    s.first = Math.min(s.first, at);
    s.last = Math.max(s.last, at);
    byVoter.set(v.voter_id, s);
  }
  return new Set([...byVoter].filter(([, s]) => s.helpful === 0 && s.notHelpful >= ONE_SITTING_VOTES && s.last - s.first <= ONE_SITTING_MS).map(([id]) => id));
}

export interface PublicVerdict {
  noteId: string;
  verdict: "Helpful" | "Not helpful";
  helpful: number;
  notHelpful: number;
}

/** The notes readers outside the team rated clearly Helpful or clearly Not
 *  helpful. Not helpful first, because those are the clearest lessons; each
 *  group most-voted first. Team votes, Somewhat helpful votes and the votes of
 *  one-sitting voters are left out. */
export function publicVerdicts(votes: PublicVote[], teamIds: Set<string>): PublicVerdict[] {
  const skipped = oneSittingVoters(votes);
  const counts = new Map<string, { helpful: number; notHelpful: number }>();
  for (const v of votes) {
    if (teamIds.has(v.voter_id) || skipped.has(v.voter_id) || v.vote === 0) continue;
    const c = counts.get(v.note_id) ?? { helpful: 0, notHelpful: 0 };
    if (v.vote > 0) c.helpful++;
    else c.notHelpful++;
    counts.set(v.note_id, c);
  }
  const all = [...counts].map(([noteId, c]) => ({ noteId, ...c }));
  const clear = (mine: number, theirs: number) => mine >= MIN_PUBLIC_VOTES && mine > 2 * theirs;
  const bad = all.filter((c) => clear(c.notHelpful, c.helpful)).sort((a, b) => b.notHelpful - a.notHelpful);
  const good = all.filter((c) => clear(c.helpful, c.notHelpful)).sort((a, b) => b.helpful - a.helpful);
  return [...bad.map((c) => ({ ...c, verdict: "Not helpful" as const })), ...good.map((c) => ({ ...c, verdict: "Helpful" as const }))];
}
