---
name: Common Notes
description: Community Notes for podcasts, newsletters, videos and the wider web, shown inside the page you are already reading.
colors:
  canvas: "#f9fafb"
  surface: "#ffffff"
  surface-muted: "#f9fafb"
  surface-hover: "#f3f4f6"
  fg: "#111827"
  fg-secondary: "#4b5563"
  fg-muted: "#646b76"
  fg-subtle: "#9ca3af"
  line: "#e5e7eb"
  line-strong: "#d1d5db"
  line-input: "#868d98"
  primary: "#2563eb"
  primary-hover: "#1d4ed8"
  on-primary: "#ffffff"
  link: "#2563eb"
  focus: "#3b82f6"
  tint: "#eff6ff"
  tint-line: "#dbeafe"
  note-mark: "rgb(96 165 250 / 0.18)"
  highlighter: "#fef3c7"
  highlighter-line: "#fbbf24"
  inverse: "#111827"
  on-inverse: "#f9fafb"
  positive: "#15803d"
  positive-soft: "#f0fdf4"
  positive-selected: "#dcfce7"
  positive-selected-fg: "#166534"
  positive-line: "#86efac"
  positive-solid: "#22c55e"
  caution: "#b45309"
  caution-soft: "#fffbeb"
  caution-selected: "#fef3c7"
  caution-selected-fg: "#92400e"
  caution-line: "#fcd34d"
  caution-solid: "#f59e0b"
  negative: "#dc2626"
  negative-soft: "#fef2f2"
  negative-selected: "#fee2e2"
  negative-selected-fg: "#991b1b"
  negative-line: "#fca5a5"
  negative-solid: "#ef4444"
  pending-solid: "#3b82f6"
  series-1: "#2563eb"
  series-2: "#60a5fa"
  series-3: "#bfdbfe"
  category-1: "#2563eb"
  category-2: "#8b5cf6"
  category-3: "#0d9488"
  category-4: "#ec4899"
typography:
  display:
    fontFamily: "SF Pro Display, -apple-system-headline, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "clamp(2.5rem, 1.6rem + 3.6vw, 4.25rem)"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "SF Pro Display, -apple-system-headline, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: "2.75rem"
  title:
    fontFamily: "SF Pro Display, -apple-system-headline, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: "1.75rem"
  body:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "1.5rem"
  body-compact:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  label:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: "1.25rem"
  prose-title:
    fontFamily: "SF Pro Display, -apple-system-headline, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "clamp(2rem, 1.5rem + 2vw, 2.75rem)"
    fontWeight: 700
    lineHeight: 1.12
    letterSpacing: "-0.015em"
  prose-body:
    fontFamily: "Spectral, Georgia, Times New Roman, serif"
    fontSize: "1.1875rem"
    fontWeight: 400
    lineHeight: 1.8
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.875em"
rounded:
  small: "4px"
  control: "8px"
  card: "8px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
  feed-column: "40rem"
  content-column: "64rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.body-compact}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-primary-large:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: "10px 20px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.fg}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-hover}"
  button-link:
    textColor: "{colors.link}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    typography: "{typography.body-compact}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "16px"
  rating-pill-yes:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.positive}"
    rounded: "{rounded.control}"
    height: "24px"
  rating-pill-yes-selected:
    backgroundColor: "{colors.positive-selected}"
    textColor: "{colors.positive-selected-fg}"
  rating-panel:
    backgroundColor: "{colors.surface-muted}"
    rounded: "{rounded.card}"
    padding: "12px 16px"
  query-pill:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.full}"
    height: "32px"
    padding: "0 12px"
  segmented-control:
    backgroundColor: "{colors.surface-muted}"
    rounded: "{rounded.control}"
    padding: "2px"
  segmented-control-selected:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
---

# Design System: Common Notes

## Overview

Most readers meet a Common Note inside a Substack post, a LessWrong essay or a YouTube video, so the design's first job is to sit on someone else's page without shouting over it. It borrows the manners of that page: Substack's system typeface, its 8px corners, its hairline borders. It adds one clear voice: a blue for things you can do, and green, amber and red only for how readers rated a note. The website and the extension's own pages use the same language, so a note looks the same wherever it is opened.

