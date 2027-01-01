import { useState } from "react";
import { buttonVariants } from "@cn/ui/Button";
import { extensionInstalled, trackGetExtensionClick } from "../lib/extensionStores";
import { canGetExtension, installPath } from "../lib/installPath";
import { INSTALL, type Route } from "../lib/routing";
import { RouteLink } from "./RouteLink";
import { SendToComputer } from "./SendToComputer";

/** Tells a phone reader that the extension exists, below the first note of a
 *  project, which is where links from X and from creators lead. No other part
 *  of the page mentions it there. A phone whose browser can have the extension
 *  gets a button to the install section, and any other phone sends the install
 *  link to a computer. A computer, which has the header's button, sees
 *  nothing, and neither does a reader who has the extension. */
export function ExtensionCard({ navigate }: { navigate: (route: Route) => void }) {
  const [path] = useState(installPath);
  if (path === "pickBrowser" || extensionInstalled()) return null;
  const runsHere = canGetExtension();
  return (
    <div className="mx-auto max-w-feed rounded-card border border-line bg-surface p-4">
      <p className="mb-3 text-base text-fg-secondary">
        Our browser extension shows notes like this one next to the text as you read.{!runsHere && " It runs on a computer."}
      </p>
      {runsHere ? (
        <RouteLink
          to={INSTALL}
          navigate={(next) => {
            trackGetExtensionClick("phone_install");
            navigate(next);
          }}
          className={buttonVariants({ variant: "secondary" })}
        >
          Get the extension
        </RouteLink>
      ) : (
        <SendToComputer button="phone" />
      )}
    </div>
  );
}
