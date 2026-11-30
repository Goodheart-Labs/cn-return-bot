import type { ReactNode } from "react";
import { cn } from "./cn";

/** The head of every list page: the title, with an optional line under it, on
 *  the left, and the controls that order and narrow the list on the right, in
 *  the order: the sort or order control, then Filter. Below them come the
 *  active filters and anything else that belongs to the list's query. On a
 *  narrow screen the controls wrap under the title. */
export function ListHeader({ title, subtitle, controls, className, children }: {
  title: ReactNode;
  subtitle?: ReactNode;
  controls?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <header className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 space-y-1">
          {title}
          {subtitle}
        </div>
        {controls && <div className="flex flex-wrap items-center gap-2">{controls}</div>}
      </div>
      {children}
    </header>
  );
}