The system is calm, plain and dense enough to read in passing. Surfaces are flat, separated by thin grey lines rather than shadows. Only things that float above the page, such as popovers, menus, modals and the note card over a video, cast a shadow. Text is near-black on white or very light grey, and every grey has been checked for contrast against the surfaces it sits on. Every colour is a token in `src/everything-ui/tokens.css`. Dark mode swaps the token values and nothing else, so components never need a dark variant.

Two type scales run side by side. The extension's cards inside other sites use a compact scale. The website and the extension's own tab pages read one step larger. Long articles in the minisite reader switch to a serif reading scale like Substack's post body. The note itself follows X's Community Notes layout: no box around it, the text, its sources, a quiet status line with a coloured dot, and one softly filled panel that asks "Is this note helpful?". Common Notes must still never look affiliated with X.

**Key Characteristics:**
- System typeface for interface text; Apple's display face at bold weight for titles; Spectral for long reading passages.
- One action colour (blue 600). Green, amber and red appear only as rating and status colours.
- Flat surfaces with hairline borders; shadows only on floating layers.
- 8px corners on cards, fields and buttons; full circles only for true circles and filter pills.
- Every value is a semantic token; dark mode is a token swap.
- Content columns of only a few widths, so page titles start in only a few places.

## Colors

A cool grey scale with a single saturated blue, plus three rating tones that keep their meaning everywhere.

