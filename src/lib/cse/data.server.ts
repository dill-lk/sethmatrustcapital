// Server-only read models for the pages. Each returns plain objects.
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { getSnapshot, loadHolidays } from "./jobs.server";
import { learningData } from "./learning.server";
import { cumulate } from "./predict";
import { inMarketHours } from "./time";
import { MARKET_ASPI, MARKET_AVG, type BoardRow, type Forecast } from "./types";

const fail = (what: string, error: { message: string } | null): void => {
  if (error) throw new Error(`${what}: ${error.message}`);
};

async function latestForecasts(): Promise<{ forDate: string | null; map: Map<string, Forecast>; createdAt: string | null }> {
  const { data: latest, error } = await db
    .from("predictions")
    .select("for_date")
    .order("for_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  fail("Reading predictions", error);
  const map = new Map<string, Forecast>();
  if (!latest) return { forDate: null, map, createdAt: null };
  const { data, error: rowsError } = await db
    .from("predictions")
    .select("symbol, predicted_return_pct, lo_pct, hi_pct, backtest_hit_rate, created_at")
    .eq("for_date", latest.for_date)
    .limit(1000);
  fail("Reading predictions", rowsError);
  for (const r of data ?? []) {
    map.set(r.symbol, { predPct: r.predicted_return_pct, loPct: r.lo_pct, hiPct: r.hi_pct, hitRate: r.backtest_hit_rate });
  }
  return { forDate: latest.for_date, map, createdAt: data?.[0]?.created_at ?? null };
}

export async function boardData() {
  const snap = await getSnapshot();
  const [statsRes, secsRes, aspiRes, avgRes, healthRes] = await Promise.all([
    db.rpc("security_stats"),
    db.from("securities").select("symbol, name, type").eq("active", true).order("symbol").limit(1000),
    db.from("index_daily").select("date, value").eq("code", "ASPI").order("date", { ascending: true }).limit(1000),
    db.rpc("avg_stock_returns"),
    db.from("data_health").select("endpoint").eq("ok", false),
  ]);
  fail("Reading history counts", statsRes.error);
  fail("Reading securities", secsRes.error);
  fail("Reading ASPI history", aspiRes.error);
  fail("Reading average stock index", avgRes.error);
  const forecasts = await latestForecasts();
  const stats = new Map((statsRes.data ?? []).map((s) => [s.symbol, s]));
  const quotes = new Map((snap?.snapshot.quotes ?? []).map((q) => [q.symbol, q]));
  const names = new Map((secsRes.data ?? []).map((s) => [s.symbol, s]));
  const symbols = [...new Set([...names.keys(), ...quotes.keys()])].sort();

  const rows: BoardRow[] = symbols.map((symbol) => {
    const q = quotes.get(symbol);
    const st = stats.get(symbol);
    const sec = names.get(symbol);
    const price = q?.price ?? st?.last_close ?? null;
    const sessions = st?.sessions ?? 0;
    const enough = sessions >= 120 && price !== null;
    return {
      symbol,
      name: q?.name ?? sec?.name ?? symbol,
      type: q?.type ?? sec?.type ?? "N",
      price,
      pct: q ? q.pct : null,
      m1Pct: price !== null && st?.close_1m ? (price / st.close_1m - 1) * 100 : null,
      turnover: q?.turnover ?? null,
      volume: q?.volume ?? null,
      trades: q?.trades ?? null,
      sessions,
      atHigh: enough && st?.hi_52w != null && price >= st.hi_52w,
      atLow: enough && st?.lo_52w != null && price <= st.lo_52w,
      forecast: forecasts.map.get(symbol) ?? null,
    };
  });

  const avg = avgRes.data ?? [];
  const index = cumulate(avg.map((a) => a.avg_ret)).slice(1);
  const ready = rows.filter((r) => r.sessions >= 120).length;
  return {
    snapshot: snap ? { ...snap.snapshot, quotes: [] } : null,
    fetchedAt: snap?.fetchedAt ?? null,
    stale: snap?.stale ?? false,
    marketHours: inMarketHours(Date.now(), await loadHolidays()),
    rows,
    aspiHistory: aspiRes.data ?? [],
    avgIndex: avg.map((a, i) => ({ date: a.date, value: index[i] ?? 100 })),
    forDate: forecasts.forDate,
    marketAvg: forecasts.map.get(MARKET_AVG) ?? null,
    marketAspi: forecasts.map.get(MARKET_ASPI) ?? null,
    progress: { total: rows.length, ready },
    failingEndpoints: (healthRes.data ?? []).length,
  };
}

export async function stockData(symbol: string) {
  const { data: sec, error } = await db.from("securities").select("symbol, name, type, sector").eq("symbol", symbol).maybeSingle();
  fail("Reading security", error);
  if (!sec) return null;
  const { data: prices, error: pricesError } = await db
    .from("daily_prices")
    .select("date, close, high, low, volume, turnover")
    .eq("symbol", symbol)
    .order("date", { ascending: false })
    .limit(260);
  fail("Reading prices", pricesError);
  const { data: pred, error: predError } = await db
    .from("predictions")
    .select("for_date, predicted_return_pct, lo_pct, hi_pct, backtest_hit_rate, n_validation, model_version")
    .eq("symbol", symbol)
    .order("for_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  fail("Reading prediction", predError);
  const snap = await getSnapshot();
  const quote = snap?.snapshot.quotes.find((q) => q.symbol === symbol) ?? null;
  return { security: sec, prices: (prices ?? []).reverse(), prediction: pred, quote, sessionDate: snap?.snapshot.sessionDate ?? null };
}

export async function predictionsData() {
  const learning = await learningData();
  const forecasts = await latestForecasts();
  const [secsRes, statsRes, runsRes] = await Promise.all([
    db.from("securities").select("symbol, name").eq("active", true).order("symbol").limit(1000),
    db.rpc("security_stats"),
    db.from("model_runs").select("id, created_at, model_version, for_date, n_predicted, n_skipped, report").order("created_at", { ascending: false }).limit(10),
  ]);
  fail("Reading securities", secsRes.error);
  fail("Reading history counts", statsRes.error);
  fail("Reading model runs", runsRes.error);
  const stats = new Map((statsRes.data ?? []).map((s) => [s.symbol, s]));
  const rows = (secsRes.data ?? []).map((s) => ({
    symbol: s.symbol,
    name: s.name,
    sessions: stats.get(s.symbol)?.sessions ?? 0,
    changes60: stats.get(s.symbol)?.changes_60 ?? 0,
    forecast: forecasts.map.get(s.symbol) ?? null,
  }));
  return {
    forDate: forecasts.forDate,
    createdAt: forecasts.createdAt,
    rows,
    marketAvg: forecasts.map.get(MARKET_AVG) ?? null,
    marketAspi: forecasts.map.get(MARKET_ASPI) ?? null,
    runs: runsRes.data ?? [],
    learning,
  };
}
