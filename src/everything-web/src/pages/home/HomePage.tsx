import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@cn/ui/Button";
import { cardVariants } from "@cn/ui/Card";
import { cn } from "@cn/ui/cn";
import { focusRing } from "@cn/ui/focusRing";
import { NextIcon, PreviousIcon } from "@cn/ui/icons";
import { PHONE_QUERY, useMediaQuery } from "@cn/ui/useMediaQuery";
import { RouteLink } from "../../components/RouteLink";
import { BrowserLogo, StoreButton } from "../../components/StoreButton";
import { extensionInstalled, isListed, trackGetExtensionClick } from "../../lib/extensionStores";
import { installPath, type InstallPath } from "../../lib/installPath";
import { NOTES, type Route } from "../../lib/routing";
import { HEADLINE, PHONE_SCREENSHOTS, PITCH, SCREENSHOTS, scrollToInstall } from "./content";
import { PhoneInstall } from "./PhoneInstall";
import { SafariWaitlist } from "./SafariWaitlist";
import { useCarousel } from "./useCarousel";
import { useInstallTabs } from "./useInstallTabs";
import { useReachedInstall } from "./useReachedInstall";

/* The homepage, laid out as Jim sketched it: one centered column with the
 * headline and the download button, the screenshots, what Common Notes is,
 * and the install section. */

