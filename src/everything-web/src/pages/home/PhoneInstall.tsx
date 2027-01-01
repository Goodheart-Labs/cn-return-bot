import { useState } from "react";
import { buttonVariants } from "@cn/ui/Button";
import { IconButton } from "@cn/ui/IconButton";
import { CheckIcon, CopyIcon } from "@cn/ui/icons";
import { SendToComputer } from "../../components/SendToComputer";
import { StoreButton } from "../../components/StoreButton";
import { browserById, isListed } from "../../lib/extensionStores";
import type { InstallPath } from "../../lib/installPath";
import { SafariWaitlist } from "./SafariWaitlist";

/** The address of Brave's switch for extensions, in two parts that a narrow
 *  screen may put on two lines. A web page may not link to it. */
const BRAVE_SWITCH = ["brave://flags/", "#brave-android-extensions"] as const;

const VIVALDI_ON_GOOGLE_PLAY = "https://play.google.com/store/apps/details?id=com.vivaldi.browser";

function ChromeWebStoreButton() {
  const chrome = browserById("chrome");
  return isListed(chrome) && <StoreButton browser={chrome}>Go to {chrome.store.name}</StoreButton>;
}

function BraveSteps() {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(BRAVE_SWITCH.join("")).then(() => setCopied(true), () => {});
  return (
    <div className="space-y-6">
      <div className="space-y-3 text-left text-base text-fg-secondary">
        <p>In Brave, you need to turn on extensions first:</p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Copy this address and open it in a new tab:
            <span className="mt-1 flex items-center gap-1">
              <code className="select-all text-sm text-fg">
                {BRAVE_SWITCH[0]}
                <wbr />
                {BRAVE_SWITCH[1]}
              </code>
              <IconButton label={copied ? "Copied" : "Copy the address"} onClick={() => void copy()} className="h-10 w-10">
                {copied ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
              </IconButton>
            </span>
          </li>
          <li>Choose "Enabled", then tap "Relaunch".</li>
          <li>Come back here and add the extension.</li>
        </ol>
      </div>
      <ChromeWebStoreButton />
    </div>
  );
}

/** What the install section shows on a phone or tablet: the way this phone's
 *  browser gets the extension, or the way to a device that can have it. */
export function PhoneInstall({ path }: { path: Exclude<InstallPath, "pickBrowser"> }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      {path === "chromeWebStore" && <ChromeWebStoreButton />}
      {path === "brave" && <BraveSteps />}
      {path === "safariWaitlist" && (
        <>
          <SafariWaitlist intro="The extension isn't on iPhone or iPad yet." />
          <div className="mt-8 w-full max-w-md border-t border-line pt-8">
            <p className="mb-3 text-balance text-base text-fg-secondary">Have a computer? You can use it there today.</p>
            <SendToComputer button="home_phone" />
          </div>
        </>
      )}
      {path === "otherDevice" && (
        <>
          <p className="mb-5 max-w-[40ch] text-balance text-base text-fg-secondary">
            The extension doesn't run in this browser. On Android, it runs in{" "}
            <a href={VIVALDI_ON_GOOGLE_PLAY} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "link" })}>
              Vivaldi
            </a>
            . On a computer, it runs in Chrome, Firefox and Edge.
          </p>
          <SendToComputer button="home_phone" />
        </>
      )}
    </div>
  );
}
