import { createRoot, type Root } from "react-dom/client";
import type { ContentScriptContext } from "#imports";
import type { RequestProgress } from "@cn/core/requestProgress";
import { RequestProgressCard } from "../components/RequestProgressCard";
import { isPageDark } from "./pageTheme";
import { createOverlayUi } from "./overlayUi";

/* The shared stylesheet only carries host rules for the elements it names, so
 * this mount injects its own. It sits in the same corner as the transient
 * status card, one notch higher so the two never cover each other while the
 * status card is still fading out. The rule is written as
 * :host(common-notes-progress) rather than a bare :host, because the argument
 * raises its specificity above WXT's own :host reset. */
function hostStyle(corner: { bottomPx: number; rightPx: number }): string {
  return `
:host(common-notes-progress) {
  position: fixed !important;
  bottom: ${corner.bottomPx}px !important;
  right: ${corner.rightPx}px !important;
  z-index: 2147483001 !important;
}`;
}

const DEFAULT_CORNER = { bottomPx: 72, rightPx: 16 };

/* X keeps two round buttons in the bottom-right corner, Grok above Messages,
 * and the Grok button ends about 136px above the bottom. This corner puts the
 * badge just above the Grok button, centred over it. The numbers were measured
 * on a screenshot of the logged-in desktop page on 2026-12-10. */
const X_CORNER = { bottomPx: 148, rightPx: 30 };
const X_HOST = /(^|\.)(x|twitter)\.com$/;

/** The mounted card's handle: re-render it with the next state, or remove it.
 *  Re-rendering keeps the component's own state, so an opened readout and the
 *  fade timer survive an update. */
export interface RequestProgressHandle {
  update: (progress: RequestProgress) => void;
  teardown: () => void;
}

export async function mountRequestProgress(
  ctx: ContentScriptContext,
  params: { onJump?: () => void; onDismiss: () => void },
): Promise<RequestProgressHandle> {
  let root: Root | null = null;
  let progress: RequestProgress = { kind: "saved" };
  const render = () =>
    root?.render(<RequestProgressCard progress={progress} onJump={params.onJump} onDismiss={params.onDismiss} />);
  const ui = await createOverlayUi(ctx, {
    name: "common-notes-progress",
    position: "inline",
    anchor: "body",
    onMount(container, shadow) {
      const style = document.createElement("style");
      style.textContent = hostStyle(X_HOST.test(location.hostname) ? X_CORNER : DEFAULT_CORNER);
      shadow.appendChild(style);
      container.classList.add("cn-theme-root");
      container.classList.toggle("dark", isPageDark());
      root = createRoot(container);
      render();
      return root;
    },
    onRemove(mounted) {
      mounted?.unmount();
    },
  });
  ui.mount();
  return {
    update: (next) => {
      progress = next;
      render();
    },
    teardown: () => ui.remove(),
  };
}
