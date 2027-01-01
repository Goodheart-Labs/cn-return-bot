import { useRef, useState, type KeyboardEvent } from "react";
import { browserById, installTabs, type BrowserId } from "../../lib/extensionStores";
import { readerBrowser } from "../../lib/readerBrowser";

/** The install section's tabs, one per browser, opened on the reader's own
 *  browser, or on Chrome when we cannot tell or have no tab for it. Left and
 *  right arrows move between the tabs, as in any tab list.
 *  Spread `tabProps(i)` on each tab and `panelProps` on the panel. */
export function useInstallTabs() {
  const [own] = useState(readerBrowser);
  const browsers = installTabs(own);
  const [selected, setSelected] = useState<BrowserId>(() => browsers.find((b) => b.id === own)?.id ?? "chrome");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = (index + step + browsers.length) % browsers.length;
    setSelected(browsers[next]!.id);
    tabs.current[next]?.focus();
  };

  return {
    browsers,
    browser: browserById(selected),
    tabListProps: { role: "tablist", "aria-label": "Browser" } as const,
    tabProps: (index: number) => {
      const id = browsers[index]!.id;
      return {
        ref: (el: HTMLButtonElement | null) => {
          tabs.current[index] = el;
        },
        type: "button" as const,
        role: "tab" as const,
        id: `install-tab-${id}`,
        "aria-selected": id === selected,
        "aria-controls": "install-panel",
        tabIndex: id === selected ? 0 : -1,
        onClick: () => setSelected(id),
        onKeyDown: (event: KeyboardEvent) => onKeyDown(event, index),
      };
    },
    panelProps: { id: "install-panel", role: "tabpanel", "aria-labelledby": `install-tab-${selected}` } as const,
  };
}
