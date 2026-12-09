import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchNoteTallies, type NoteTally } from "@cn/core/notes";
import { noteStatus, noteTallyVisible, type NoteStatus } from "@cn/core/noteScore";
import type { TweetNote } from "@cn/core/tweetNotes";
import { RatingPanel, ratingQuestion, StatusBadge } from "@cn/features/notes/NoteBox";
import { useMyVotes, useVoteOnTweetNote } from "@cn/features/notes/useVotes";
import { VoteRatings } from "@cn/features/notes/VoteRatings";
import { queryKeys } from "@cn/features/query/queryKeys";
import { buttonVariants } from "@cn/ui/Button";
import { NOTE_STACK_GLYPH_PATH } from "@cn/ui/icons";
import { LinkifiedText } from "../../dashboard-shared/LinkifiedText";
import { noteOpened, watchSeen } from "../utils/noteViews";
import type { NoteDisplaySettings } from "../utils/settings";
import { EventShield } from "./EventShield";
import { OverlayLoginGate } from "./OverlayLoginGate";

/* The card under a tweet. It must never pass for something X drew: it carries
 * our name and our colours, and where it speaks of the note's fate on X it
 * says "X" in plain words. PRODUCT.md: Common Notes is not X's Community Notes
 * and must not look affiliated with X. */

/** What became of a note we also submitted to X, by X's own status of it.
 *  X shows a note to everyone only once its raters found it helpful. */
function fateOnX(xStatus: string | null): string {
  if (xStatus === "CURRENTLY_RATED_HELPFUL") return "We also sent this note to X. Raters there found it helpful, so X shows it too.";
  if (xStatus === "CURRENTLY_RATED_NOT_HELPFUL") return "We also sent this note to X. Raters there found it not helpful, so X does not show it.";
  if (xStatus === "NEEDS_MORE_RATINGS") return "We also sent this note to X. It has too few ratings there, so X does not show it.";
  return "We also sent this note to X.";
}

function Name() {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-sm font-bold text-fg">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden className="text-primary">
        <path d={NOTE_STACK_GLYPH_PATH} fill="currentColor" fillRule="evenodd" />
      </svg>
      Common Notes
    </span>
  );
}

function OneNote({ note, tally, status, startOpen }: { note: TweetNote; tally: NoteTally | undefined; status: NoteStatus; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const myVote = useMyVotes().get(note.noteId);
  const vote = useVoteOnTweetNote();
  return (
    <div ref={(el) => watchSeen(el, "x", [note.noteId])} className="rounded-card border border-line bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Name />
        {!open && (
          <button
            type="button"
            className={buttonVariants({ variant: "link" }) + " text-sm"}
            onClick={() => {
              setOpen(true);
              noteOpened("x", [note.noteId]);
            }}
          >
            Show the note on this post
          </button>
        )}
      </div>
      {open && (
        <>
          <LinkifiedText className="mt-2 text-sm text-fg whitespace-pre-wrap [overflow-wrap:anywhere]" linkClassName="text-link hover:underline break-all" text={note.note} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <StatusBadge status={status} footnote />
            <span className="shrink-0 text-xs text-fg-muted">Written by AI</span>
          </div>
          <RatingPanel question={<span className="font-semibold">{ratingQuestion("note")}</span>}>
            <VoteRatings
              helpful={tally?.helpful_count ?? 0}
              somewhatHelpful={tally?.somewhat_helpful_count ?? 0}
              notHelpful={tally?.not_helpful_count ?? 0}
              myVote={myVote}
              showCounts={!!tally && noteTallyVisible(status, myVote, tally.created_at)}
              onVote={(cast) => void vote({ id: note.noteId, origin: note.origin }, cast)}
            />
          </RatingPanel>
          {note.origin === "x" && <p className="mt-2 text-xs text-fg-muted">{fateOnX(note.xStatus)}</p>}
        </>
      )}
    </div>
  );
}

/** Every note we have on one tweet, each in its own card. The reader's note
 *  display settings apply as on any page: a status they hide stays away, a
 *  status they keep open starts open, and every other note waits behind one
 *  line with our name. The status is the one our own readers' votes give. */
export function TweetNotes({ notes, display }: { notes: TweetNote[]; display: NoteDisplaySettings }) {
  const [loginOpen, setLoginOpen] = useState(false);
  const ids = notes.map((note) => note.noteId);
  const tallies = useQuery({ queryKey: queryKeys.noteTalliesOf(ids), queryFn: () => fetchNoteTallies(ids) });
  // The votes decide whether a note starts open, so the cards wait for them
  // instead of opening or closing under the reader a moment later.
  if (!tallies.data) return null;
  const tallyOf = new Map(tallies.data.map((tally) => [tally.id, tally]));
  const shown = notes
    .map((note) => {
      const tally = tallyOf.get(note.noteId);
      return { note, tally, status: tally ? noteStatus(tally) : ("needs_ratings" as const) };
    })
    .filter(({ status }) => display[status] !== "hide");
  if (!shown.length) return null;
  return (
    <EventShield>
      <OverlayLoginGate open={loginOpen} onOpenChange={setLoginOpen}>
        <div className="flex flex-col gap-2 px-4 pb-3 pt-2 font-sans">
          {shown.map(({ note, tally, status }) => (
            <OneNote key={note.noteId} note={note} tally={tally} status={status} startOpen={display[status] === "open"} />
          ))}
        </div>
      </OverlayLoginGate>
    </EventShield>
  );
}
