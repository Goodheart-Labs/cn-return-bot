import { useEffect, useRef, useState } from "react";
import { Button } from "@cn/ui/Button";
import { Menu, MenuItem } from "@cn/ui/Menu";
import { useAutoDismiss } from "@cn/ui/useAutoDismiss";
import { useOutsidePress } from "@cn/ui/useOutsidePress";
import { useMutation } from "@tanstack/react-query";
import { CHARITIES, rememberCharity, setDonationCharity, type CharityId, type DonationPair } from "@cn/core/donations";
import type { NoteStatus } from "@cn/core/noteScore";

const charityLabel = (id: CharityId) => CHARITIES.find((c) => c.id === id)!.label;

/** How long the notice stays fully visible before it starts to fade, and how
 *  long the fade itself takes (both in milliseconds). Any sign that the reader
 *  is still using the box restarts the wait. Hovering it counts, and so does
 *  having the charity menu open. That way the donation can always be
 *  redirected without racing the fade. */
const DWELL_MS = 5000;
const FADE_MS = 1500;

/** The charity name shown inline in the donation text. Clicking it opens the
 *  CharityMenu below the text. */
function CharityName({ charity, open, onClick }: { charity: CharityId; open: boolean; onClick: () => void }) {
  return (
    /* A plain inline run of text rather than the button's usual inline box,
       so a long charity name wraps like the sentence around it and the
       full stop stays right after it. */
    <Button variant="link" className="inline text-left font-medium" onClick={onClick} aria-expanded={open} title="Choose a different charity">
      {charityLabel(charity)}
    </Button>
  );
}

/** The charities the donation can be redirected to. The menu takes its own
 *  space in the notice instead of floating over it: the extension's note card
 *  scrolls inside itself and cut a floating menu off at its edges (CN-025). */
function CharityMenu({ charity, onPick }: { charity: CharityId; onPick: (c: CharityId) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // The focused row alone coming into view would leave the rows after it below
  // the fold of the card or the window. The braces keep the promise that newer
  // Chrome returns here from reaching React, which would call it as a cleanup.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <div ref={ref}>
      <Menu className="mt-2 w-full">
        {CHARITIES.map((c) => (
          <MenuItem key={c.id} autoFocus={c.id === charity} selected={c.id === charity} onClick={() => onPick(c.id)}>
            {c.label}
          </MenuItem>
        ))}
      </Menu>
    </div>
  );
}

/** The donation notice shown right after you vote on a note. It states the two
 *  amounts frozen at vote time, one for each way the note can settle, and it
 *  lets you switch the charity inline. It dismisses itself once you are done
 *  with it. It covers the donation and nothing else. Jim split the two apart on
 *  2026-07-17, so discussion is its own action in the note's action row. */
export function VoteDonation({ voteId, pair, charity, status, onCharityChange, onClose }: {
  voteId: string;
  pair: DonationPair;
  /** The charity the ledger row currently holds. The box never guesses it. */
  charity: CharityId;
  status: NoteStatus;
  onCharityChange: (charity: CharityId) => void;
  onClose: () => void;
}) {
  /* The donation row was already written when the vote was cast. Picking a
   * charity redirects that row, and the pick also becomes the remembered
   * default for future donations. The display updates first, and it is rolled
   * back unless the ledger really changed. The box must never show a charity
   * the row does not hold. */
  const redirect = useMutation({
    mutationFn: (picked: CharityId) => setDonationCharity(voteId, picked),
    onMutate: (picked) => {
      rememberCharity(picked);
      onCharityChange(picked);
      return { previous: charity };
    },
    onError: (_err, _picked, context) => context && onCharityChange(context.previous),
  });
  const failed = redirect.isError;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const inUse = pickerOpen || hovered || failed;

  /* The notice mounts at the bottom of whatever holds the note. Inside the
   * extension's scrolling popovers that spot can be below the fold, and a
   * notice nobody sees defeats its purpose. Scrolling to "nearest" does nothing
   * when the box is already visible. */
  useEffect(() => {
    boxRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  // Fade the box out and unmount it once the reader stops using it. Any use
  // cancels a fade already running and starts the wait again from zero.
  const { fading } = useAutoDismiss({ dwellMs: DWELL_MS, fadeMs: FADE_MS, paused: inUse, onDismiss: onClose });

  const pickCharity = (picked: CharityId) => {
    redirect.mutate(picked);
    setPickerOpen(false);
  };
  useOutsidePress(boxRef, pickerOpen, () => setPickerOpen(false));
  const charityName = <CharityName charity={charity} open={pickerOpen} onClick={() => setPickerOpen(!pickerOpen)} />;

  return (
    <div
      ref={boxRef}
      className="mt-2 rounded-control border border-tint-line bg-tint p-3"
      style={{ opacity: fading ? 0 : 1, transition: `opacity ${FADE_MS}ms ease` }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {status === "needs_ratings" ? (
            <p className="text-sm text-fg-secondary">
              We will donate <strong>${pair.ifHelpful.toFixed(2)}</strong> to{" "}
              {charityName} if this note ends up rated{" "}
              <span className="font-medium text-positive">helpful</span> and{" "}
              <strong>${pair.ifNotHelpful.toFixed(2)}</strong> if it ends up rated{" "}
              <span className="font-medium text-negative">unhelpful</span>.
            </p>
          ) : (
            <p className="text-sm text-fg-secondary">
              This note is rated{" "}
              {status === "helpful" ? (
                <span className="font-medium text-positive">helpful</span>
              ) : (
                <span className="font-medium text-negative">unhelpful</span>
              )}
              , so we will donate{" "}
              <strong>${(status === "helpful" ? pair.ifHelpful : pair.ifNotHelpful).toFixed(2)}</strong> to{" "}
              {charityName}.
            </p>
          )}
          {failed && <p className="text-sm text-negative mt-1">Could not switch the charity (try again)</p>}
        </div>
        <Button variant="quiet" className="text-sm shrink-0" onClick={onClose}>Close</Button>
      </div>
      {pickerOpen && <CharityMenu charity={charity} onPick={pickCharity} />}
    </div>
  );
}
