import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { Brand } from "@cn/ui/Brand";
import { Button, buttonVariants } from "@cn/ui/Button";
import { cn } from "@cn/ui/cn";
import { ChevronIcon } from "@cn/ui/icons";
import { Card } from "@cn/ui/Card";
import { Checkbox } from "@cn/ui/Field";
import { PageTitle } from "@cn/ui/typography";
import { signOut } from "@cn/core/auth";
import type { CardPlacement } from "@cn/core/marginCards";
import type { XStanding } from "@cn/core/tweetNotes";
import { useSession } from "@cn/features/auth/useSession";
import { LoginPanel } from "../../components/LoginPanel";
import { BOOK_CALL_URLS, FEEDBACK_FORM_URL } from "../../utils/feedbackLinks";
import { NoteDisplayChoices, useDisplaySetting } from "../../components/NoteDisplayChoices";
import { SafariSiteAccess } from "../../components/SafariSiteAccess";
import {
  getSettings,
  NOTE_DISPLAY_SETTING,
  NOTE_DISPLAYS,
  X_NOTE_DISPLAY_CHOICES,
  X_NOTE_DISPLAY_SETTING,
  markWelcomeSeen,
  updateSettings,
  type ExtensionSettings,
  type NoteStanding,
  type SettingsPatch,
  type VisitSiteKind,
} from "../../utils/settings";

/** The settings as editable state, mirroring useDisplaySetting: optimistic local
 *  update, then a fire-and-forget write to synced storage. */
function useExtensionSettings(): [ExtensionSettings | null, (patch: SettingsPatch) => void] {
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  useEffect(() => {
    getSettings().then(setSettings);
  }, []);
  const toggle = (patch: SettingsPatch) => {
    setSettings((prev) =>
      prev ? { ...prev, ...patch, saveVisits: { ...prev.saveVisits, ...patch.saveVisits } } : prev,
    );
    void updateSettings(patch);
  };
  return [settings, toggle];
}

const CARD_PLACEMENTS: { placement: CardPlacement; label: string }[] = [
  { placement: "overUnlessHidesDot", label: "Over the dots, unless it would hide another dot" },
  { placement: "over", label: "Over the dots" },
  { placement: "beside", label: "Beside the dots" },
];

const VISIT_SITES: { kind: VisitSiteKind; label: string }[] = [
  { kind: "substack", label: "Substack" },
  { kind: "youtube", label: "YouTube" },
  { kind: "lesswrong", label: "LessWrong and the Alignment Forum" },
  { kind: "eaforum", label: "the EA Forum" },
];

/** The settings page's checkbox: the design system's, at this page's text
 *  size. */
const Setting = (props: ComponentProps<typeof Checkbox>) => <Checkbox className="text-sm text-fg-secondary" {...props} />;

const NOTE_STANDING_ROWS: { status: NoteStanding; label: string }[] = [
  { status: "helpful", label: "Notes rated helpful" },
  { status: "needs_ratings", label: "Notes that need more ratings" },
  { status: "not_helpful", label: "Notes rated not helpful" },
  { status: "voted_down", label: "Notes rated not helpful, with 3 or more Not helpful votes" },
];

const X_STANDING_ROWS: { status: XStanding; label: string }[] = [
  { status: "shown_on_x", label: "Notes X already shows" },
  { status: "needs_ratings_on_x", label: "Notes that need more ratings on X" },
  { status: "not_helpful_on_x", label: "Notes rated not helpful on X" },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-t border-line pt-4 first:border-t-0 first:pt-0">
      <h2 className="text-sm font-semibold text-fg">{title}</h2>
      {children}
    </section>
  );
}

/** The one visit-recording choice on the main page. It stands for every
 *  site at once: ticking it turns every site on, unticking turns every site
 *  off. A mixed per-site state, set in the advanced section, reads as on with
 *  a hint saying so. */
