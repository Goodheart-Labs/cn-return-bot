import { useLayoutEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { browser } from "#imports";
import { fetchNoteTallies, type NoteTally } from "@cn/core/notes";
import { noteStatus, noteTallyVisible, type NoteStatus } from "@cn/core/noteScore";
import { xStanding, type TweetNote } from "@cn/core/tweetNotes";
import { RatingPanel, ratingQuestion, StatusBadge } from "@cn/features/notes/NoteBox";
import { useMyVotes, useVoteOnTweetNote } from "@cn/features/notes/useVotes";
import { VoteRatings } from "@cn/features/notes/VoteRatings";
import { queryKeys } from "@cn/features/query/queryKeys";
import { cn } from "@cn/ui/cn";
import { focusRing } from "@cn/ui/focusRing";
import { ChevronIcon, NoteStackIcon } from "@cn/ui/icons";
import { LinkifiedText } from "../../dashboard-shared/LinkifiedText";
import { noteDisplay } from "../utils/claimGroups";
import { noteOpened, watchSeen } from "../utils/noteViews";
import { languageName, planTranslation, translateLink, translateNote, type BuiltInTranslator } from "../utils/noteTranslation";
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

const LINK = "text-link visited:text-link-visited hover:underline [overflow-wrap:anywhere]";

/** The note's words. A note in a language the reader's browser is not set to
 *  is shown translated, with the original one press away, when the browser
 *  can translate on the device. See utils/noteTranslation.ts. */
function NoteText({ text }: { text: string }) {
  const translator = (globalThis as { Translator?: BuiltInTranslator }).Translator;
  const plan = useQuery({
    queryKey: queryKeys.noteTranslationPlan(text),
    queryFn: () => planTranslation(text, { readerLanguages: navigator.languages, detect: (words) => browser.i18n.detectLanguage(words), translator }),
    staleTime: Infinity,
    retry: false,
  }).data;
  const [pressed, setPressed] = useState(false);
  const [original, setOriginal] = useState(false);
  const translation = useQuery({
    queryKey: queryKeys.noteTranslation(text, plan?.to),
    queryFn: () => translateNote(text, plan!, translator!),
    enabled: !!plan && !!translator && (plan.how === "now" || (plan.how === "on_press" && pressed)),
    staleTime: Infinity,
    retry: false,
  });
  const translated = translation.data;
  const control = cn("rounded-control text-link hover:underline", focusRing);
  return (
    <>
      <LinkifiedText className="mt-2 text-sm text-fg whitespace-pre-wrap [overflow-wrap:anywhere]" linkClassName={LINK} text={translated && !original ? translated : text} />
      {plan && (
        <div className="mt-1 text-xs text-fg-muted">
          {translated ? (
            <>
              Translated from {languageName(plan)} by your browser.{" "}
              <button type="button" className={control} onClick={() => setOriginal(!original)}>
                {original ? "Show translation" : "Show original"}
              </button>
            </>
          ) : plan.how === "on_press" && !pressed ? (
            <button type="button" className={control} onClick={() => setPressed(true)}>
              Translate from {languageName(plan)}
            </button>
          ) : (
            // The browser cannot translate, failed, or is still at it: a
            // language it has to download first can take a while, or never
            // arrive, so the way out is there from the start.
            <>
              {translation.isFetching && "Translating… "}
              <a className={control} href={translateLink(text, plan)} target="_blank" rel="noreferrer">
                {translation.isFetching ? "Open in Google Translate" : `Translate from ${languageName(plan)}`}
              </a>
            </>
          )}
        </div>
      )}
    </>
  );
}

function OneNote({ note, tally, status, startOpen }: { note: TweetNote; tally: NoteTally | undefined; status: NoteStatus; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const myVote = useMyVotes().get(note.noteId);
  const vote = useVoteOnTweetNote();
  return (
    <div ref={(el) => watchSeen(el, "x", [note.noteId])} className="rounded-card border border-line bg-surface px-4 py-3">
      {/* The whole line with our name is the toggle, and it reaches out over
          the card's padding, to its edges: all of a closed card, the top of
          an open one. The arrow is the same in both states and only turns,
          so nothing on the line moves. */}
      <button
        type="button"
        aria-expanded={open}
        title={open ? "Hide note" : "Show note"}
        onClick={() => {
          if (!open) noteOpened("x", [note.noteId]);
          setOpen(!open);
        }}
        className={cn(
          "group -mx-4 -mt-3 flex w-[calc(100%+2rem)] items-center justify-between gap-3 rounded-card px-4 pt-3 text-left",
          !open && "-mb-3 pb-3",
          focusRing,
        )}
      >
        {/* A closed card still says where the note stands. An open card says
            it under the note's text instead. */}
        <span className="flex min-w-0 items-center gap-3">
          <Name />
          {!open && (
            <span className="min-w-0 overflow-hidden">
              <StatusBadge status={status} footnote />
            </span>
          )}
        </span>
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-fg-subtle group-hover:bg-surface-hover group-hover:text-fg-secondary group-active:bg-surface-active">
          <ChevronIcon size={16} aria-hidden className={open ? "-rotate-90" : "rotate-90"} />
        </span>
      </button>
      {open && (
        <>
          <NoteText text={note.note} />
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
function displayOf(note: TweetNote, tally: NoteTally | undefined, display: NoteDisplaySettings, xDisplay: XNoteDisplaySettings): NoteDisplay {
  if (note.origin === "x") return xDisplay[xStanding(note.xStatus)];
  const shownAs = tally ? noteDisplay(tally, display) : display.needs_ratings;
  return shownAs === "dot" ? "collapse" : shownAs;
}

/** Every note we have on one tweet, each in its own card. A note whose
 *  display is "hide" stays away, an "open" one starts open, and a collapsed
 *  one waits behind one line with our name. `onEmpty` hears whether there is
 *  any card to see, before the browser paints. */
export function TweetNotes({ notes, display, xDisplay, onEmpty }: { notes: TweetNote[]; display: NoteDisplaySettings; xDisplay: XNoteDisplaySettings; onEmpty: (empty: boolean) => void }) {
  const [loginOpen, setLoginOpen] = useState(false);
  const ids = notes.map((note) => note.noteId);
  const tallies = useQuery({ queryKey: queryKeys.noteTalliesOf(ids), queryFn: () => fetchNoteTallies(ids) });
  // The votes decide whether a Common Notes note starts open, so the cards
  // wait for them instead of opening or closing under the reader a moment
  // later.
  const tallyOf = new Map(tallies.data?.map((tally) => [tally.id, tally]));
  const shown = (tallies.data ? notes : [])
    .map((note) => {
      const tally = tallyOf.get(note.noteId);
      const status = tally ? noteStatus(tally) : ("needs_ratings" as const);
      return { note, tally, status, shownAs: displayOf(note, tally, display, xDisplay) };
    })
    .filter(({ shownAs }) => shownAs !== "hide");
  const empty = !shown.length;
  useLayoutEffect(() => {
    onEmpty(empty);
  }, [empty, onEmpty]);
  if (empty) return null;
  return (
    <EventShield>
      <OverlayLoginGate open={loginOpen} onOpenChange={setLoginOpen}>
        {/* In X's text column the card takes the column's width, as X's own
            note box does. At the tweet's end it keeps 16px from each side. */}
        <div className="flex flex-col gap-2 pb-3 pt-1 font-sans" style={{ paddingInline: "var(--cn-tweet-inline, 16px)" }}>
          {shown.map(({ note, tally, status, shownAs }) => (
            <OneNote key={note.noteId} note={note} tally={tally} status={status} startOpen={shownAs === "open"} />
          ))}
        </div>
      </OverlayLoginGate>
    </EventShield>
  );
}
