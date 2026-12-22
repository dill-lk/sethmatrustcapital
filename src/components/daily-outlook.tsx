import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { outlookQuery } from "@/lib/cse/queries";
import { Panel, Pct } from "@/components/market";

export function DailyOutlook() {
  const { data } = useSuspenseQuery(outlookQuery);
  return <Panel className="border-primary/25 bg-accent/30" title="Next-session outlook" note={data.forDate ?? "Awaiting training"}>
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <p className="text-xl font-semibold">{data.count ? `${data.count} stock estimates` : "Waiting for completed-session forecasts"}</p>
        <p className="mt-1 text-sm text-muted-foreground">{data.trainedThrough ? `Trained through ${data.trainedThrough}.` : "Estimates appear after a completed trading session."} {data.ready ? "Today's close is processed: next-session alerts are ready." : "Fresh next-session alerts wait until today's close and training are complete."}</p>
      </div>
      <div><p className="text-xs text-muted-foreground">Average-stock estimate</p><p className="mt-1 text-xl font-semibold"><Pct value={data.avg} /></p></div>
    </div>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {[{ label: "Stronger up signals", rows: data.up }, { label: "Stronger down signals", rows: data.down }].map((group) => <div key={group.label} className="rounded-md bg-muted p-3">
        <h3 className="text-xs font-semibold">{group.label}</h3>
        {group.rows.length ? group.rows.map((r) => <Link key={r.symbol} to="/stock/$symbol" params={{ symbol: r.symbol }} className="flex min-h-11 items-center justify-between gap-2 text-sm"><span>{r.symbol}</span><Pct value={r.predicted_return_pct} /></Link>) : <p className="mt-2 text-xs text-muted-foreground">None meet the 52% historical hit-rate filter.</p>}
      </div>)}
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground">Historical performance is not a promise of future accuracy.</p><Link to="/predictions" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">View estimates and actual results</Link></div>
  </Panel>;
}