function VisitRecordingChoice({ settings, onToggle }: {
  settings: ExtensionSettings;
  onToggle: (patch: SettingsPatch) => void;
}) {
  const states = VISIT_SITES.map(({ kind }) => settings.saveVisits[kind]);
  const anyOn = states.some(Boolean);
  const mixed = anyOn && !states.every(Boolean);
  const setAll = (checked: boolean) =>
    onToggle({ saveVisits: { substack: checked, youtube: checked, lesswrong: checked, eaforum: checked } });
  return (
    <>
      <p className="text-sm text-fg-secondary">
        When you open a post on Substack, YouTube, LessWrong, the Alignment Forum, or the EA Forum, the extension can save the link and
        the time. That tells us which posts are worth checking next. It is anonymous: never your
        account or the rest of your browsing. Each saved link carries a random code that is
        different for every author, so we can count how many people read an author without joining
        your reading together.
      </p>
      <Setting checked={anyOn} onChange={setAll}>
        Share which posts you open
      </Setting>
      {mixed && (
        <p className="text-sm text-fg-muted">
          You have turned this off for some sites. The per-site choices are in the advanced settings.
        </p>
      )}
    </>
  );
}

/** The rarely needed choices, folded away so the settings page stays small. */
function AdvancedSettings({ settings, onToggle }: {
  settings: ExtensionSettings;
  onToggle: (patch: SettingsPatch) => void;
}) {
  const [display, changeDisplay] = useDisplaySetting(NOTE_DISPLAY_SETTING);
  const [xDisplay, changeXDisplay] = useDisplaySetting(X_NOTE_DISPLAY_SETTING);
  return (
    <div className="space-y-4">
      <Section title="Overlays">
        <Setting
          checked={settings.showThumbnailBadges}
          onChange={(checked) => onToggle({ showThumbnailBadges: checked })}
        >
          Show note counts on thumbnails and listings
        </Setting>
      </Section>

      <Section title="Notes">
        <p className="text-sm text-fg-secondary">Where a note opens on article pages.</p>
        <label className="flex items-center gap-2 text-sm text-fg-secondary">
          <input
            type="radio"
            className="accent-primary"
            name="note-style"
            checked={settings.noteStyle === "margin"}
            onChange={() => onToggle({ noteStyle: "margin" })}
          />
          In the margin, beside the text
        </label>
        <label className="flex items-center gap-2 text-sm text-fg-secondary">
          <input
            type="radio"
            className="accent-primary"
            name="note-style"
            checked={settings.noteStyle === "classic"}
            onChange={() => onToggle({ noteStyle: "classic" })}
          />
          Classic: a badge in the text, the note on top of it
        </label>
        {settings.noteStyle === "margin" && (
          <div className="space-y-2 pl-6">
            <Setting checked={settings.dotsMakeRoom} onChange={(checked) => onToggle({ dotsMakeRoom: checked })}>
              Move the dots below an open note down below it
            </Setting>
            <p className="text-sm text-fg-secondary">Where an open note sits.</p>
            {CARD_PLACEMENTS.map(({ placement, label }) => (
              <label key={placement} className="flex items-center gap-2 text-sm text-fg-secondary">
                <input
                  type="radio"
                  className="accent-primary"
                  name="card-placement"
                  checked={settings.cardPlacement === placement}
                  onChange={() => onToggle({ cardPlacement: placement })}
                />
                {label}
              </label>
            ))}
          </div>
        )}
        {display && (
          <NoteDisplayChoices
            name="note-display"
            intro="How notes appear on the page. Open notes show beside the text, or over a video when it reaches them. Collapsed notes show a dot and a highlighted passage, or a small label over a video, and open when you click them. Dot only shows just the dot. Hidden notes don't show at all."
            rows={NOTE_STANDING_ROWS}
            choices={NOTE_DISPLAYS}
            display={display}
            onChange={changeDisplay}
          />
        )}
        <p className="pt-2 text-sm text-fg-secondary">How the rating buttons look.</p>
        <label className="flex items-center gap-2 text-sm text-fg-secondary">
          <input
            type="radio"
            className="accent-primary"
            name="pill-palette"
            checked={settings.pillPalette === "colourful"}
            onChange={() => onToggle({ pillPalette: "colourful" })}
          />
          Colourful: Yes in green, Somewhat in amber, No in red
        </label>
        <label className="flex items-center gap-2 text-sm text-fg-secondary">
          <input
            type="radio"
            className="accent-primary"
            name="pill-palette"
            checked={settings.pillPalette === "neutral"}
            onChange={() => onToggle({ pillPalette: "neutral" })}
          />
          Neutral: all three in blue
        </label>
      </Section>

      <Section title="Notes on X">
        {xDisplay && (
          <NoteDisplayChoices
            name="x-note-display"
            intro="How the notes we sent to X appear under posts on x.com. Collapsed notes show one line and open when you click it."
            rows={X_STANDING_ROWS}
            choices={X_NOTE_DISPLAY_CHOICES}
            display={xDisplay}
            onChange={changeXDisplay}
          />
        )}
      </Section>

      <Section title="Sharing by site">
        {VISIT_SITES.map(({ kind, label }) => (
          <Setting
            key={kind}
            checked={settings.saveVisits[kind]}
            onChange={(checked) => onToggle({ saveVisits: { [kind]: checked } })}
          >
            Share which posts you open on {label}
          </Setting>
        ))}
      </Section>
    </div>
  );
}

