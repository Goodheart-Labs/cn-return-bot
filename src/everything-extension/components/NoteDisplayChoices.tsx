import { useEffect, useState } from "react";
import type { DisplaySetting, NoteDisplay } from "../utils/settings";

/** A set of display choices as editable state. A change is written to synced
 *  storage, and every page and overlay that reads them follows it straight
 *  away, including a change made in another part of the extension. */
export function useDisplaySetting<S extends string>(
  setting: DisplaySetting<S>,
): [Record<S, NoteDisplay> | null, (patch: Partial<Record<S, NoteDisplay>>) => void] {
  const [display, setDisplay] = useState<Record<S, NoteDisplay> | null>(null);
  useEffect(() => {
    const load = () => void setting.get().then(setDisplay);
    load();
    return setting.onChanged(load);
  }, [setting]);
  const change = (patch: Partial<Record<S, NoteDisplay>>) => {
    setDisplay((prev) => (prev ? { ...prev, ...patch } : prev));
    void setting.update(patch);
  };
  return [display, change];
}

const DISPLAY_LABELS: Record<NoteDisplay, string> = {
  open: "Open",
  collapse: "Collapsed",
  dot: "Dot only",
  hide: "Hidden",
};

/** One group per note status, each with its display choices as radio
 *  buttons, like the other radio choices on the settings page. */
export function NoteDisplayChoices<S extends string>({ name, intro, rows, choices, display, onChange }: {
  /** Tells this group's radio buttons apart from another group's. */
  name: string;
  intro: string;
  rows: { status: S; label: string }[];
  choices: readonly NoteDisplay[];
  display: Record<S, NoteDisplay>;
  onChange: (patch: Partial<Record<S, NoteDisplay>>) => void;
}) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-secondary">{intro}</p>
      {rows.map(({ status, label }) => (
        <fieldset key={status} className="space-y-1">
          <legend className="text-sm text-fg">{label}</legend>
          <div className="flex gap-4">
            {choices.map((value) => (
              <label key={value} className="flex items-center gap-1.5 text-sm text-fg-secondary">
                <input
                  type="radio"
                  className="accent-primary"
                  name={`${name}-${status}`}
                  checked={display[status] === value}
                  onChange={() => onChange({ [status]: value } as Partial<Record<S, NoteDisplay>>)}
                />
                {DISPLAY_LABELS[value]}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
