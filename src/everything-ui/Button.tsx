import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn";
import { focusRing } from "./focusRing";

/** The button styles. `primary` is the one main action of a view, `secondary`
 *  an outlined alternative, `link` a text-only action, `quiet` a
 *  low-emphasis text action and `danger` a text-only action that destroys
 *  something, such as a confirmed Delete. The text-only variants take their size from the
 *  surrounding text. The two boxed variants come in two sizes: `md` for
 *  controls inside the product, and `lg` for the main action of a whole page. A link that should look like a button uses these too:
 *  `<a className={buttonVariants({ variant: "secondary" })}>`. */
export const buttonVariants = cva(
  cn("inline-flex items-center justify-center gap-1 disabled:opacity-40", focusRing),
  {
    variants: {
      variant: {
        primary: "rounded-control font-medium bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-active",
        secondary: "rounded-control font-medium border border-line-strong text-fg hover:bg-surface-hover active:bg-surface-active",
        link: "text-link hover:underline active:opacity-70",
        quiet: "text-fg-muted hover:underline active:opacity-70",
        danger: "font-medium text-negative hover:underline active:opacity-70",
      },
      size: { md: "", lg: "" },
    },
    compoundVariants: [
      { variant: ["primary", "secondary"], size: "md", class: "px-3 py-1.5 text-sm" },
      { variant: ["primary", "secondary"], size: "lg", class: "px-5 py-2.5 text-base font-semibold" },
    ],
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export function Button({ variant, size, className, type = "button", ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
