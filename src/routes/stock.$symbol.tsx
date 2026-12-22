import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { stockQuery } from "@/lib/cse/queries";
import { DASH, SHARE_CLASS, fmtInt, fmtMillions, fmtNum } from "@/lib/format";
import { Empty, HitRate, Panel, Pct } from "@/components/market";
import { SeriesChart, VolumeBars, type SeriesPoint } from "@/components/charts";
import { RouteError, RouteNotFound } from "@/components/route-error";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/stock/$symbol")({
  head: () => ({
    meta: [
      { title: "Stock detail · Sethma Trust Capital" },
      { name: "description", content: "Price history, returns and next-day statistical estimate for one CSE security." },
      { property: "og:title", content: "Stock detail · Sethma Trust Capital" },
      { property: "og:description", content: "Price history, returns and next-day statistical estimate for one CSE security." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(stockQuery(params.symbol));
    if (!data) throw notFound();
    return null;
  },
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: StockPage,
});

const RANGES = [
  { key: "1M", n: 21 },
  { key: "3M", n: 63 },
  { key: "6M", n: 126 },
  { key: "1Y", n: 260 },
] as const;

function Stat({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums">{children}</dd>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function StockPage() {
  const { symbol } = Route.useParams();
  const { data } = useSuspenseQuery({ ...stockQuery(symbol), refetchInterval: 60_000 });
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("6M");
  if (!data) return <RouteNotFound />;
  const { security, prices, prediction, quote } = data;
  const closes = prices.map((p) => p.close);
  const n = closes.length;
  const last = quote?.price ?? closes[n - 1] ?? null;
  const lastStored = closes[n - 1] ?? null;
  const back = (k: number): number | null => {
    const base = closes[n - 1 - k];
    return lastStored !== null && base ? (lastStored / base - 1) * 100 : null;
  };
  const hi = n ? Math.max(...closes) : null;
  const lo = n ? Math.min(...closes) : null;
  const pos = last !== null && hi !== null && lo !== null && hi > lo ? Math.min(100, Math.max(0, ((last - lo) / (hi - lo)) * 100)) : null;
  const rets: number[] = [];
  for (let i = Math.max(1, n - 60); i < n; i++) rets.push((closes[i] as number) / (closes[i - 1] as number) - 1);
  const mean = rets.length ? rets.reduce((s, v) => s + v, 0) / rets.length : 0;
  const vol = rets.length >= 20 ? Math.sqrt(rets.reduce((s, v) => s + (v - mean) ** 2, 0) / (rets.length - 1)) * Math.sqrt(252) * 100 : null;
  const vols = prices.slice(-60).map((p) => p.volume ?? 0);
  const avgVol = vols.length ? vols.reduce((s, v) => s + v, 0) / vols.length : 0;
  const todayVol = quote?.volume ?? prices[n - 1]?.volume ?? null;
  const volRatio = todayVol !== null && avgVol > 0 ? todayVol / avgVol : null;

  const take = RANGES.find((r) => r.key === range)?.n ?? 126;
  const series: SeriesPoint[] = prices.slice(-take).map((p) => ({ date: p.date, value: p.close, volume: p.volume }));
  const tail = series[series.length - 1];
  if (tail && tail.value !== null && prediction && prediction.for_date > tail.date) {
    tail.band = [tail.value, tail.value];
    series.push({
      date: prediction.for_date,
      value: null,
      band: [tail.value * (1 + prediction.lo_pct / 100), tail.value * (1 + prediction.hi_pct / 100)],
    });
  }
  const hit = prediction?.backtest_hit_rate ?? null;

  return (
    <div className="space-y-4">
      <div>
        <Link to="/dashboard" className="text-sm text-muted-foreground hover:underline">
          ← All securities
        </Link>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">
              {security.symbol}
              <span className="ml-2 rounded-sm bg-accent px-1.5 py-0.5 align-middle text-xs font-normal text-accent-foreground">
                {SHARE_CLASS[security.type] ?? security.type} shares
              </span>
            </h1>
            <p className="truncate text-sm text-muted-foreground">{security.name}</p>
          </div>
          <p className="text-right">
            <span className="text-2xl font-semibold tabular-nums">{fmtNum(last)}</span>
            <span className="ml-3 text-sm">
              <Pct value={quote ? quote.pct : back(1)} />
            </span>
          </p>
        </div>
      </div>

      <Panel
        title="Price"
        note={
          <span className="flex gap-1" role="group" aria-label="Chart range">
            {RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                aria-pressed={range === r.key}
                onClick={() => setRange(r.key)}
                className={cn("min-h-11 min-w-11 rounded-md px-2 py-2 text-xs sm:min-h-0 sm:min-w-0 sm:py-0.5", range === r.key ? "bg-primary text-primary-foreground" : "hover:bg-accent")}
              >
                {r.key}
              </button>
            ))}
          </span>
        }
      >
        {series.length < 2 ? (
          <Empty>Price history for this security is still being collected ({n} session{n === 1 ? "" : "s"} stored so far).</Empty>
        ) : (
          <>
            <SeriesChart label={`${security.symbol} closing price`} data={series} height={260} />
            <VolumeBars data={series} />
            <p className="mt-2 text-xs text-muted-foreground">
              The exchange feed offers about one year of daily history. {prediction ? "The shaded area is the 80% range for the next session." : ""}
            </p>
          </>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Returns and risk">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm sm:grid-cols-3">
            <Stat label="1 day"><Pct value={quote ? quote.pct : back(1)} /></Stat>
            <Stat label="1 week"><Pct value={back(5)} /></Stat>
            <Stat label="1 month"><Pct value={back(21)} /></Stat>
            <Stat label="3 months"><Pct value={back(63)} /></Stat>
            <Stat label="1 year" {...(back(240) === null ? { hint: "Needs 241 sessions" } : {})}><Pct value={back(240)} /></Stat>
            <Stat label="Volatility (annualised)">{vol === null ? DASH : `${fmtNum(vol, 1)}%`}</Stat>
            <Stat label="Volume vs 60-day average">{volRatio === null ? DASH : `${fmtNum(volRatio, 2)}×`}</Stat>
            <Stat label="Day volume">{fmtInt(todayVol)}</Stat>
            <Stat label="Turnover (LKR M)">{fmtMillions(quote?.turnover ?? prices[n - 1]?.turnover)}</Stat>
          </dl>
          <div className="mt-5 border-t pt-4">
            <p className="text-xs text-muted-foreground">Position in the stored range ({n} sessions)</p>
            {pos === null ? (
              <p className="mt-1 text-sm">{DASH}</p>
            ) : (
              <>
                <div className="relative mt-2 h-2 rounded-full bg-muted" role="img" aria-label={`Price is ${pos.toFixed(0)}% of the way from the low to the high`}>
                  <div className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" style={{ left: `${pos}%` }} />
                </div>
                <div className="mt-1.5 flex justify-between text-xs tabular-nums">
                  <span>Low {fmtNum(lo)}</span>
                  <span>High {fmtNum(hi)}</span>
                </div>
              </>
            )}
          </div>
        </Panel>

        <Panel title="Next-day estimate" note={prediction ? `For ${prediction.for_date}` : undefined}>
          {prediction ? (
            <>
              <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
                <Stat label="Estimated move"><Pct value={prediction.predicted_return_pct} /></Stat>
                <Stat label="80% range">
                  {fmtNum(prediction.lo_pct)}% to {fmtNum(prediction.hi_pct)}%
                </Stat>
                <Stat label="Backtest hit-rate"><HitRate value={hit} /></Stat>
              </dl>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                {hit === null
                  ? `The price moved on only ${prediction.n_validation ?? 0} days of the test period, too few to measure a hit-rate, so this stock is left out of the strongest-signals lists.`
                  : `On the most recent fifth of this stock's history, which the model had not seen, it called the direction correctly on ${(hit * 100).toFixed(0)}% of the ${prediction.n_validation ?? 0} days when the price moved. A coin toss scores 50%.`}{" "}
                {hit !== null && hit < 0.52 ? "That is too close to chance to treat as a signal, so this stock is left out of the strongest-signals lists. " : ""}
                The range is wide because one day's move is mostly noise; the estimate may be wrong in either direction.
              </p>
              <p className="mt-2 text-xs text-muted-foreground">Model {prediction.model_version}. Statistical estimate, not financial advice.</p>
            </>
          ) : (
            <Empty>
              Not enough data for an estimate.{" "}
              {n < 120
                ? `This needs 120 sessions of history and ${n} are stored so far.`
                : "This stock changes price too rarely (fewer than 8 changes in 60 sessions), or estimates have not been calculated since its history arrived."}
            </Empty>
          )}
        </Panel>
      </div>
    </div>
  );
}
