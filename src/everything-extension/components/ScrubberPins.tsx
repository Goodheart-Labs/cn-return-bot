import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import type { NoteStatus } from "@cn/core/noteScore";
import { statusLabel } from "@cn/features/notes/NoteBox";
import { isPageDark, observePageTheme } from "../utils/pageTheme";
import { NOTE_STACK_GLYPH_PATH } from "@cn/ui/icons";
import { MARKER_DARK, MARKER_HOVER_SCALE, MARKER_LIGHT, STATUS_MARKER_GLYPH } from "../utils/markerPalette";
import { DESKTOP_PROGRESS_BAR_SELECTOR, PHONE_PROGRESS_BAR_SELECTOR, playerWithControls } from "../utils/youtubePlayer";
import type { TimedGroup } from "./YoutubeOverlay";

// Map-pin markers on YouTube's scrub bar, one for each timestamped claim. They
// live in the host page's DOM, inside YouTube's progress bar, rather than in our
// shadow root. That way they inherit the control bar's own fade in and out, and
// a `left` position given in percent follows every size the bar takes without us
// measuring anything. Window resizing, theater mode and fullscreen all work. The
// pins are styled by a small injected stylesheet, because Tailwind stays in the
// shadow root and cannot reach the host page.

const PIN_STYLE_ID = "common-notes-pin-style";
const PIN_CSS = `
.cn-scrub-pin {
  position: absolute;
  bottom: 6px;
  margin: 0;
  padding: 0;
  border: none;
  background: none;
  transform: translateX(-50%);
  pointer-events: auto;
  cursor: pointer;
  transition: transform .15s ease;
  /* Above YouTube's tall invisible scrub hit-area, which otherwise paints
     over the pin body and eats its clicks — only the tip poking out above
     it was clickable. */
  z-index: 60;
}
.cn-scrub-pin:hover { transform: translateX(-50%) scale(${MARKER_HOVER_SCALE}); }
.cn-scrub-pin svg { display: block; width: 18px; height: 24px; filter: drop-shadow(0 1px 1px rgba(0,0,0,.5)); }
.ytp-big-mode .cn-scrub-pin svg { width: 22px; height: 29px; }
/* On the phone site YouTube's time and chapter buttons sit right above the
   bar, so a pin there is a round marker on the bar itself. The padding makes
   it large enough for a finger. */
yt-progress-bar .cn-scrub-pin { bottom: auto; top: 0; padding: 10px; transform: translate(-50%, -50%); touch-action: manipulation; }
yt-progress-bar .cn-scrub-pin:hover { transform: translate(-50%, -50%); }
yt-progress-bar .cn-scrub-pin svg { width: 18px; height: 18px; }
`;

