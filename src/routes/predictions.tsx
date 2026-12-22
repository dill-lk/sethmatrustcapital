import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { predictNow } from "@/lib/cse/app.functions";
import { predictionsQuery } from "@/lib/cse/queries";
import { MIN_HIT_RATE } from "@/lib/cse/predict";
import { fmtNum, fmtTime } from "@/lib/format";
import { Empty, HitRate, Panel, Pct } from "@/components/market";
import { RouteError, RouteNotFound } from "@/components/route-error";
import { StockCards } from "@/components/stock-cards";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/predictions")({
  head: () => ({
    meta: [
      { title: "Predictions · Sethma Trust Capital" },
      { name: "description", content: "Adaptive next-day CSE estimates with original forecasts, actual results, and daily learning." },
      { property: "og:title", content: "Predictions · Sethma Trust Capital" },
      { property: "og:description", content: "Adaptive next-day CSE estimates with original forecasts, actual results, and daily learning." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(predictionsQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: PredictionsPage,
});

interface Report {
  avgHitRate?: number | null;
  medianHitRate?: number | null;
  atOrAbove52?: number;
  skippedBy?: Record<string, number>;
}
const REASONS: Record<string, string> = {
  history: "fewer than 120 sessions",
  illiquid: "price rarely changes",
  stale: "no recent trading",
  "bad-data": "unusable prices",
};

function PredictionsPage() {
  const { data } = useSuspenseQuery(predictionsQuery);
  const queryClient = useQueryClient();
  const run = useServerFn(predictNow);
  const recalc = useMutation({
    mutationFn: () => run(),
    onSuccess: (r) => {
      toast[r.ok ? "success" : "error"](r.ok ? `Estimates for ${r.forDate}: ${r.predicted} stocks, ${r.skipped} without enough data` : (r.note ?? "Could not calculate"));
      void queryClient.invalidateQueries();
    },
    onError: () => toast.error("The calculation failed. Try again in a moment."),
  });
  const withF = data.rows.filter((r) => r.forecast);
  const strong = withF.filter((r) => (r.forecast?.hitRate ?? 0) >= MIN_HIT_RATE);
  const ups = strong.filter((r) => (r.forecast?.predPct ?? 0) > 0).sort((a, b) => (b.forecast?.predPct ?? 0) - (a.forecast?.predPct ?? 0)).slice(0, 10);
  const downs = strong.filter((r) => (r.forecast?.predPct ?? 0) < 0).sort((a, b) => (a.forecast?.predPct ?? 0) - (b.forecast?.predPct ?? 0)).slice(0, 10);
  const sorted = [...data.rows].sort((a, b) => (b.forecast?.hitRate ?? -1) - (a.forecast?.hitRate ?? -1) || a.symbol.localeCompare(b.symbol));

  const List = ({ rows }: { rows: typeof ups }) =>
    rows.length === 0 ? (
      <Empty>No stock clears the {(MIN_HIT_RATE * 100).toFixed(0)}% hit-rate bar in this direction.</Empty>
    ) : (
      <ol className="divide-y text-sm">
        {rows.map((r) => (
          <li key={r.symbol} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 py-3">
            <Link to="/stock/$symbol" params={{ symbol: r.symbol }} className="min-w-0 hover:underline">
              <span className="font-medium">{r.symbol}</span>
              <span className="block truncate text-xs text-muted-foreground">{r.name}</span>
            </Link>
            <Pct value={r.forecast?.predPct} />
            <span className="w-16 text-right text-xs text-muted-foreground">
              hit-rate <HitRate value={r.forecast?.hitRate} />
            </span>
          </li>
        ))}
      </ol>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Next-day estimates</h1>
          <p className="text-sm text-muted-foreground">
            {data.forDate ? `For the session of ${data.forDate} · calculated ${fmtTime(data.createdAt)}` : "No estimates calculated yet"}
          </p>
        </div>
        <Button variant="outline" onClick={() => recalc.mutate()} disabled={recalc.isPending}>
          {recalc.isPending ? "Calculating…" : "Recalculate now"}
        </Button>
      </div>

      <p className="rounded-md border bg-card px-4 py-3 text-sm leading-relaxed">
        Statistical estimate, not financial advice. The model compares recent and longer-term training with simple baselines.
        Backtest hit-rates are historical checks, not live accuracy. A stock only appears under "strongest signals" when
        its available backtest hit-rate is at least{" "}
        {(MIN_HIT_RATE * 100).toFixed(0)}%. If estimates are ever shown to other people, check the Securities and Exchange
        Commission of Sri Lanka rules first.
      </p>

      <Panel title="Daily learning" note="Original forecasts · real closing results">
        <p className="mb-4 text-sm text-muted-foreground">
          After each completed session, we check the original estimate against the actual closing return, then retrain for
          the next session. Each stock needs 20 scored forecasts before live results can change its chosen model.
          Alternatives must beat the no-change baseline by at least 2% in average error; otherwise the estimate stays neutral.
          Learning adapts to evidence, not a promise of better accuracy.
        </p>
        <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">Scored forecasts</dt><dd className="text-2xl font-semibold">{data.learning.summary.scored}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Live direction hit-rate</dt><dd className="text-2xl font-semibold"><HitRate value={data.learning.summary.hitRate} /></dd></div>
          <div><dt className="text-xs text-muted-foreground">Average error · percentage points</dt><dd className="text-2xl font-semibold">{fmtNum(data.learning.summary.mae)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Waiting for a close</dt><dd className="text-2xl font-semibold">{data.learning.summary.pending}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          {data.learning.summary.sessions} completed sessions · no-change baseline error {fmtNum(data.learning.summary.baselineMae)} points ·
          range coverage <HitRate value={data.learning.summary.rangeCoverage} />.
          Flat days count toward error and range coverage, but not direction hit-rate.
        </p>
        {data.learning.summary.scored === 0 && <p className="mt-3 rounded-md bg-muted p-3 text-sm">
          Collecting honest live results. Older estimates are not backfilled as live tests because their original issue time
          and training cutoff were not reliably recorded. Results appear after a saved forecast's target session closes.
        </p>}
      </Panel>
      <Panel title="Prediction vs actual" note="Latest 40 forecasts; pending results remain blank">
        {data.learning.recent.length === 0 ? <Empty>Click Recalculate now to train and save the first tracked forecasts.</Empty> : (
          <>
          <ul className="space-y-3 sm:hidden" aria-label="Prediction outcome cards">{data.learning.recent.map(r => <li key={`${r.symbol}:${r.for_date}`} className="rounded-xl border p-3">
            <div className="flex items-center justify-between gap-2"><Link to="/stock/$symbol" params={{ symbol: r.symbol }} className="py-2 text-sm font-semibold text-primary">{r.symbol}</Link><span className="text-xs text-muted-foreground">{r.for_date}</span></div>
            <dl className="mt-2 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-xs text-muted-foreground">Original estimate</dt><dd className="mt-1"><Pct value={r.predicted_pct} /></dd></div><div className="text-right"><dt className="text-xs text-muted-foreground">Actual return</dt><dd className="mt-1"><Pct value={r.actual_pct} /></dd></div></dl>
            <p className="mt-3 rounded-lg bg-muted p-2 text-xs">{!r.evaluated_at ? "Awaiting close" : r.direction_hit === null ? "Flat session" : r.direction_hit ? "Direction matched" : "Direction missed"} · {r.selected_model === "zero" ? "Neutral baseline" : r.selected_model}</p>
          </li>)}</ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground"><tr>
                {['Session', 'Security', 'Chosen model', 'Original estimate', 'Actual return', 'Error (points)', 'Result'].map(label => <th key={label} scope="col" className="px-2 py-2 font-medium">{label}</th>)}
              </tr></thead>
              <tbody className="divide-y">{data.learning.recent.map(r => <tr key={`${r.symbol}:${r.for_date}`}>
                <td className="px-2 py-2 whitespace-nowrap">{r.for_date}</td>
                <td className="px-2"><Link to="/stock/$symbol" params={{ symbol: r.symbol }} className="font-medium hover:underline">{r.symbol}</Link></td>
                <td className="px-2"><span title={r.selection_basis}>{r.selected_model === 'zero' ? 'Neutral baseline' : r.selected_model}</span></td>
                <td className="px-2"><Pct value={r.predicted_pct} /></td><td className="px-2"><Pct value={r.actual_pct} /></td>
                <td className="px-2 tabular-nums">{fmtNum(r.absolute_error_pct)}</td>
                <td className="px-2 text-xs">{!r.evaluated_at ? 'Awaiting close' : r.direction_hit === null ? 'Flat session' : r.direction_hit ? 'Direction matched' : 'Direction missed'}</td>
              </tr>)}</tbody>
            </table>
          </div>
          </>
        )}
      </Panel>

      {withF.length === 0 ? (
        <Empty>
          No estimates yet. A stock needs 120 sessions of stored history and regular price changes; history is fetched from
          the exchange a few stocks at a time (see Admin), and estimates are calculated after each close.
        </Empty>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Market" note="Whole-market view">
              <dl className="space-y-3 text-sm">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                  <dt>
                    Average stock
                    <span className="block text-xs text-muted-foreground">Mean of all stock estimates</span>
                  </dt>
                  <dd className="text-right">
                    {data.marketAvg ? (
                      <>
                        <Pct value={data.marketAvg.predPct} />
                        <span className="block text-xs text-muted-foreground">
                          {fmtNum(data.marketAvg.loPct)}% to {fmtNum(data.marketAvg.hiPct)}% · hit-rate <HitRate value={data.marketAvg.hitRate} />
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-muted-foreground">Not enough data</span>
                    )}
                  </dd>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-t pt-3">
                  <dt>ASPI</dt>
                  <dd className="text-right">
                    {data.marketAspi ? (
                      <>
                        <Pct value={data.marketAspi.predPct} />
                        <span className="block text-xs text-muted-foreground">
                          hit-rate <HitRate value={data.marketAspi.hitRate} />
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-muted-foreground">Needs 120 recorded ASPI sessions; one is added each trading day</span>
                    )}
                  </dd>
                </div>
              </dl>
            </Panel>
            <Panel title="Coverage">
              <p className="text-sm">
                <span className="text-2xl font-semibold tabular-nums">{withF.length}</span> of {data.rows.length} securities have an
                estimate; <span className="font-semibold tabular-nums">{strong.length}</span> clear the {(MIN_HIT_RATE * 100).toFixed(0)}% bar.
              </p>
              <p className="mt-2 text-xs text-muted-foreground">The rest show "not enough data" instead of a number.</p>
            </Panel>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Strongest up signals"><List rows={ups} /></Panel>
            <Panel title="Strongest down signals"><List rows={downs} /></Panel>
          </div>
        </>
      )}

      <Panel title="All securities" note="Sorted by backtest hit-rate">
        {sorted.length === 0 ? (
          <Empty>The list fills in after the first successful response from the exchange feed.</Empty>
        ) : (
          <>
          <div className="max-h-[36rem] overflow-y-auto sm:hidden"><StockCards rows={sorted} estimates /></div>
          <div className="hidden max-h-[32rem] overflow-auto sm:block">
            <table className="w-full min-w-[30rem] text-sm">
              <thead className="sticky top-0 border-b bg-card text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pl-4 font-medium sm:pl-2">Security</th>
                  <th scope="col" className="px-2 text-right font-medium">Estimate</th>
                  <th scope="col" className="px-2 text-right font-medium">80% range</th>
                  <th scope="col" className="pr-4 text-right font-medium sm:pr-2">Hit-rate</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {sorted.map((r) => (
                  <tr key={r.symbol}>
                    <td className="py-1.5 pl-4 sm:pl-2">
                      <Link to="/stock/$symbol" params={{ symbol: r.symbol }} className="font-medium hover:underline">
                        {r.symbol}
                      </Link>
                    </td>
                    {r.forecast ? (
                      <>
                        <td className="px-2 text-right"><Pct value={r.forecast.predPct} /></td>
                        <td className="px-2 text-right text-xs tabular-nums">
                          {fmtNum(r.forecast.loPct)}% to {fmtNum(r.forecast.hiPct)}%
                        </td>
                        <td className="pr-4 text-right sm:pr-2"><HitRate value={r.forecast.hitRate} /></td>
                      </>
                    ) : (
                      <td colSpan={3} className="pr-4 text-right text-xs text-muted-foreground sm:pr-2">
                        Not enough data: {r.sessions < 120 ? `${r.sessions} of 120 sessions` : r.changes60 < 8 ? `only ${r.changes60} price changes in 60 sessions` : "waiting for the next calculation"}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Panel>

      <Panel title="Backtest report" note="One row per calculation">
        {data.runs.length === 0 ? (
          <Empty>No calculation has run yet.</Empty>
        ) : (
          <div className="-mx-4 overflow-x-auto sm:mx-0">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pl-4 font-medium sm:pl-2">Calculated</th>
                  <th scope="col" className="px-2 font-medium">Model</th>
                  <th scope="col" className="px-2 text-right font-medium">Stocks</th>
                  <th scope="col" className="px-2 text-right font-medium">Average hit-rate</th>
                  <th scope="col" className="px-2 text-right font-medium">Median</th>
                  <th scope="col" className="px-2 text-right font-medium">At 52%+</th>
                  <th scope="col" className="pr-4 font-medium sm:pr-2">Left out</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.runs.map((run) => {
                  const rep = (run.report ?? {}) as Report;
                  return (
                    <tr key={run.id}>
                      <td className="py-1.5 pl-4 whitespace-nowrap sm:pl-2">{fmtTime(run.created_at)}</td>
                      <td className="px-2">{run.model_version}</td>
                      <td className="px-2 text-right tabular-nums">{run.n_predicted}</td>
                      <td className="px-2 text-right"><HitRate value={rep.avgHitRate} /></td>
                      <td className="px-2 text-right"><HitRate value={rep.medianHitRate} /></td>
                      <td className="px-2 text-right tabular-nums">{rep.atOrAbove52 ?? 0}</td>
                      <td className="pr-4 text-xs text-muted-foreground sm:pr-2">
                        {Object.entries(rep.skippedBy ?? {}).map(([k, v]) => `${v} ${REASONS[k] ?? k}`).join(", ") || "None"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Adaptive-v2: price-only return, volatility and trend features; 80-session and 252-session ridge models, a 20-session
          mean and a no-change baseline. The first 60% starts training, the next 20% tunes model choice, and the last 20%
          checks it with blocked walk-forward refits. Final training uses up to 500 stored sessions. After 20 live outcomes
          per stock, the last 60 outcomes guide selection. Ranges use held-out errors and target 80% coverage, not a guarantee.
          Estimates are capped at ±10%. Blank backtest hit-rates mean too few moving test days or a live-selected model
          different from the historically tested choice. Market index estimates retain the ridge-v1 method.
        </p>
      </Panel>
    </div>
  );
}
