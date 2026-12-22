import { Link, createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { boardQuery } from "@/lib/cse/queries";
import type { BoardRow } from "@/lib/cse/types";
import { DASH, SHARE_CLASS, fmtInt, fmtMillions, fmtNum, fmtTime } from "@/lib/format";
import { Empty, HitRate, Panel, Pct } from "@/components/market";
import { SeriesChart, type SeriesPoint } from "@/components/charts";
import { RouteError, RouteNotFound } from "@/components/route-error";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { StockCards } from "@/components/stock-cards";
import { StockCalculator } from "@/components/stock-calculator";
import { DailyOutlook } from "@/components/daily-outlook";
import { Suspense } from "react";

const SORTS = ["symbol", "price", "pct", "m1Pct", "turnover", "pred", "hit"] as const;
type SortKey = (typeof SORTS)[number];
const SHOWS = ["all", "estimates", "gainers", "losers", "other"] as const;
type Show = (typeof SHOWS)[number];

interface BoardSearch {
  q?: string;
  sort?: SortKey;
  dir?: "asc" | "desc";
  show?: Show;
}

export const Route = createFileRoute("/dashboard")({
  validateSearch: (s: Record<string, unknown>): BoardSearch => {
    const out: BoardSearch = {};
    const q = s["q"];
    const sort = s["sort"];
    const dir = s["dir"];
    const show = s["show"];
    if (typeof q === "string" && q !== "") out.q = q.slice(0, 40);
    if (typeof sort === "string" && (SORTS as readonly string[]).includes(sort)) out.sort = sort as SortKey;
    if (dir === "asc" || dir === "desc") out.dir = dir;
    if (typeof show === "string" && (SHOWS as readonly string[]).includes(show)) out.show = show as Show;
    return out;
  },
  head: () => ({
    meta: [
      { title: "Dashboard · Sethma Trust Capital" },
      { name: "description", content: "Live Colombo Stock Exchange prices, indices and next-day statistical estimates." },
      { property: "og:title", content: "Dashboard · Sethma Trust Capital" },
      { property: "og:description", content: "Live Colombo Stock Exchange prices, indices and next-day statistical estimates." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(boardQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: Dashboard,
});

function Tile({ label, children, sub }: { label: string; children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card px-3 py-2.5">
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-lg font-semibold tabular-nums">{children}</p>
      {sub ? <p className="text-xs">{sub}</p> : null}
    </div>
  );
}

function MoverList({ rows, value }: { rows: BoardRow[]; value: (r: BoardRow) => React.ReactNode }) {
  if (rows.length === 0) return <Empty>Nothing to show for this session yet.</Empty>;
  return (
    <ol className="divide-y text-sm">
      {rows.map((r) => (
        <li key={r.symbol} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-1.5">
          <Link to="/stock/$symbol" params={{ symbol: r.symbol }} className="min-w-0 hover:underline">
            <span className="font-medium">{r.symbol}</span>
            <span className="block truncate text-xs text-muted-foreground">{r.name}</span>
          </Link>
          <span className="text-right tabular-nums">{value(r)}</span>
        </li>
      ))}
    </ol>
  );
}

function sortValue(r: BoardRow, key: SortKey): number | string | null {
  switch (key) {
    case "symbol":
      return r.symbol;
    case "price":
      return r.price;
    case "pct":
      return r.pct;
    case "m1Pct":
      return r.m1Pct;
    case "turnover":
      return r.turnover;
    case "pred":
      return r.forecast?.predPct ?? null;
    case "hit":
      return r.forecast?.hitRate ?? null;
  }
}

function Dashboard() {
  const { data } = useSuspenseQuery({
    ...boardQuery,
    refetchInterval: (query) => (query.state.data?.marketHours ? 60_000 : 5 * 60_000),
  });
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const snap = data.snapshot;
  const rows = data.rows;
  const sort = search.sort ?? "turnover";
  const dir = search.dir ?? (sort === "symbol" ? "asc" : "desc");
  const show = search.show ?? "all";
  const q = search.q ?? "";

  const traded = useMemo(() => rows.filter((r) => (r.trades ?? 0) > 0 && r.pct !== null), [rows]);
  const up = snap?.breadth?.up ?? traded.filter((r) => (r.pct ?? 0) > 0).length;
  const down = snap?.breadth?.down ?? traded.filter((r) => (r.pct ?? 0) < 0).length;
  const flat = traded.filter((r) => r.pct === 0).length;
  const breadthTotal = up + down + flat;
  const gainers = [...traded].filter((r) => (r.pct ?? 0) > 0).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0)).slice(0, 5);
  const losers = [...traded].filter((r) => (r.pct ?? 0) < 0).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0)).slice(0, 5);
  const active = [...traded].sort((a, b) => (b.turnover ?? 0) - (a.turnover ?? 0)).slice(0, 5);
  const sectors = [...(snap?.sectors ?? [])].filter((s) => s.pct !== null).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
  const highs = rows.filter((r) => r.atHigh).length;
  const lows = rows.filter((r) => r.atLow).length;
  const pctReady = data.progress.total ? Math.round((data.progress.ready / data.progress.total) * 100) : 0;

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (needle && !r.symbol.toLowerCase().includes(needle) && !r.name.toLowerCase().includes(needle)) return false;
      if (show === "estimates") return r.forecast !== null;
      if (show === "gainers") return (r.pct ?? 0) > 0;
      if (show === "losers") return (r.pct ?? 0) < 0;
      if (show === "other") return r.type !== "N";
      return true;
    });
    return filtered.sort((a, b) => {
      const av = sortValue(a, sort);
      const bv = sortValue(b, sort);
      if (av === null && bv === null) return a.symbol.localeCompare(b.symbol);
      if (av === null) return 1;
      if (bv === null) return -1;
      const c = typeof av === "string" || typeof bv === "string" ? String(av).localeCompare(String(bv)) : av - bv;
      return dir === "asc" ? c : -c;
    });
  }, [rows, q, show, sort, dir]);

  const avgSeries: SeriesPoint[] = useMemo(() => {
    const pts: SeriesPoint[] = data.avgIndex.map((p) => ({ date: p.date, value: p.value }));
    const last = pts[pts.length - 1];
    if (last && last.value !== null && data.marketAvg && data.forDate && data.forDate > last.date) {
      last.band = [last.value, last.value];
      pts.push({
        date: data.forDate,
        value: null,
        band: [last.value * (1 + data.marketAvg.loPct / 100), last.value * (1 + data.marketAvg.hiPct / 100)],
      });
    }
    return pts;
  }, [data.avgIndex, data.marketAvg, data.forDate]);

  const setSort = (key: SortKey) =>
    navigate({
      to: ".",
      search: (prev) => ({ ...prev, sort: key, dir: sort === key ? (dir === "asc" ? "desc" : "asc") : key === "symbol" ? "asc" : "desc" }),
      replace: true,
    });

  const Th = ({ k, label, className }: { k: SortKey; label: string; className?: string }) => (
    <th scope="col" aria-sort={sort === k ? (dir === "asc" ? "ascending" : "descending") : "none"} className={cn("px-2 py-2 font-medium", className)}>
      <button type="button" onClick={() => setSort(k)} className="inline-flex items-center gap-1 hover:text-foreground">
        {label}
        {sort === k ? dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : null}
      </button>
    </th>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="order-0 flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Colombo Stock Exchange</h1>
        <p className="text-sm text-muted-foreground" role="status">
          {!snap
            ? "Waiting for the first response from the exchange feed."
            : snap.status?.open
              ? `Market open · updated ${fmtTime(data.fetchedAt)}`
              : `Market closed, showing session of ${snap.sessionDate ?? "an unknown date"} · updated ${fmtTime(data.fetchedAt)}`}
          {data.stale ? " · feed not responding, showing the last saved data" : ""}
        </p>
      </div>

      {data.failingEndpoints > 0 ? (
        <p className="rounded-md border border-down bg-down-soft px-3 py-2 text-sm">
          {data.failingEndpoints} part{data.failingEndpoints === 1 ? "" : "s"} of the exchange feed did not answer correctly on the last try.{" "}
          <Link to="/admin" className="font-medium underline">
            See data health
          </Link>
        </p>
      ) : null}

      {!snap ? (
        <Empty>
          The exchange feed has not answered yet, so there are no prices to show. This page retries on its own every few
          minutes; the Admin page shows what the feed returned.
        </Empty>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Tile label="ASPI" sub={<Pct value={snap.aspi?.pct} />}>
            {fmtNum(snap.aspi?.value)}
          </Tile>
          <Tile label="S&P SL20" sub={<Pct value={snap.snp?.pct} />}>
            {fmtNum(snap.snp?.value)}
          </Tile>
          <Tile label="Turnover (LKR M)">{fmtMillions(snap.summary?.turnover)}</Tile>
          <Tile label="Share volume">{fmtInt(snap.summary?.shareVolume)}</Tile>
          <Tile label="Trades">{fmtInt(snap.summary?.trades)}</Tile>
          <Tile label="Top sector">{snap.summary?.topSector ?? sectors[0]?.name ?? DASH}</Tile>
        </div>
      )}

      <Suspense fallback={<Empty>Loading next-session outlook…</Empty>}><DailyOutlook /></Suspense>

      <div className="order-4 grid gap-4 lg:order-0 lg:grid-cols-3">
        <Panel title="Breadth" className="lg:col-span-1">
          {breadthTotal === 0 ? (
            <Empty>No trades recorded for this session yet.</Empty>
          ) : (
            <>
              <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${up} advancers, ${flat} unchanged, ${down} decliners`}>
                <div className="bg-up" style={{ width: `${(up / breadthTotal) * 100}%` }} />
                <div className="bg-muted-foreground/40" style={{ width: `${(flat / breadthTotal) * 100}%` }} />
                <div className="bg-down" style={{ width: `${(down / breadthTotal) * 100}%` }} />
              </div>
              <dl className="mt-3 grid grid-cols-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">▲ Advancers</dt>
                  <dd className="font-semibold text-up tabular-nums">{up}</dd>
                </div>
                <div className="text-center">
                  <dt className="text-xs text-muted-foreground">■ Unchanged</dt>
                  <dd className="font-semibold tabular-nums">{flat}</dd>
                </div>
                <div className="text-right">
                  <dt className="text-xs text-muted-foreground">▼ Decliners</dt>
                  <dd className="font-semibold text-down tabular-nums">{down}</dd>
                </div>
              </dl>
            </>
          )}
          <div className="mt-4 border-t pt-3 text-sm">
            {data.progress.ready > 0 ? (
              <p>
                52-week highs <span className="font-semibold tabular-nums">{highs}</span> · lows{" "}
                <span className="font-semibold tabular-nums">{lows}</span>
                <span className="block text-xs text-muted-foreground">
                  Counted across the {data.progress.ready} securities with 120 or more sessions of history.
                </span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                52-week highs and lows appear once securities have 120 sessions of history. Building price history {pctReady}%…
              </p>
            )}
          </div>
        </Panel>

        <Panel title="ASPI" note={`${data.aspiHistory.length} session${data.aspiHistory.length === 1 ? "" : "s"} recorded`}>
          {data.aspiHistory.length < 2 ? (
            <Empty>
              The feed gives no ASPI history, so this chart grows by one point each trading day. {data.aspiHistory.length} recorded so far.
            </Empty>
          ) : (
            <SeriesChart label="ASPI closing value by session" data={data.aspiHistory.map((p) => ({ date: p.date, value: p.value }))} height={200} />
          )}
        </Panel>

        <Panel
          title="Average stock index"
          note={data.marketAvg ? <>Estimate for {data.forDate}: <Pct value={data.marketAvg.predPct} /></> : "Start = 100"}
        >
          {avgSeries.length < 2 ? (
            <Empty>Building price history {pctReady}%… this chart appears once daily prices are stored.</Empty>
          ) : (
            <>
              <SeriesChart label="Equal-weighted average of all stocks, with next-day estimate range" data={avgSeries} height={200} />
              {data.marketAvg ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Shaded: 80% range {fmtNum(data.marketAvg.loPct)}% to {fmtNum(data.marketAvg.hiPct)}% · backtest hit-rate{" "}
                  <HitRate value={data.marketAvg.hitRate} />
                  {data.marketAspi ? <> · ASPI estimate <Pct value={data.marketAspi.predPct} /></> : " · ASPI estimate needs 120 recorded ASPI sessions"}
                </p>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">No next-day estimate yet: it is calculated after each close once history is in place.</p>
              )}
            </>
          )}
        </Panel>
      </div>

      <div className={cn("order-5 grid gap-4 md:grid-cols-2 lg:order-0", sectors.length > 0 ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
        <Panel title="Top gainers">
          <MoverList rows={gainers} value={(r) => <Pct value={r.pct} />} />
        </Panel>
        <Panel title="Top losers">
          <MoverList rows={losers} value={(r) => <Pct value={r.pct} />} />
        </Panel>
        <Panel title="Most active" note="Turnover, LKR M">
          <MoverList rows={active} value={(r) => fmtMillions(r.turnover)} />
        </Panel>
        {sectors.length > 0 ? (
          <Panel title="Sectors">
            <ol className="max-h-64 divide-y overflow-y-auto text-sm">
              {sectors.map((s) => (
                <li key={s.name} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-1.5">
                  <span className="truncate">{s.name}</span>
                  <Pct value={s.pct} />
                </li>
              ))}
            </ol>
          </Panel>
        ) : null}
      </div>

      <div className="order-6 lg:order-0"><StockCalculator /></div>

      <Panel title="All securities" note={`${visible.length} of ${rows.length}`} className="order-3 lg:order-0">
        <div className="mb-3 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search by symbol or company"
              placeholder="Search symbol or company"
              className="pl-8"
              value={q}
              onChange={(e) =>
                navigate({
                  to: ".",
                  search: (prev) => {
                    const { q: _drop, ...rest } = prev;
                    return e.target.value ? { ...rest, q: e.target.value } : rest;
                  },
                  replace: true,
                })
              }
            />
          </div>
          <select
            aria-label="Filter securities"
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            value={show}
            onChange={(e) => navigate({ to: ".", search: (prev) => ({ ...prev, show: e.target.value as Show }), replace: true })}
          >
            <option value="all">All securities</option>
            <option value="estimates">With an estimate</option>
            <option value="gainers">Up today</option>
            <option value="losers">Down today</option>
            <option value="other">Non-voting, rights and other classes</option>
          </select>
        </div>
        {rows.length === 0 ? (
          <Empty>The list of securities fills in after the first successful response from the exchange feed.</Empty>
        ) : visible.length === 0 ? (
          <Empty>No security matches that search or filter.</Empty>
        ) : (
          <>
          <StockCards rows={visible} />
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[34rem] text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <Th k="symbol" label="Security" className="pl-4 sm:pl-2" />
                  <Th k="price" label="Price" className="text-right" />
                  <Th k="pct" label="Today" className="text-right" />
                  <Th k="m1Pct" label="1 month" className="hidden text-right sm:table-cell" />
                  <Th k="turnover" label="Turnover M" className="hidden text-right md:table-cell" />
                  <Th k="pred" label="Estimate" className="text-right" />
                  <Th k="hit" label="Hit-rate" className="pr-4 text-right sm:pr-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {visible.map((r) => (
                  <tr key={r.symbol} className="hover:bg-muted/60">
                    <td className="max-w-[14rem] py-1.5 pr-2 pl-4 sm:pl-2">
                      <Link to="/stock/$symbol" params={{ symbol: r.symbol }} className="block hover:underline">
                        <span className="font-medium">{r.symbol}</span>
                        {r.type !== "N" ? (
                          <span className="ml-1.5 rounded-sm bg-accent px-1 py-0.5 text-[10px] text-accent-foreground">
                            {SHARE_CLASS[r.type] ?? r.type}
                          </span>
                        ) : null}
                        <span className="block truncate text-xs text-muted-foreground">{r.name}</span>
                      </Link>
                    </td>
                    <td className="px-2 text-right tabular-nums">{fmtNum(r.price)}</td>
                    <td className="px-2 text-right">
                      <Pct value={r.pct} />
                    </td>
                    <td className="hidden px-2 text-right sm:table-cell">
                      <Pct value={r.m1Pct} />
                    </td>
                    <td className="hidden px-2 text-right tabular-nums md:table-cell">{fmtMillions(r.turnover)}</td>
                    <td className="px-2 text-right">
                      {r.forecast ? (
                        <Pct value={r.forecast.predPct} />
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {r.sessions < 120 ? `Not enough data (${r.sessions}/120)` : "Not enough data"}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 pr-4 pl-2 text-right sm:pr-2">
                      <HitRate value={r.forecast?.hitRate} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Panel>
    </div>
  );
}
