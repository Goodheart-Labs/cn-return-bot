import { useState, type ComponentProps } from "react";
import { COMMONNOTES_ORIGIN } from "@cn/core/pageUrls";
import { Button } from "@cn/ui/Button";
import { trackGetExtensionClick, type GetExtensionButton } from "../lib/extensionStores";

/** The install page, tagged so a visit from this link can be counted. */
const PHONE_LINK = `${COMMONNOTES_ORIGIN}/install?utm_source=phone`;

/** Takes the install link from a phone to a computer, through the phone's
 *  share menu or, in a browser without one, the clipboard. `button` names the
 *  place it sits in, for the count of its clicks.
 *  `variant` and `size` are the button's. */
export function SendToComputer({ button, variant = "secondary", size }: { button: GetExtensionButton } & Pick<ComponentProps<typeof Button>, "variant" | "size">) {
  const [status, setStatus] = useState<"copied" | "failed" | null>(null);
  const send = async () => {
    trackGetExtensionClick(button);
    try {
      if (navigator.share) {
        await navigator.share({ title: "Common Notes browser extension", url: PHONE_LINK });
      } else {
        await navigator.clipboard.writeText(PHONE_LINK);
        setStatus("copied");
      }
    } catch (err) {
      // Closing the share menu without picking anything also lands here.
      if (!(err instanceof DOMException && err.name === "AbortError")) setStatus("failed");
    }
  };
  return (
    <>
      <Button variant={variant} size={size} onClick={() => void send()}>
        Send the link to my computer
      </Button>
      {status && (
        <p role="status" className="mt-2 text-sm text-fg-muted">
          {status === "copied" ? "Link copied. Paste it into a message to yourself." : "On your computer, open commonnotes.net/install."}
        </p>
      )}
    </>
  );
}
