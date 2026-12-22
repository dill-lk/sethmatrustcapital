import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { BoardRow } from "@/lib/cse/types";
import { fmtNum } from "@/lib/format";
import { HitRate, Pct } from "@/components/market";

type CardRow = Pick<BoardRow, "symbol" | "name" | "sessions" | "forecast"> & Partial<Pick<BoardRow, "price" | "pct">>;

export function StockCards({ rows, estimates = false }: { rows: CardRow[]; estimates?: boolean }) {
  return <ul className="space-y-3 sm:hidden" aria-label={estimates ? "Stock estimate cards" : "Stock price cards"}>
    {rows.map(row => <li key={row.symbol} className="rounded-xl border bg-background p-3">
      <Link to="/stock/$symbol" params={{ symbol: row.symbol }} className="flex min-h-11 items-center justify-between gap-3">
        <span className="min-w-0"><span className="block text-sm font-semibold">{row.symbol}</span><span className="block truncate text-xs text-muted-foreground">{row.name}</span></span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 border-t pt-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">{estimates ? "Next-session estimate" : "Price · LKR"}</dt><dd className="mt-1 font-semibold">{estimates ? <Pct value={row.forecast?.predPct} /> : fmtNum(row.price)}</dd></div>
        <div className="text-right"><dt className="text-xs text-muted-foreground">{estimates ? "Backtest hit-rate" : "Today's change"}</dt><dd className="mt-1 font-semibold">{estimates ? <HitRate value={row.forecast?.hitRate} /> : <Pct value={row.pct} />}</dd></div>
        <div className="col-span-2 flex flex-wrap justify-between gap-2 rounded-lg bg-muted px-2.5 py-2 text-xs">
          {row.forecast ? <><span>{estimates ? "80% range" : "Next-session estimate"}</span><span>{estimates ? `${fmtNum(row.forecast.loPct)}% to ${fmtNum(row.forecast.hiPct)}%` : <Pct value={row.forecast.predPct} />}</span></> : <span>No estimate · {row.sessions < 120 ? `${row.sessions} of 120 sessions recorded` : "not enough usable data"}</span>}
        </div>
      </dl>
    </li>)}
  </ul>;
}