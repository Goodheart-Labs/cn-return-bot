import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { cnPreset } from "./tailwind.preset";

/* The shared Tailwind preset replaces Tailwind's own colours, corner radii,
 * shadows, text sizes and fonts with the design tokens. A class that names one
 * of Tailwind's own values, such as `bg-blue-600`, `rounded-lg` or a bare
 * `shadow`, therefore produces no CSS at all, and nothing else would notice.
 * This test reads every string in the Common Notes frontend and fails on such
 * a class. */

const SRC = path.resolve(import.meta.dir, "..");
const UI_DIRS = [
  "everything-ui",
  "everything-features",
  "everything-web/src",
  "everything-extension/components",
  "everything-extension/entrypoints",
  "everything-extension/utils",
];

const TAILWIND_PALETTE = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const COLOUR_UTILITY = "text|bg|border(?:-[xytrblse])?|ring|ring-offset|fill|stroke|from|via|to|divide|outline|decoration|placeholder|accent|caret";
const PALETTE_COLOUR = new RegExp(`^(?:${COLOUR_UTILITY})-(?:${TAILWIND_PALETTE})-\\d{2,3}$`);
const RADIUS = /^rounded(?:-(?:t|b|l|r|s|e|tl|tr|bl|br|ss|se|es|ee))?(?:-(.+))?$/;
const SHADOW = /^shadow(?:-(.+))?$/;
const TEXT_SIZE = /^text-(\dxl|xs|sm|base|lg|xl|2xs|display)$/;
const FONT_FAMILY = /^font-(sans|serif|mono|title)$/;

const radii = new Set(Object.keys(cnPreset.theme.borderRadius));
const shadows = new Set(Object.keys(cnPreset.theme.boxShadow));
const textSizes = new Set(Object.keys(cnPreset.theme.fontSize));
const fonts = new Set(Object.keys(cnPreset.theme.fontFamily));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "node_modules" || name.startsWith(".") ? [] : sourceFiles(full);
    // The preset's own comments name the classes it removes.
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== "tailwind.preset.ts" ? [full] : [];
  });
}

/** The utility a class token applies, without its variants (`hover:`,
 *  `dark:`, `xl:`), its `!` and its opacity (`/50`). */
function utilityOf(token: string): string {
  const withoutVariants = token.slice(token.lastIndexOf(":") + 1);
  return withoutVariants.replace(/^!/, "").replace(/\/\d+$/, "");
}

/** Why the class draws nothing, or null when it is fine. Arbitrary values in
 *  square brackets are always fine here. */
function deadReason(utility: string): string | null {
  if (utility.includes("[")) return null;
  if (PALETTE_COLOUR.test(utility)) return "Tailwind's own colours are not in the preset; use a semantic colour such as text-fg-muted";
  const radius = RADIUS.exec(utility);
  if (radius && !radii.has(radius[1] ?? "")) return `the radii are ${[...radii].join(", ")}`;
  const shadow = SHADOW.exec(utility);
  if (shadow && !shadows.has(shadow[1] ?? "")) return `the shadows are ${[...shadows].join(", ")}`;
  const size = TEXT_SIZE.exec(utility);
  if (size && !textSizes.has(size[1]!)) return `the text sizes are ${[...textSizes].join(", ")}`;
  const font = FONT_FAMILY.exec(utility);
  if (font && !fonts.has(font[1]!)) return `the fonts are ${[...fonts].join(", ")}`;
  return null;
}

/** Every string literal that looks like a list of classes: lower-case tokens
 *  without sentence punctuation, at least one of them hyphenated. */
function classStrings(source: string): string[] {
  const literals = source.match(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g) ?? [];
  return literals
    .map((literal) => literal.slice(1, -1))
    .filter((text) => /^[a-z0-9:!\-[\]/.()_%&>*=@~#, \n]+$/.test(text) && /\b[a-z]+-[a-z0-9]/.test(text));
}

describe("Tailwind classes the design-system preset removed", () => {
  test("no source file uses one", () => {
    const problems = UI_DIRS.flatMap((dir) => sourceFiles(path.join(SRC, dir))).flatMap((file) =>
      classStrings(readFileSync(file, "utf8")).flatMap((text) =>
        text.split(/\s+/).flatMap((token) => {
          const reason = deadReason(utilityOf(token));
          return reason ? [`${path.relative(SRC, file)}: "${token}" draws nothing, because ${reason}`] : [];
        }),
      ),
    );
    expect(problems).toEqual([]);
  });

  test("the check catches what it should", () => {
    expect(deadReason("bg-blue-600")).not.toBeNull();
    expect(deadReason("rounded-lg")).not.toBeNull();
    expect(deadReason("rounded")).not.toBeNull();
    expect(deadReason("shadow")).not.toBeNull();
    expect(deadReason("text-5xl")).not.toBeNull();
    expect(deadReason(utilityOf("dark:hover:border-gray-200/50"))).not.toBeNull();
    expect(deadReason("rounded-card")).toBeNull();
    expect(deadReason("rounded-t-control")).toBeNull();
    expect(deadReason("shadow-floating")).toBeNull();
    expect(deadReason("text-fg-muted")).toBeNull();
    expect(deadReason("text-sm")).toBeNull();
    expect(deadReason("rounded-[4px]")).toBeNull();
  });
});
