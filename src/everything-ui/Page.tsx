import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn";

/** The frame of a page's content below the header: centred, with the same
 *  side and top spacing everywhere. There are three widths, so a page title
 *  starts at one of only a few places. A `form` page holds one narrow column.
 *  A `feed` page is one column as wide as a note card, such as a ranked list.
 *  A `content` page holds grids, charts and tables. A `full` page uses the
 *  whole window, because its note cards lay out their own columns; its header
 *  still lines up with the cards (`max-w-feed`). A page with a sidebar has its
 *  own frame (SidebarLayout). */
export const pageVariants = cva("mx-auto w-full px-4 py-8 md:px-8", {
  variants: { width: { form: "max-w-xl", feed: "max-w-feed", content: "max-w-5xl", full: "" } },
  defaultVariants: { width: "content" },
});

export function Page({ width, className, ...props }: ComponentProps<"main"> & VariantProps<typeof pageVariants>) {
  return <main className={cn(pageVariants({ width }), className)} {...props} />;
}