function Screenshots() {
  // A phone's screenshots are large enough to read, which takes longer than a
  // slide lasts, so there they wait for a swipe.
  const phone = useMediaQuery(PHONE_QUERY);
  const shots = phone ? PHONE_SCREENSHOTS : SCREENSHOTS;
  // The other screenshots wait for the first one, so that a slow connection
  // spends all it has on the one the reader sees. The slides wait for it too.
  const [firstLoaded, setFirstLoaded] = useState(false);
  const { index, strip, step, go, held, holdProps, swipeProps } = useCarousel(shots.length, !phone && firstLoaded);
  return (
    <section aria-roledescription="carousel" aria-label="Screenshots of the extension" className="mx-auto mt-8 w-full max-w-5xl sm:mt-14" {...holdProps}>
      <div className="group relative overflow-hidden rounded-card border border-line bg-inverse shadow-floating">
        {/* The browser keeps scrolling up and down and zooming, but not its own
            sideways swipe, which would leave the page. */}
        <div className="relative aspect-[5/8] touch-pan-y touch-pinch-zoom sm:aspect-[16/10]" {...swipeProps}>
          {strip.map(({ key, index: i, offset }) => (
            <div
              key={key}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${shots.length}`}
              aria-hidden={offset !== 0}
              className="absolute inset-0 transition-transform duration-500 ease-out motion-reduce:transition-none"
              style={{ transform: `translateX(${offset * 100}%)` }}
            >
              {(offset === 0 || firstLoaded) && (
                <img src={shots[i]!.src} alt={shots[i]!.alt} onLoad={() => setFirstLoaded(true)} onError={() => setFirstLoaded(true)} className="block h-full w-full object-cover object-top" />
              )}
            </div>
          ))}
        </div>
        {[
          { label: "Previous screenshot", steps: -1, Icon: PreviousIcon, side: "left-4" },
          { label: "Next screenshot", steps: 1, Icon: NextIcon, side: "right-4" },
        ].map(({ label, steps, Icon, side }) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            onClick={() => step(steps)}
            className={cn(
              "absolute top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-surface text-fg opacity-0 shadow-raised transition-opacity focus-visible:opacity-100 group-hover:opacity-100 sm:grid",
              focusRing,
              side,
            )}
          >
            <Icon size={20} aria-hidden="true" />
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-col items-center gap-3">
        <p className="text-sm text-fg-muted" aria-live={held ? "polite" : "off"}>
          {shots[index]!.caption}
        </p>
        <div className="flex">
          {shots.map((shot, i) => (
            <button
              key={shot.src}
              type="button"
              aria-label={`Show screenshot ${i + 1}`}
              aria-current={i === index}
              onClick={() => go(i)}
              // The button is a 32 pixel target around the small dot drawn inside it.
              className={cn("group grid h-8 min-w-8 place-items-center rounded-full", focusRing)}
            >
              <span className="h-2 w-2 rounded-full bg-line-strong transition-[width,background-color] duration-300 group-aria-[current=true]:w-6 group-aria-[current=true]:bg-primary" />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/** A tab per browser, for a computer. */
function BrowserTabs() {
  const { browsers, browser, tabListProps, tabProps, panelProps } = useInstallTabs();
  return (
    <>
      <div {...tabListProps} className="grid auto-cols-fr grid-flow-col border-b border-line">
        {browsers.map((b, i) => (
          <button
            key={b.id}
            {...tabProps(i)}
            className={cn("relative flex flex-col items-center gap-1.5 px-2 py-3 text-base font-medium text-fg-secondary hover:bg-surface-hover hover:text-fg aria-selected:text-fg aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:bottom-0 aria-selected:after:h-0.5 aria-selected:after:bg-primary focus-visible:ring-inset [&+&]:border-l [&+&]:border-line", focusRing)}
          >
            <BrowserLogo browser={b} size={28} />
            {b.name}
          </button>
        ))}
      </div>
      <div {...panelProps} className="flex justify-center px-6 py-10 text-center">
        {isListed(browser) ? (
          <StoreButton browser={browser}>Go to {browser.store.name}</StoreButton>
        ) : (
          <SafariWaitlist intro="The Safari version is coming soon." />
        )}
      </div>
    </>
  );
}

function Install({ path }: { path: InstallPath }) {
  return (
    <section id="install" aria-labelledby="install-title" className="scroll-mt-20 py-12 sm:py-20">
      <h2 id="install-title" className="text-center font-title text-2xl font-bold text-fg sm:text-3xl">
        Install the extension
      </h2>
      <div className={cn(cardVariants(), "mx-auto mt-6 max-w-2xl overflow-hidden sm:mt-8")}>
        {path === "pickBrowser" ? <BrowserTabs /> : <PhoneInstall path={path} />}
      </div>
    </section>
  );
}

/** The homepage's main buttons. A reader who has the extension, or whose phone
 *  cannot have it yet, is sent to the notes first. On a phone they stay at the
 *  bottom of the screen, where a thumb reaches them, until the install section
 *  comes into view. */
function MainButtons({ path, navigate }: { path: InstallPath; navigate: (route: Route) => void }) {
  const installed = extensionInstalled();
  const notesFirst = installed || path === "safariWaitlist" || path === "otherDevice";
  const reachedInstall = useReachedInstall();
  const fill = "whitespace-nowrap max-sm:flex-auto max-sm:px-2";
  return (
    <div
      className={cn(
        "flex gap-3 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-10 max-sm:flex-row-reverse max-sm:border-t max-sm:border-line max-sm:bg-surface max-sm:px-4 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:pt-3 sm:mt-8 sm:justify-center",
        reachedInstall && "max-sm:hidden",
      )}
    >
      {notesFirst && (
        <RouteLink to={NOTES} navigate={navigate} className={cn(buttonVariants({ size: "lg" }), fill)}>
          Read the notes
        </RouteLink>
      )}
      {!installed && (
        <Button
          size="lg"
          variant={notesFirst ? "secondary" : "primary"}
          className={fill}
          onClick={() => {
            trackGetExtensionClick("home");
            scrollToInstall();
          }}
        >
          Get the extension
        </Button>
      )}
    </div>
  );
}

export function HomePage({ showInstall, navigate }: { showInstall: boolean; navigate: (route: Route) => void }) {
  const [path] = useState(installPath);
  useEffect(() => {
    if (showInstall) scrollToInstall();
  }, [showInstall]);

  return (
    <div className="bg-surface px-4 md:px-8">
      <section className="pt-10 text-center sm:pt-16 md:pt-24">
        <h1 className="mx-auto max-w-4xl font-title text-display font-bold tracking-tight text-fg text-balance">{HEADLINE}</h1>
        <MainButtons path={path} navigate={navigate} />
        <Screenshots />
      </section>

      <section className="mx-auto max-w-[62ch] space-y-4 pt-20 text-left font-serif text-xl leading-relaxed text-fg-secondary sm:text-justify sm:hyphens-auto">
        {PITCH.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </section>

      <Install path={path} />

      {/* The "Impressum" heading returns once its legal details are in. */}
      <footer className="border-t border-line py-10 text-center text-sm text-fg-muted">
        <p>
          Common Notes is an alpha project by{" "}
          <a href="https://goodheartlabs.com" className={buttonVariants({ variant: "link" })}>
            Goodheart Labs
          </a>
          .
        </p>
        <p className="mt-3 flex justify-center gap-5">
          <a href="/privacy/" className="underline-offset-4 hover:text-fg hover:underline">
            Privacy
          </a>
          <a href="/terms/" className="underline-offset-4 hover:text-fg hover:underline">
            Terms
          </a>
        </p>
      </footer>
    </div>
  );
}
