import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { DASH, fmtSigned } from "@/lib/format";

/** A percentage with a sign and an arrow, so direction never relies on colour alone. */
export function Pct({ value, digits = 2, className }: { value: number | null | undefined; digits?: number; className?: string }) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className={cn("text-muted-foreground", className)}>{DASH}</span>;
  }
  const tone = value > 0 ? "text-up" : value < 0 ? "text-down" : "text-muted-foreground";
  const mark = value > 0 ? "▲" : value < 0 ? "▼" : "■";
  return (
    <span className={cn("whitespace-nowrap tabular-nums", tone, className)}>
      <span aria-hidden className="mr-1 text-[0.7em]">
        {mark}
      </span>
      {fmtSigned(value, digits)}
    </span>
  );
}

export function Panel({ title, note, children, className }: { title: string; note?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-2xl border bg-card p-4 sm:p-5", className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-sm font-semibold tracking-wide text-foreground uppercase">{title}</h2>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-md bg-muted px-3 py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

export function HitRate({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground">{DASH}</span>;
  return <span className="tabular-nums">{(value * 100).toFixed(0)}%</span>;
}

export const DISCLAIMER_TEXT = "Statistical estimate, not financial advice.";