export function SettingsApp() {
  const [settings, toggleSettings] = useExtensionSettings();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const { session, ready } = useSession();
  // Seeing this page counts as having been welcomed: the sharing choice above
  // is the welcome page's question in more detail. A user who found the
  // settings on their own therefore stops being greeted, and recording obeys
  // their checkboxes from here on.
  useEffect(() => {
    void markWelcomeSeen();
  }, []);

  return (
    <div className="min-h-screen bg-canvas px-4 py-8">
      <Card className="mx-auto max-w-xl p-6">
        <Brand className="mb-3 text-base" />
        <PageTitle className="mb-4">Settings</PageTitle>
        <div className="space-y-4">

        {import.meta.env.SAFARI && (
          <Section title="Website access">
            <SafariSiteAccess />
          </Section>
        )}

        <Section title="Help us decide what to check">
          {settings && <VisitRecordingChoice settings={settings} onToggle={toggleSettings} />}
        </Section>

        <Section title="Account">
          {/* An anonymous session is invisible to the reader: it exists only so
              their votes have an account to live on. This section keeps
              offering the real sign-in, which upgrades that account in place. */}
          {!ready ? null : session && !session.user.is_anonymous ? (
            <div className="space-y-2">
              {session.user.email && <p className="text-sm text-fg-secondary">Signed in as {session.user.email}</p>}
              <Button variant="secondary" className="w-full" onClick={() => signOut()}>
                Sign out
              </Button>
            </div>
          ) : (
            <LoginPanel surface="settings" />
          )}
        </Section>

        <Section title="Feedback">
          <p className="text-sm text-fg-secondary">
            We would appreciate feedback. Fill in our{" "}
            <a href={FEEDBACK_FORM_URL} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "link" })}>
              feedback form
            </a>
            , or book a video call with us in{" "}
            {BOOK_CALL_URLS.map(({ label, url }, index) => (
              <span key={url}>
                {index > 0 && " or "}
                <a href={url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "link" })}>
                  {label}
                </a>
              </span>
            ))}
            .
          </p>
        </Section>

        <section className="border-t border-line pt-4">
          <Button
            variant="quiet"
            onClick={() => setAdvancedOpen((open) => !open)}
            aria-expanded={advancedOpen}
            className="flex items-center gap-1 text-sm"
          >
            <ChevronIcon size={16} aria-hidden className={cn("transition-transform", advancedOpen && "rotate-90")} />
            {advancedOpen ? "Hide advanced settings" : "Show advanced settings"}
          </Button>
          {advancedOpen && settings && (
            <div className="mt-4">
              <AdvancedSettings settings={settings} onToggle={toggleSettings} />
            </div>
          )}
        </section>
        </div>
      </Card>
    </div>
  );
}
