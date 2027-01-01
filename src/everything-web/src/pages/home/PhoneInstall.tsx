import { useState, type ReactNode } from "react";
import { buttonVariants } from "@cn/ui/Button";
import { cn } from "@cn/ui/cn";
import { IconButton } from "@cn/ui/IconButton";
import { CheckIcon, CopyIcon, GooglePlayIcon } from "@cn/ui/icons";
import { SendToComputer } from "../../components/SendToComputer";
import { BrowserLogo, StoreButton } from "../../components/StoreButton";
import { browserById, isListed, type Browser, type BrowserId } from "../../lib/extensionStores";
import type { InstallPath } from "../../lib/installPath";
import { readerBrowser } from "../../lib/readerBrowser";
import { SafariWaitlist } from "./SafariWaitlist";

/** The address of Brave's switch for extensions, in two parts that a narrow
 *  screen may put on two lines. A web page may not link to it. */
const BRAVE_SWITCH = ["brave://flags/", "#brave-android-extensions"] as const;

/** The Android browsers a reader can switch to, on Google Play. */
const ON_GOOGLE_PLAY = [
  { name: "Firefox", url: "https://play.google.com/store/apps/details?id=org.mozilla.firefox" },
  { name: "Vivaldi", url: "https://play.google.com/store/apps/details?id=com.vivaldi.browser" },
] as const;

/** The top of the card: the browser the reader is in, so they see that what
 *  follows is meant for it. */
function CardTop({ browser, children }: { browser: Browser; children: ReactNode }) {
  return (
    <p className="flex items-center justify-center gap-3 border-b border-line px-5 py-4 text-base font-medium text-fg">
      <BrowserLogo browser={browser} size={28} />
      {children}
    </p>
  );
}

function CardPart({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("flex flex-col items-center gap-4 px-5 py-8 text-center text-base text-fg-secondary [&+&]:border-t [&+&]:border-line", className)}>{children}</div>;
}

const StoreLink = ({ browser }: { browser: Browser }) => isListed(browser) && <StoreButton browser={browser}>Go to {browser.store.name}</StoreButton>;

/** An Android browser that takes extensions. One that does not say its name is
 *  most likely Vivaldi, and a few small browsers can do the same. */
function StoreInstall({ own }: { own: Browser | null }) {
  const browser = own ?? browserById("vivaldi");
  return (
    <>
      <CardTop browser={browser}>{own ? `${own.name} on Android` : "Vivaldi and similar browsers"}</CardTop>
      <CardPart>
        <StoreLink browser={browser} />
      </CardPart>
    </>
  );
}

function BraveInstall() {
  const brave = browserById("brave");
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(BRAVE_SWITCH.join("")).then(() => setCopied(true), () => {});
  return (
    <>
      <CardTop browser={brave}>Brave on Android</CardTop>
      <CardPart className="items-stretch text-left">
        <p>
          Extensions are still an <strong className="font-semibold text-fg">experimental feature</strong> in Brave on Android, so some things may not work.
          You need to turn them on first:
        </p>
        <ol className="list-decimal space-y-3 pl-5">
          <li>
            Copy this address and open it in a new tab:
            <span className="mt-2 flex items-center justify-between gap-2 rounded-control border border-line-strong py-1 pl-3 pr-1">
              <code className="select-all text-sm text-fg">
                {BRAVE_SWITCH[0]}
                <wbr />
                {BRAVE_SWITCH[1]}
              </code>
              <IconButton label={copied ? "Copied" : "Copy the address"} onClick={() => void copy()} className="h-11 w-11 text-fg">
                {copied ? <CheckIcon size={20} /> : <CopyIcon size={20} />}
              </IconButton>
            </span>
          </li>
          <li>Under "Brave extension support", choose "Enabled". Then tap "Relaunch".</li>
          <li>Come back here and add the extension:</li>
        </ol>
        <StoreLink browser={brave} />
      </CardPart>
      <CardPart>
        <p className="text-balance">Don't want to turn on an experimental feature? You can use the extension on a computer.</p>
        <SendToComputer button="home_phone" size="lg" />
      </CardPart>
    </>
  );
}

/** Every browser on an iPhone or iPad waits for the Safari version. */
function SafariInstall({ own }: { own: Browser | null }) {
  const device = /iPhone|iPod/.test(navigator.userAgent) ? "iPhone" : "iPad";
  return (
    <>
      {own && <CardTop browser={own}>{`${own.name} on ${device}`}</CardTop>}
      <CardPart>
        <SafariWaitlist intro={`The extension isn't on iPhone or iPad yet.${own?.id === "safari" ? "" : " Once it is, you'll need Safari to use it."}`} />
      </CardPart>
      <CardPart>
        <SendToComputer button="home_phone" size="lg" />
      </CardPart>
    </>
  );
}

/** One way to get the extension elsewhere: the browsers that have it, where
 *  they run, and the button that leads there. */
function Elsewhere({ browsers, where, hint, children }: { browsers: BrowserId[]; where: string; hint?: string; children: ReactNode }) {
  return (
    <CardPart>
      <span className="flex gap-3">
        {browsers.map((id) => (
          <BrowserLogo key={id} browser={browserById(id)} size={32} />
        ))}
      </span>
      <div className="space-y-1">
        <p className="text-balance font-medium text-fg">{where}</p>
        {hint && <p className="text-balance">{hint}</p>}
      </div>
      {children}
    </CardPart>
  );
}

function OtherDeviceInstall({ own }: { own: Browser | null }) {
  return (
    <>
      {own && <CardTop browser={own}>{`${own.name} on Android`}</CardTop>}
      <CardPart className="py-5">
        <p className="text-balance">
          {own?.id === "brave"
            ? "Extensions need Brave 1.102 or newer. Try updating Brave, or use one of these:"
            : "The extension doesn't work in this browser. You can use it in these:"}
        </p>
      </CardPart>
      <Elsewhere browsers={["chrome", "firefox", "edge"]} where="Chrome, Firefox or Edge on a computer">
        <SendToComputer button="home_phone" variant="primary" size="lg" />
      </Elsewhere>
      <Elsewhere browsers={["firefox", "vivaldi"]} where="Firefox or Vivaldi on Android" hint="Install one, then open commonnotes.net in it.">
        <div className="flex flex-wrap justify-center gap-3">
          {ON_GOOGLE_PLAY.map(({ name, url }) => (
            <a key={name} href={url} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "gap-2 whitespace-nowrap max-sm:px-3")}>
              <GooglePlayIcon size={20} aria-hidden="true" />
              Get {name}
            </a>
          ))}
        </div>
      </Elsewhere>
    </>
  );
}

/** What the install section shows on a phone or tablet: the way this phone's
 *  browser gets the extension, or the way to a browser that can have it. */
export function PhoneInstall({ path }: { path: Exclude<InstallPath, "pickBrowser"> }) {
  const [id] = useState(readerBrowser);
  const own = id && browserById(id);
  switch (path) {
    case "store":
      return <StoreInstall own={own} />;
    case "brave":
      return <BraveInstall />;
    case "safariWaitlist":
      return <SafariInstall own={own} />;
    case "otherDevice":
      return <OtherDeviceInstall own={own} />;
  }
}