function ensurePinStyle() {
  if (document.getElementById(PIN_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = PIN_STYLE_ID;
  style.textContent = PIN_CSS;
  document.head.appendChild(style);
}

// The Substack passage badge drawn as a pin. The head of the pin is the badge
// and the tip of its tail points at the timestamp. The glyph takes the colour
// of the claim's status. The colors come from the shared marker palette,
// because Tailwind cannot reach the host page's DOM.
// The pin reads the theme through the same isPageDark and observePageTheme
// pair that drives the note card's `.dark` class, so every YouTube surface
// follows one theme source.

/** Draws the marker as a round head that tapers into a tail. The tip of the tail
 *  sits at the bottom centre of the viewBox, and that tip is what points at the
 *  timestamp. The head is centred at (12, 10.8) and the note glyph is scaled to
 *  fit inside it. A round marker is the head alone. */
function PinGlyph({ dark, status, round }: { dark: boolean; status: NoteStatus; round: boolean }) {
  const palette = dark ? MARKER_DARK : MARKER_LIGHT;
  const body = { fill: palette.body, stroke: palette.border, strokeWidth: "1.5" };
  return (
    <svg viewBox={round ? "1 -0.2 22 22" : "0 0 24 32"} aria-hidden>
      {round
        ? <circle cx="12" cy="10.8" r="10" {...body} />
        : <path d="M12 1C6.5 1 2 5.4 2 10.8 2 18 12 31 12 31s10-13 10-20.2C22 5.4 17.5 1 12 1z" {...body} />}
      <g transform="translate(4.56 3.36) scale(0.62)">
        <path d={NOTE_STACK_GLYPH_PATH} fillRule="evenodd" fill={STATUS_MARKER_GLYPH[status]} />
      </g>
    </svg>
  );
}

const PIN_TOOLTIP_CHARS = 120;

function pinTitle(group: TimedGroup): string {
  const quote = group.claim.context_quote ?? group.claim.claim;
  const preview = quote.length > PIN_TOOLTIP_CHARS ? `${quote.slice(0, PIN_TOOLTIP_CHARS)}…` : quote;
  const hint = "Click to open, double-click to play from here";
  return preview ? `Common Note: “${preview}”\n${hint}` : hint;
}

const stop = (e: SyntheticEvent) => e.stopPropagation();

/** The pins are portalled into a strip of zero height that we append inside
 *  YouTube's progress bar. The strip stays in the normal flow, so a position given
 *  in percent resolves against the bar however the bar itself is positioned. A
 *  MutationObserver puts the strip back whenever YouTube rebuilds its control
 *  DOM. The overlay decides what a click does, from the number of clicks in a
 *  row. */
export function ScrubberPins({ groups, video, player, onPinClick }: {
  groups: TimedGroup[];
  video: HTMLVideoElement;
  player: HTMLElement;
  onPinClick: (group: TimedGroup, clicksInARow: number) => void;
}) {
  const [strip, setStrip] = useState<HTMLElement | null>(null);
  const stripRef = useRef<HTMLElement | null>(null);
  const [round, setRound] = useState(false);
  const [duration, setDuration] = useState(0);
  const [dark, setDark] = useState(() => isPageDark());
  useEffect(() => observePageTheme(setDark), []);

  useEffect(() => {
    ensurePinStyle();
    const controls = playerWithControls(player);
    const attach = () => {
      const desktopBar = controls.querySelector(DESKTOP_PROGRESS_BAR_SELECTOR);
      const bar = desktopBar ?? controls.querySelector(PHONE_PROGRESS_BAR_SELECTOR);
      if (!bar) return;
      setRound(!desktopBar);
      let el = bar.querySelector<HTMLElement>(":scope > .cn-scrub-pins");
      if (!el) {
        el = document.createElement("div");
        el.className = "cn-scrub-pins";
        el.style.cssText = "position:relative;width:100%;height:0;pointer-events:none;z-index:60;";
        bar.appendChild(el);
      }
      stripRef.current = el;
      setStrip(el);
    };
    attach();
    const observer = new MutationObserver(() => {
      if (!stripRef.current?.isConnected) attach(); // Our own append fires this observer too.
    });
    observer.observe(controls, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      stripRef.current?.remove();
      stripRef.current = null;
    };
  }, [player]);

  // The video's duration is NaN until its metadata has arrived, so the pin
  // percentages have to wait for it.
  useEffect(() => {
    const update = () => setDuration(video.duration || 0);
    update();
    video.addEventListener("durationchange", update);
    video.addEventListener("loadedmetadata", update);
    return () => {
      video.removeEventListener("durationchange", update);
      video.removeEventListener("loadedmetadata", update);
    };
  }, [video]);

  if (!strip || !duration) return null;
  return createPortal(
    groups.map((group) => (
      <button
        key={group.claimId}
        className="cn-scrub-pin"
        style={{ left: `${(group.startSeconds / duration) * 100}%` }}
        title={pinTitle(group)}
        aria-label={`Open this Common Note, ${statusLabel(group.status).toLowerCase()}`}
        onClick={(e) => {
          // Keep the click off the bar underneath.
          e.preventDefault();
          e.stopPropagation();
          onPinClick(group, e.detail);
        }}
        // A press that leaked through would start a scrub-drag to wherever
        // the pointer or the finger sits.
        onPointerDown={stop}
        onMouseDown={stop}
        onTouchStart={stop}
        // YouTube's player toggles fullscreen on a double click.
        onDoubleClick={stop}
      >
        <PinGlyph dark={dark} status={group.status} round={round} />
      </button>
    )),
    strip,
  );
}
