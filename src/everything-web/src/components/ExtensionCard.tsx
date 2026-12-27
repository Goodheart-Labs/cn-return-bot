import { useState } from "react";
import { COMMONNOTES_ORIGIN } from "@cn/core/pageUrls";
import { Button } from "@cn/ui/Button";
import { canInstallExtensions, extensionInstalled, trackGetExtensionClick } from "../lib/extensionStores";

/** The install page, tagged so a visit from this link can be counted. */
const PHONE_LINK = `${COMMONNOTES_ORIGIN}/install?utm_source=phone`;

/** Takes the install link from a phone to a computer, through the phone's
 *  share menu or, in a browser without one, the clipboard. */
function SendToComputer() {
  const [status, setStatus] = useState<"copied" | "failed" | null>(null);
  const send = async () => {
    trackGetExtensionClick("phone");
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
      <Button variant="secondary" onClick={() => void send()}>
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

/** Tells a phone reader that the extension exists, below the first note of a
 *  project, which is where links from X and from creators lead. A phone cannot
 *  install it, and no other part of the page mentions it there, so the card
 *  sends the install link to a computer. A computer, which has the header's
 *  button, sees nothing, and neither does a reader who has the extension. */
export function ExtensionCard() {
  const [onComputer] = useState(canInstallExtensions);
  if (onComputer || extensionInstalled()) return null;
  return (
    <div className="mx-auto max-w-feed rounded-card border border-line bg-surface p-4">
      <p className="mb-3 text-base text-fg-secondary">Our browser extension shows notes like this one next to the text as you read. It runs on a computer.</p>
      <SendToComputer />
    </div>
  );
}
