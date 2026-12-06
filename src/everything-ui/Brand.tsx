import logoUrl from "./assets/logo.svg";
import { cn } from "./cn";

/** The logo and the name "Common Notes", as the website's header and the
 *  extension's own pages show them. */
export function Brand({ logoSize = 26, className }: { logoSize?: number; className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center gap-2 font-title font-bold text-fg", className)}>
      <img src={logoUrl} alt="" width={logoSize} height={logoSize} />
      Common Notes
    </span>
  );
}
