import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchNoteTallies, type NoteTally } from "@cn/core/notes";
import { noteStatus, noteTallyVisible, type NoteStatus } from "@cn/core/noteScore";
import { xStanding, type TweetNote } from "@cn/core/tweetNotes";
import { RatingPanel, ratingQuestion, StatusBadge } from "@cn/features/notes/NoteBox";
import { useMyVotes, useVoteOnTweetNote } from "@cn/features/notes/useVotes";
import { VoteRatings } from "@cn/features/notes/VoteRatings";
import { queryKeys } from "@cn/features/query/queryKeys";
import { buttonVariants } from "@cn/ui/Button";
import { IconButton } from "@cn/ui/IconButton";
import { ChevronIcon, NoteStackIcon } from "@cn/ui/icons";
import { LinkifiedText } from "../../dashboard-shared/LinkifiedText";
import { noteOpened, watchSeen } from "../utils/noteViews";
import type { NoteDisplay, NoteDisplaySettings, XNoteDisplaySettings } from "../utils/settings";
import { EventShield } from "./EventShield";
import { OverlayLoginGate } from "./OverlayLoginGate";

/* The card under a tweet. It must never pass for something X drew: it carries
 * our name and our colours. PRODUCT.md: Common Notes is not X's Community
 * Notes and must not look affiliated with X. */

function Name() {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-sm font-bold text-fg">
      <span className="text-primary">
        <NoteStackIcon size={16} />
      </span>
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
        {open ? (
          <IconButton label="Hide note" onClick={() => setOpen(false)}>
            <ChevronIcon size={16} aria-hidden className="-rotate-90" />
          </IconButton>
        ) : (
          // As tall as the arrow button that replaces it, so the line with
          // our name does not move when the note opens or closes.
          <button
            type="button"
            className={buttonVariants({ variant: "link" }) + " h-6 text-sm"}
            onClick={() => {
              setOpen(true);
              noteOpened("x", [note.noteId]);
            }}
          >
            Show note
          </button>
        )}
      </div>
      {open && (
        <>
          <LinkifiedText className="mt-2 text-sm text-fg whitespace-pre-wrap [overflow-wrap:anywhere]" linkClassName="text-link visited:text-link-visited hover:underline break-all" text={note.note} />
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
        </>
      )}
    </div>
  );
}

/** How one note on a tweet appears. A note we sent to X follows the x.com
 *  choices, by what X itself does with it. Common Notes' own note follows the
 *  general choices, by our readers' votes, and its dot becomes the one-line
 *  bar, because a tweet has no passage to put a dot on. */
function displayOf(note: TweetNote, status: NoteStatus, display: NoteDisplaySettings, xDisplay: XNoteDisplaySettings): NoteDisplay {
  if (note.origin === "x") return xDisplay[xStanding(note.xStatus)];
  return display[status] === "dot" ? "collapse" : display[status];
}

/** Every note we have on one tweet, each in its own card. A note whose
 *  display is "hide" stays away, an "open" one starts open, and a collapsed
 *  one waits behind one line with our name. */
export function TweetNotes({ notes, display, xDisplay }: { notes: TweetNote[]; display: NoteDisplaySettings; xDisplay: XNoteDisplaySettings }) {
  const [loginOpen, setLoginOpen] = useState(false);
  const ids = notes.map((note) => note.noteId);
  const tallies = useQuery({ queryKey: queryKeys.noteTalliesOf(ids), queryFn: () => fetchNoteTallies(ids) });
  // The votes decide whether a Common Notes note starts open, so the cards
  // wait for them instead of opening or closing under the reader a moment
  // later.
  if (!tallies.data) return null;
  const tallyOf = new Map(tallies.data.map((tally) => [tally.id, tally]));
  const shown = notes
    .map((note) => {
      const tally = tallyOf.get(note.noteId);
      const status = tally ? noteStatus(tally) : ("needs_ratings" as const);
      return { note, tally, status, shownAs: displayOf(note, status, display, xDisplay) };
    })
    .filter(({ shownAs }) => shownAs !== "hide");
  if (!shown.length) return null;
  return (
    <EventShield>
      <OverlayLoginGate open={loginOpen} onOpenChange={setLoginOpen}>
        {/* The left edge follows the tweet's text column, which
            mountTweetCards measures: beside the avatar in a timeline, full
            width on a tweet's own page. */}
        <div className="flex flex-col gap-2 pb-3 pr-4 pt-2 font-sans" style={{ paddingLeft: "var(--cn-tweet-indent, 16px)" }}>
          {shown.map(({ note, tally, status, shownAs }) => (
            <OneNote key={note.noteId} note={note} tally={tally} status={status} startOpen={shownAs === "open"} />
          ))}
        </div>
      </OverlayLoginGate>
    </EventShield>
  );
}