### Primary
- **Common Blue** (#2563eb, dark mode the same fill, links #60a5fa): the fill of the one main action of a view (`primary`), every link and text action (`link`), and the selected state of the neutral rating pills. Hover deepens to **Deep Common Blue** (#1d4ed8).
- **Focus Blue** (#3b82f6, dark #60a5fa): the 2px keyboard focus ring on every control, and the dot of a note that still needs ratings (`pending-solid`).
- **Margin Tint** (#eff6ff with a #dbeafe border; dark a 50% navy #172554 with #1e3a8a): the background of a note box, the donation notice and a reader's own highlighted entry. It is the system's only coloured surface.
- **Note Mark** (blue 400 at 18% opacity): the translucent tint behind words in an article that a note is about. Overlapping notes darken it, which shows where several notes meet.

### Secondary: the rating tones
Each tone has six steps: a text colour, a soft hover fill, a selected fill with its own text and border colour, and a solid fill for dots and chart marks.
- **Helpful Green** (text #15803d, solid #22c55e, selected #dcfce7 on #166534): Helpful ratings, the "Yes" pill, success messages.
- **Somewhat Amber** (text #b45309, solid #f59e0b, selected #fef3c7 on #92400e): Somewhat helpful ratings, warnings, admin-only labels.
- **Not-helpful Red** (text #dc2626, solid #ef4444, selected #fee2e2 on #991b1b): Not helpful ratings, errors, destructive actions such as a confirmed Delete.

### Tertiary: chart colours
- **Series Blues** (#2563eb, #60a5fa, #bfdbfe): three steps of one blue for the parts of one whole, strongest first, such as who wrote the notes rated helpful.
- **Category Hues** (blue #2563eb, violet #8b5cf6, teal #0d9488, pink #ec4899; lighter 400 steps in dark mode): categories with no order and no meaning, such as browsers or charities.
- **Highlighter Yellow** (#fef3c7 with a #fbbf24 edge): words a reader marked as a key point or a forecast, so they read apart from note quotes.

### Neutral
- **Page Grey** (#f9fafb, dark #030712): `canvas`, the page behind everything.
- **Paper White** (#ffffff, dark #111827): `surface`, cards, popovers, modals and the site header.
- **Recess Grey** (#f9fafb, dark #1f2937 at 40%): `surface-muted`, quoted material, the rating panel and other recessed areas inside a card.
- **Hover Grey** (#f3f4f6, dark #1f2937): `surface-hover`, the fill of a quiet control under the pointer.
- **Ink** (#111827, dark #f3f4f6): `fg`, body text and headings.
- **Graphite** (#4b5563, dark #d1d5db): `fg-secondary`, labels, questions, menu entries.
- **Caption Grey** (#646b76, dark #9ca3af): `fg-muted`, captions, metadata, help text and placeholders. It is the lightest grey that reaches 4.5 to 1 on every light surface, including the blue tint.
- **Whisper Grey** (#9ca3af, dark #6b7280): `fg-subtle`, section labels and idle icons only, never text a reader must read.
- **Hairline** (#e5e7eb, dark #374151): `line`, borders and dividers. **Strong Hairline** (#d1d5db): outlined buttons and pills. **Field Edge** (#868d98): text fields, the lightest grey that reaches 3 to 1 against white.

### Named Rules
**The Green Means Helpful Rule.** The rating tones carry meaning and nothing else. A chart that needs a colour for a browser, a charity or an arm of a test takes a Category Hue, never a rating tone.

**The One Blue Rule.** Blue is the only colour that says "you can act here". Nothing decorative is blue, and no second accent colour exists.

**The Token Only Rule.** Components name semantic tokens (`text-fg-muted`, `bg-surface`), never a raw colour. Tailwind's own palette is removed from the preset, and `src/everything-ui/presetClasses.test.ts` fails on any class that names it. The one exception is what the extension draws directly into a host page's DOM (markers, scrubber pins, the passage tint), where the tokens cannot reach; `markerPalette.ts` copies their values by hand.

## Typography

**Display Font:** SF Pro Display at bold weight (with the system UI face as fallback)
**Body Font:** the system UI face (`system-ui`, -apple-system, Segoe UI, Roboto)
**Reading Font:** Spectral (with Georgia as fallback)
**Mono Font:** ui-monospace (with Menlo and Consolas)

**Character:** Substack's own pairing. The interface reads as the reader's operating system, the titles as Apple's display face, and long passages as a quiet book serif. X's "TwitterChirp" is deliberately left out of every stack.

### Hierarchy
The website and the extension's tab pages use the reading scale below. The extension's cards inside other sites use the compact scale in brackets.
- **Display** (700, clamp(2.5rem, 1.6rem + 3.6vw, 4.25rem), line-height 1.05, tight tracking): the one headline at the top of the homepage.
- **Headline** (700, 2.25rem [2rem], 2.75rem [2.5rem]): the one title of a page (`PageTitle`).
- **Title** (700, 1.25rem, 1.75rem): section titles inside a page (`SectionTitle`), card sub-headings at 600 weight.
- **Body** (400, 1rem [0.875rem], 1.5rem [1.25rem]): almost all interface text, including note text. `text-sm` is by far the most used size.
- **Label** (600, 0.875rem [0.75rem]): section labels in sentence case (`eyebrowVariants`), rating pills, status lines. Never uppercase.
- **Reading title** (700, clamp(2rem, 1.5rem + 2vw, 2.75rem), line-height 1.12): the title of an article in the minisite reader.
- **Reading body** (400, Spectral 1.1875rem, line-height 1.8; 1.125rem and 1.75 on phones): article text in the reader, about 75 characters a line in the 40rem column.

### Named Rules
**The Two Scales Rule.** Text sizes are tokens, and one class on `<html>` (`.cn-reading-scale`) moves the whole website one step larger. A component never picks a different pixel size for the website and the extension; it picks a token.

**The Sentence Case Rule.** Every label, button and heading is in sentence case. No tracked capitals, no eyebrows above headlines.

## Layout

Spacing follows Tailwind's 4px scale: 4, 8, 12, 16, 24 and 32px do almost all the work, with 40px and more only between page sections. Every page sits in the `Page` frame (`src/everything-ui/Page.tsx`): centred, 16px side padding on phones and 32px from 768px up, 32px from the header.

Content columns come in a few widths, so a page title starts in only a few places:
- **Feed column** (40rem, `max-w-feed`, the token `--cn-measure-feed`): one note card wide. All notes, Corrections, a creator's feed, the Leaderboard and the article text of the reader. Pages of note cards use the `full` frame and centre their header and lists in this column.
- **Content column** (64rem, `max-w-5xl`): grids, charts and tables. Creators, Minisites, the X notewriter page and the admin dashboard.
- **Form column** (36rem, `max-w-xl`): one narrow form or message.

On wide screens (from 1280px) a note card in a feed gets the post's paragraph on its left and its aside on its right, in a three-column grid whose middle column is the feed column. The X notewriter page left-aligns its note list in a feed column under the full-width chart, so the whole page shares one left edge.

Every list page uses `ListHeader`: the title, with an optional line under it, on the left; the controls that order and narrow the list on the right, the order or sort control first and then Filter; the active filter pills and any multi-level sort row below. Breakpoints are Tailwind's (640, 768, 1024, 1280, 1536px), plus 600 and 900px in the reader, where the margin column of notes appears.

## Elevation & Depth

The system is flat. Depth inside a page comes from tone: a white surface on the grey canvas, a recessed grey panel inside a white card. Shadows mark only layers that float above the page.

### Shadow Vocabulary
- **Raised** (`box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)`): the selected segment of a segmented control, the homepage carousel arrows.
- **Floating** (`box-shadow: 0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)`): popovers, dropdown menus, modals, the note card over a video, the dragged row in the leaderboard editor.

### Named Rules
**The Flat Until It Floats Rule.** A card in the page has a hairline border and no shadow. Only an element that hovers over other content gets the Floating shadow.

## Shapes

Corners follow Substack, which rounds its cards, fields and buttons by 8px. The notes must not look rounder than the page they sit on.
- **Gently rounded** (8px, `rounded-control` and `rounded-card`): cards, buttons, fields, the rating panel, menus, modals.
- **Barely rounded** (4px, `rounded-small`): inline code, checkboxes, chart legend swatches, marked words in an article.
- **Round** (9999px, `rounded-full`): only true circles (markers, avatars, status dots) and the filter and sort pills.

Borders are 1px hairlines. Quotes hang off a 2px rail on the left (`Quote`). A passage with notes in the reader gets a 3px tinted rail.

## Components

### Buttons
Plain and certain: one filled button per view, everything else outlined or text.
- **Shape:** gently rounded (8px).
- **Primary:** Common Blue fill, white text, medium weight, 6px 12px padding at 0.875rem; the large size, for the main action of a whole page, is 10px 20px at 1rem semibold.
- **Hover / Focus:** the fill deepens to #1d4ed8; keyboard focus draws a 2px Focus Blue ring, never after a click. Disabled is 40% opacity.
- **Secondary:** a Strong Hairline outline with Ink text, filling Hover Grey under the pointer.
- **Link, quiet and danger:** text-only, sized by the surrounding text, underlined on hover; link is Common Blue, quiet is Caption Grey, danger is Not-helpful Red.

### Rating pills
The signature control. Yes, Somewhat and No sit in one row, each 24px tall with an icon, 8px corners and a Strong Hairline edge.
- **Colourful palette (default):** the label in its rating tone's text colour; hover fills the tone's soft colour; selected fills the tone's selected colour with its own text and border.
- **Neutral palette (a reader's choice in the extension):** all three in blue, selected fills Common Blue with white text.

### Note
- **Layout:** no box. The note text, its sources as quotes on a rail, then a quiet line with the status on the left (a coloured dot and "Currently rated helpful", "Needs more ratings from readers" or "Currently rated not helpful") and the byline on the right, and below them the rating panel. The status sits under the text because above it readers took "Needs more ratings" for the note's heading.
- **Rating panel:** Recess Grey fill, 8px corners, 12px 16px padding, "Is this note helpful?" on the left and the rating pills on the right.
- **Note box:** where a note needs a container, it takes the Margin Tint with its blue border.

### Cards / Containers
- **Corner Style:** gently rounded (8px).
- **Background:** Paper White on the Page Grey canvas.
- **Shadow Strategy:** none in the page; Floating when it floats (see Elevation).
- **Border:** one Hairline.
- **Internal Padding:** 16px, 24px for settings and forms, 32px for the welcome card.

### Inputs / Fields
- **Style:** Paper White fill, a 1px Field Edge border, 8px corners, 6px 12px padding at 0.875rem, Caption Grey placeholder.
- **Focus:** the 2px Focus Blue ring.
- **Checkboxes and radios:** native controls tinted with the primary blue, which follow dark mode through `color-scheme`.

### Chips and pills
- **Filter and sort pills (`QueryChip`):** 32px tall, fully round, Strong Hairline outline on Paper White, medium weight; a dashed outline for "Sort by" and "Then by".
- **Segmented control:** a Recess Grey track with a 2px inset; the selected option is a Paper White segment with the Raised shadow.

### Navigation
The site header is a Paper White bar, 56px tall from 640px up, with a Hairline under it and sticky at the top. On the left the logo and "Common Notes" (`Brand`) and the links Home, Notes, Minisites, Leaderboard, Corrections and X notewriter in medium Graphite, Ink when current. On the right "Sign in" as a secondary button and "Get the extension" as the primary button. On a phone the links take a second row. The extension's popup, settings and welcome pages open with the same `Brand`.

### Article reader (minisites)
A serif reading column of 40rem, with notes, key points and forecasts as entries in a 21rem margin column on the right from 900px up, and a contents rail on the left on wide screens. A selection toolbar in the inverse colours (Ink fill, light text) offers the reader's actions on selected words.

### The extension on other sites
The extension draws into pages it does not own. It uses the same tokens and components as the website, with three differences.
- **Shadow roots:** every card, popover and overlay mounts through `createOverlayUi` into a shadow root, a separate DOM subtree whose styles the host page cannot touch. The tokens reach it through the `.cn-theme-root` class. The build turns every `rem` into pixels at 16px per rem, because a host page such as YouTube sets its own root font size. These surfaces use the compact scale.
- **The host page's theme:** notes follow the light or dark theme of the page they sit on (`pageTheme.ts`), not the system setting, so a dark Substack gets dark notes. The extension's own pages (popup, settings, welcome) follow the system setting, like the website.
- **Drawn without tokens:** listing badges, scrubber pins and the passage tint live in the host page's own DOM, outside any shadow root. `markerPalette.ts` copies their colours from the tokens by hand, so a change to those tokens must change that file too.

The surfaces:
- **Margin marker:** a 20px circle in Paper White with a Strong Hairline edge and the Raised shadow, 24px into the whitespace right of the article column. It holds the note-stack glyph in the status colour of its best note: green for helpful, blue for needs more ratings, red for not helpful. It grows 10% under the pointer, and an open marker gets the 2px Focus Blue ring.
- **Margin card:** a Floating card, 380px wide, that opens in the margin at its marker's place. It starts with a top bar: the counter ("2 of 3 on this page") on the left and the close button on the right. Then comes the note.
- **Classic badge and popover:** where the margin has less than 300px, the marker sits at the end of the passage instead, and the card opens as a popover over the text, up to 560px wide.
- **Passage tint:** a see-through blue behind the noted words (blue-500 at 16% in light, blue-400 at 25% in dark), and a stronger tint on the claim the reader points at or opened.
- **Video card:** a Floating card over the video that can be dragged and resized, at most 85% of the window's width and 70% of its height. Pins on the scrub bar, in the status colours, mark each claim.
- **Listing badge:** a 26px pill in the marker colours with the note count or a check mark, in a corner of a post's picture. Under the pointer it opens a small Floating card with one sentence.
- **Request progress:** a 32px Paper White circle with the Raised shadow and a spinner, which unfolds into a small card with the check's progress.

## Do's and Don'ts

### Do:
- **Do** take every colour, text size, radius, shadow and font from a token in `tokens.css`, through the Tailwind preset's semantic names.
- **Do** put new pages in the `Page` frame, and their content in the feed (40rem), content (64rem) or form (36rem) column.
- **Do** start every list page with `ListHeader`: title left, order or sort then Filter on the right, active filters below.
- **Do** use `Button`, `Card`, `Input`, `Textarea`, `fieldClass`, `Modal` and `DropdownMenu` from `@cn/ui` instead of styling the element by hand.
- **Do** keep a card flat with a 1px Hairline, and give the Floating shadow only to things that float.
- **Do** use Caption Grey (#646b76) for the faintest text a reader must read, and Whisper Grey only for labels and idle icons.
- **Do** test both themes; dark mode is a token swap, so a raw colour is the usual cause of a dark-mode bug.

### Don't:
- **Don't** use a rating tone for anything but a rating, status or warning; charts take the Category Hues.
- **Don't** name Tailwind's own palette (`bg-blue-600`), radii (`rounded-lg`) or shadows (`shadow-md`). They are removed from the preset and draw nothing, and the guard test fails on them.
- **Don't** add `dark:` variants for colour; the tokens swap by themselves.
- **Don't** round anything more than 8px except true circles and the filter pills; the notes must not look rounder than Substack.
- **Don't** put an em dash in any text a reader sees; use two sentences, a colon or a comma.
- **Don't** use X's TwitterChirp font or X's branding; Common Notes must not look affiliated with X.
- **Don't** add uppercase tracked labels, gradient text or a second accent colour.
