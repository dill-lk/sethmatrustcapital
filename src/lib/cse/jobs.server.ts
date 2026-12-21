// Server-only jobs: snapshot, history backfill, predictions and Telegram messages.
// Every write is an idempotent upsert, so a job can run twice without harm.
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import { cseGet, inBatches, type HealthRecord } from "./cse.server";
import {
  mergeVolumes,
  parseChartRows,
  parseContributors,
  parseDayVolumes,
  parseIndex,
  parseMarketSummary,
  parseSectors,
  parseStatus,
  parseStockId,
  parseTradeSummary,
  symbolType,
} from "./parsers";
import { DISCLAIMER, buildClosing, buildMorning, topMovers, type Signal } from "./messages";
import { writeFromFacts } from "./ai.server";
import { withoutDisclaimer } from "./bot";
import { completedSession, LEARNING_VERSION, trainAdaptive } from "./learning";
import { MODEL_VERSION, cumulate, predictSeries } from "./predict";
import { colomboDate, inMarketHours, isTradingDay, nextTradingDay, shouldSend, type MessageKind } from "./time";
import { MARKET_ASPI, MARKET_AVG, type Snapshot } from "./types";
import { dailyOutlook } from "./outlook.server";

const fail = (what: string, error: { message: string } | null): void => {
  if (error) throw new Error(`${what}: ${error.message}`);
};

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function loadHolidays(): Promise<Set<string>> {
  const { data, error } = await db.from("holidays").select("date");
  fail("Reading holidays", error);
  return new Set((data ?? []).map((h) => h.date));
}

export async function writeHealth(records: HealthRecord[]): Promise<void> {
  const byEndpoint = new Map<string, HealthRecord>();
  for (const r of records) {
    const prev = byEndpoint.get(r.endpoint);
    if (!prev || (prev.ok && !r.ok)) byEndpoint.set(r.endpoint, r);
  }
  const now = new Date().toISOString();
  const good = [...byEndpoint.values()].filter((r) => r.ok);
  const bad = [...byEndpoint.values()].filter((r) => !r.ok);
  if (good.length) {
    const { error } = await db
      .from("data_health")
      .upsert(good.map((r) => ({ endpoint: r.endpoint, ok: true, last_ok_at: now, updated_at: now })));
    if (error) console.error("[health]", error.message);
  }
  if (bad.length) {
    const { error } = await db.from("data_health").upsert(
      bad.map((r) => ({
        endpoint: r.endpoint,
        ok: false,
        last_error_at: now,
        error: r.error ?? "Unknown error",
        raw_sample: r.raw ?? null,
        updated_at: now,
      })),
    );
    if (error) console.error("[health]", error.message);
  }
}

export interface SnapshotResult {
  snapshot: Snapshot;
  fetchedAt: string;
  stale: boolean;
}

/** Fetches the market from CSE, stores the snapshot and, on a real session day, the daily rows. */
export async function refreshSnapshot(): Promise<SnapshotResult | null> {
  const health: HealthRecord[] = [];
  const [quotesRaw, volumes, aspiLive, snp, summary] = await Promise.all([
    cseGet("tradeSummary", {}, parseTradeSummary, health),
    cseGet("aspi", {}, parseDayVolumes, health),
    cseGet("aspiData", {}, parseIndex, health),
    cseGet("snpData", {}, parseIndex, health),
    cseGet("marketSummery", {}, parseMarketSummary, health),
  ]);
  const [status, breadth, sectors] = await Promise.all([
    cseGet("marketStatus", {}, parseStatus, health),
    cseGet("getContributors", {}, parseContributors, health),
    cseGet("allSectors", {}, parseSectors, health),
  ]);
  const aspi = aspiLive ?? (await cseGet("dailyMarketSummery", {}, parseIndex, health));
  await writeHealth(health);
  // The fallback is only called while the live index fails, so its old failure would show forever.
  if (aspiLive) await db.from("data_health").delete().eq("endpoint", "dailyMarketSummery").eq("ok", false);
  if (!quotesRaw || quotesRaw.length === 0) return null;

  const quotes = mergeVolumes(quotesRaw, volumes);
  // The session date comes from the exchange, never from the server clock.
  const sessionDate = summary?.tradeDateMs ? colomboDate(summary.tradeDateMs) : null;
  const snapshot: Snapshot = { quotes, aspi, snp, summary, status, breadth, sectors: sectors ?? [], sessionDate };
  const fetchedAt = new Date().toISOString();

  const snapWrite = await db
    .from("market_snapshot")
    .upsert({ id: 1, fetched_at: fetchedAt, session_date: sessionDate, data: snapshot as unknown as NonNullable<Json> });
  fail("Saving snapshot", snapWrite.error);

  for (const part of chunk(quotes, 500)) {
    const { error } = await db.from("securities").upsert(
      part.map((q) => ({
        symbol: q.symbol,
        ...(q.stockId !== null ? { stock_id: Math.round(q.stockId) } : {}),
        name: q.name,
        type: symbolType(q.symbol),
        active: true,
        updated_at: fetchedAt,
      })),
    );
    fail("Saving securities", error);
  }

  const holidays = await loadHolidays();
  if (sessionDate && isTradingDay(sessionDate, holidays)) {
    for (const part of chunk(quotes, 500)) {
      const { error } = await db.from("daily_prices").upsert(
        part.map((q) => ({
          symbol: q.symbol,
          date: sessionDate,
          close: q.price,
          final_close: completedSession(sessionDate, Date.now()),
          high: q.high,
          low: q.low,
          volume: q.volume,
          turnover: q.turnover,
        })),
      );
      fail("Saving daily prices", error);
    }
    const indexRows = [
      ...(aspi ? [{ code: "ASPI", date: sessionDate, value: aspi.value, change_pct: aspi.pct }] : []),
      ...(snp ? [{ code: "SPSL20", date: sessionDate, value: snp.value, change_pct: snp.pct }] : []),
    ];
    if (indexRows.length) {
      const { error } = await db.from("index_daily").upsert(indexRows);
      fail("Saving index history", error);
    }
  }
  return { snapshot, fetchedAt, stale: false };
}

/** Returns the cached snapshot, refreshing it when older than 25 s in market hours (15 min otherwise). */
export async function getSnapshot(): Promise<SnapshotResult | null> {
  const { data: row, error } = await db.from("market_snapshot").select("fetched_at, data").eq("id", 1).maybeSingle();
  fail("Reading snapshot", error);
  const now = Date.now();
  const limitMs = inMarketHours(now, await loadHolidays()) ? 25_000 : 15 * 60_000;
  if (row && now - Date.parse(row.fetched_at) <= limitMs) {
    return { snapshot: row.data as unknown as Snapshot, fetchedAt: row.fetched_at, stale: false };
  }
  try {
    const fresh = await refreshSnapshot();
    if (fresh) return fresh;
  } catch (e) {
    console.error("[snapshot]", e);
  }
  return row ? { snapshot: row.data as unknown as Snapshot, fetchedAt: row.fetched_at, stale: true } : null;
}

export interface BackfillResult {
  processed: number;
  storedRows: number;
  remaining: number;
  total: number;
  ready: number;
  failures: string[];
}

export async function runBackfill(batch = 6): Promise<BackfillResult> {
  const readSecs = async () => {
    const { data, error } = await db
      .from("securities")
      .select("symbol, stock_id, backfill_attempted_at")
      .eq("active", true)
      .order("symbol");
    fail("Reading securities", error);
    return data ?? [];
  };
  let secs = await readSecs();
  if (secs.length === 0) {
    await refreshSnapshot();
    secs = await readSecs();
  }
  const { data: stats, error: statsError } = await db.rpc("security_stats");
  fail("Reading history counts", statsError);
  const sessions = new Map((stats ?? []).map((s) => [s.symbol, s.sessions]));
  const cutoff = Date.now() - 7 * 86_400_000;
  const pending = secs.filter(
    (s) =>
      (sessions.get(s.symbol) ?? 0) < 120 &&
      (!s.backfill_attempted_at || Date.parse(s.backfill_attempted_at) < cutoff),
  );
  const targets = pending.slice(0, batch);
  const health: HealthRecord[] = [];
  const failures: string[] = [];
  let storedRows = 0;

  await inBatches(targets, 3, async (sec) => {
    let stockId = sec.stock_id;
    const fetchRows = async (id: number) =>
      (await cseGet("companyChartDataByStock", { stockId: String(id), period: "5" }, parseChartRows, health))?.rows ?? [];
    let rows = stockId !== null ? await fetchRows(stockId) : [];
    if (rows.length === 0) {
      const resolved = await cseGet("companyInfoSummery", { symbol: sec.symbol }, parseStockId, health);
      if (resolved !== null && resolved !== stockId) {
        stockId = Math.round(resolved);
        rows = await fetchRows(stockId);
      }
    }
    let problem: string | null = rows.length === 0 ? "The exchange returned no price history" : null;
    for (const part of chunk(rows, 500)) {
      const { error } = await db.from("daily_prices").upsert(
        part.map((r) => ({ symbol: sec.symbol, date: r.date, close: r.close, high: r.high, low: r.low, volume: r.volume, final_close: r.date < colomboDate(Date.now()) })),
      );
      if (error) problem = error.message;
      else storedRows += part.length;
    }
    if (problem) failures.push(`${sec.symbol}: ${problem}`);
    await db
      .from("securities")
      .update({ stock_id: stockId, backfill_attempted_at: new Date().toISOString(), backfill_error: problem })
      .eq("symbol", sec.symbol);
  });
  await writeHealth(health);
  const ready = secs.filter((s) => (sessions.get(s.symbol) ?? 0) >= 120).length;
  return {
    processed: targets.length,
    storedRows,
    remaining: pending.length - targets.length,
    total: secs.length,
    ready,
    failures,
  };
}

export interface PredictResult {
  ok: boolean;
  forDate: string | null;
  predicted: number;
  skipped: number;
  note: string | null;
}

export async function runPredict(): Promise<PredictResult> {
  const started = new Date().toISOString();
  const holidays = await loadHolidays();
  const { data: latest, error: latestError } = await db
    .from("daily_prices")
    .select("date")
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();
  fail("Reading latest session", latestError);
  if (!latest) return { ok: false, forDate: null, predicted: 0, skipped: 0, note: "No price history stored yet" };
  const lastDate = latest.date;
  if (!completedSession(lastDate, Date.now())) return { ok: false, forDate: null, predicted: 0, skipped: 0, note: "The current session is still open. Training and scoring wait until 15:00 Colombo time." };
  const scored = await db.rpc("score_prediction_learning", { _through: lastDate });
  fail("Scoring completed forecasts", scored.error);
  const forDate = nextTradingDay(lastDate, holidays);

  const { data: secs, error: secsError } = await db.from("securities").select("symbol").eq("active", true).order("symbol");
  fail("Reading securities", secsError);
  const skippedBy: Record<string, number> = {};
  const hits: number[] = [];
  const preds: number[] = [];
  const base = { for_date: forDate, model_version: LEARNING_VERSION, created_at: started };

  for (const part of chunk((secs ?? []).map((s) => s.symbol), 60)) {
    const { data: series, error } = await db.rpc("learning_price_series", { _symbols: part, _through: lastDate });
    fail("Reading price series", error);
    const evidence = await db.rpc("learning_candidates", { _symbols: part, _before: lastDate });
    fail("Reading model evidence", evidence.error);
    const ledger = [];
    const have = new Set((series ?? []).map((s) => s.symbol));
    for (const sym of part) if (!have.has(sym)) skippedBy["history"] = (skippedBy["history"] ?? 0) + 1;
    const rows = [];
    for (const s of series ?? []) {
      const lastSeen = s.dates[s.dates.length - 1] ?? "";
      const p = lastSeen !== lastDate ? ({ status: "skipped", reason: "stale" } as const) : trainAdaptive(s.closes, (evidence.data ?? []).filter(e => e.symbol === s.symbol));
      if (p.status === "skipped") {
        skippedBy[p.reason] = (skippedBy[p.reason] ?? 0) + 1;
        continue;
      }
      ledger.push({ symbol: s.symbol, for_date: forDate, trained_through: lastSeen, issued_at: started, model_version: LEARNING_VERSION,
        selected_model: p.selectedModel, selection_basis: p.selectionBasis, base_close: s.closes[s.closes.length - 1] ?? 0,
        predicted_pct: p.predPct, lo_pct: p.loPct, hi_pct: p.hiPct, candidates: p.candidates });
      preds.push(p.predPct);
      if (p.hitRate !== null) hits.push(p.hitRate);
      rows.push({
        ...base,
        symbol: s.symbol,
        predicted_return_pct: p.predPct,
        lo_pct: p.loPct,
        hi_pct: p.hiPct,
        backtest_hit_rate: p.hitRate,
        resid_std_pct: p.residStdPct,
        n_validation: p.nVal,
      });
    }
    if (ledger.length) {
      const saved = await db.from("prediction_learning").upsert(ledger, { onConflict: "symbol,for_date", ignoreDuplicates: true });
      fail("Preserving original forecasts", saved.error);
      // Keep the displayed estimate equal to the first issued forecast on repeated calculations.
      const originals = await db.from("prediction_learning").select("symbol,predicted_pct,lo_pct,hi_pct").eq("for_date", forDate).in("symbol", part);
      fail("Reading original forecasts", originals.error);
      for (const row of rows) {
        const original = originals.data?.find(o => o.symbol === row.symbol);
        if (original) { row.predicted_return_pct = original.predicted_pct; row.lo_pct = original.lo_pct; row.hi_pct = original.hi_pct; }
      }
    }
    if (rows.length) {
      const { error: upError } = await db.from("predictions").upsert(rows);
      fail("Saving predictions", upError);
    }
  }

  const marketRows = [];
  if (preds.length > 0) {
    const { data: avg, error } = await db.rpc("avg_stock_returns");
    fail("Reading average stock returns", error);
    const bt = predictSeries(cumulate((avg ?? []).map((a) => a.avg_ret)), []);
    const point = preds.reduce((s, v) => s + v, 0) / preds.length;
    if (bt.status === "ok") {
      const band = 1.28 * bt.residStdPct;
      marketRows.push({
        ...base,
        model_version: MODEL_VERSION,
        symbol: MARKET_AVG,
        predicted_return_pct: point,
        lo_pct: point - band,
        hi_pct: point + band,
        backtest_hit_rate: bt.hitRate,
        resid_std_pct: bt.residStdPct,
        n_validation: bt.nVal,
      });
    }
  }
  const { data: aspiHist, error: aspiError } = await db
    .from("index_daily")
    .select("value")
    .eq("code", "ASPI")
    .order("date", { ascending: true })
    .limit(1000);
  fail("Reading ASPI history", aspiError);
  const aspiPred = predictSeries((aspiHist ?? []).map((r) => r.value), []);
  if (aspiPred.status === "ok") {
    marketRows.push({
      ...base,
      model_version: MODEL_VERSION,
      symbol: MARKET_ASPI,
      predicted_return_pct: aspiPred.predPct,
      lo_pct: aspiPred.loPct,
      hi_pct: aspiPred.hiPct,
      backtest_hit_rate: aspiPred.hitRate,
      resid_std_pct: aspiPred.residStdPct,
      n_validation: aspiPred.nVal,
    });
  }
  if (marketRows.length) {
    const { error } = await db.from("predictions").upsert(marketRows);
    fail("Saving market forecast", error);
  }
  // Drop rows for this date that this run did not refresh (stocks that became illiquid).
  const cleanup = await db.from("predictions").delete().eq("for_date", forDate).lt("created_at", started);
  fail("Clearing old predictions", cleanup.error);

  const sorted = [...hits].sort((a, b) => a - b);
  const skipped = Object.values(skippedBy).reduce((s, v) => s + v, 0);
  const report = {
    lastSession: lastDate,
    scoredNow: scored.data ?? 0,
    method: "Blocked walk-forward tuning with a separate final test segment; live MAE selects the model after 20 outcomes",
    avgHitRate: hits.length ? hits.reduce((s, v) => s + v, 0) / hits.length : null,
    medianHitRate: sorted.length ? (sorted[Math.floor(sorted.length / 2)] ?? null) : null,
    atOrAbove52: hits.filter((h) => h >= 0.52).length,
    skippedBy,
    aspiSessions: (aspiHist ?? []).length,
    hasAspiForecast: aspiPred.status === "ok",
  };
  const run = await db.from("model_runs").insert({
    model_version: LEARNING_VERSION,
    for_date: forDate,
    n_predicted: preds.length,
    n_skipped: skipped,
    report: report as unknown as NonNullable<Json>,
  });
  fail("Saving model run", run.error);
  return { ok: true, forDate, predicted: preds.length, skipped, note: null };
}

export async function buildMorningText(): Promise<string> {
  const { data: latestPred } = await db
    .from("predictions")
    .select("for_date")
    .order("for_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  const forDate = latestPred?.for_date ?? null;
  const { data: rows, error } = forDate
    ? await db
        .from("predictions")
        .select("symbol, predicted_return_pct, lo_pct, hi_pct, backtest_hit_rate")
        .eq("for_date", forDate)
        .limit(1000)
    : { data: [], error: null };
  fail("Reading predictions", error);
  const { data: lastDay } = await db.from("daily_prices").select("date").order("date", { ascending: false }).limit(1).maybeSingle();
  const { data: aspi } = await db
    .from("index_daily")
    .select("value, change_pct")
    .eq("code", "ASPI")
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();
  const avg = (rows ?? []).find((r) => r.symbol === MARKET_AVG);
  const signals: Signal[] = (rows ?? [])
    .filter((r) => !r.symbol.startsWith("^"))
    .map((r) => ({ symbol: r.symbol, predPct: r.predicted_return_pct, hitRate: r.backtest_hit_rate }));
  return buildMorning({
    lastSessionDate: lastDay?.date ?? null,
    forDate,
    aspi: aspi ? { value: aspi.value, pct: aspi.change_pct } : null,
    avg: avg ? { predPct: avg.predicted_return_pct, loPct: avg.lo_pct, hiPct: avg.hi_pct, hitRate: avg.backtest_hit_rate } : null,
    signals,
  });
}

export async function buildClosingText(): Promise<{ text: string | null; sessionDate: string | null }> {
  const snap = await getSnapshot();
  if (!snap) return { text: null, sessionDate: null };
  const s = snap.snapshot;
  const { gainers, losers } = topMovers(s.quotes);
  const text = buildClosing({
    date: s.sessionDate ?? "an unknown session",
    aspi: s.aspi ? { value: s.aspi.value, pct: s.aspi.pct } : null,
    up: s.breadth?.up ?? s.quotes.filter((q) => q.pct > 0).length,
    down: s.breadth?.down ?? s.quotes.filter((q) => q.pct < 0).length,
    turnover: s.summary?.turnover ?? null,
    gainers,
    losers,
  });
  return { text, sessionDate: s.sessionDate };
}

const GATEWAY = "https://connector-gateway.lovable.dev/telegram";

function telegramHeaders(): Record<string, string> | null {
  const lovable = process.env["LOVABLE_API_KEY"];
  const key = process.env["TELEGRAM_API_KEY"];
  if (!lovable || !key) return null;
  return { Authorization: `Bearer ${lovable}`, "X-Connection-Api-Key": key, "Content-Type": "application/json" };
}

export const telegramConnected = (): boolean => telegramHeaders() !== null;

export async function getChatIds(): Promise<string[]> {
  const { data } = await db.from("app_settings").select("value").eq("key", "telegram_chat_ids").maybeSingle();
  return (data?.value ?? "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^-?\d+$/.test(s) || /^@\w+$/.test(s));
}

/** Calls one Telegram method. Returns the problem, or null when Telegram accepted it. */
export async function telegramCall(method: string, payload: Record<string, unknown>): Promise<string | null> {
  const headers = telegramHeaders();
  if (!headers) return "Telegram is not connected yet";
  try {
    const res = await fetch(`${GATEWAY}/${method}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await res.text();
    if (!res.ok || !/"ok"\s*:\s*true/.test(body)) {
      console.error(`[telegram] ${method} failed [${res.status}]: ${body}`);
      return `[${res.status}] ${body.slice(0, 200)}`;
    }
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

async function sendTelegram(text: string): Promise<string | null> {
  if (!telegramConnected()) return "Telegram is not connected yet";
  const chats = await getChatIds();
  if (chats.length === 0) return "No Telegram chat id is saved yet";
  const errors: string[] = [];
  for (const chat of chats) {
    const problem = await telegramCall("sendMessage", { chat_id: chat, text, disable_web_page_preview: true });
    if (problem) errors.push(`Chat ${chat}: ${problem}`);
  }
  return errors.length ? errors.join("; ") : null;
}

/** /start adds a chat to the daily messages and /stop removes it. */
export async function setChatSubscribed(chatId: string, on: boolean): Promise<void> {
  const current = await getChatIds();
  const next = on ? [...new Set([...current, chatId])] : current.filter((c) => c !== chatId);
  if (next.length === current.length) return;
  const { error } = await db.from("app_settings").upsert({ key: "telegram_chat_ids", value: next.join(", ") });
  fail("Saving Telegram chats", error);
  await audit(null, on ? "telegram_chat_joined" : "telegram_chat_left", chatId);
}

export interface SendResult {
  sent: boolean;
  skipped: string | null;
  error: string | null;
}

/** Builds, sends and logs a message. Scheduled runs skip weekends, holidays and non-session days. */
export async function sendKind(kind: MessageKind, test: boolean): Promise<SendResult> {
  const log = async (ok: boolean, payload: string, error: string | null): Promise<void> => {
    const { error: logError } = await db.from("message_log").insert({ kind: test ? `${kind}-test` : kind, ok, payload, error });
    if (logError) console.error("[message_log]", logError.message);
  };
  try {
    if (!test) {
      const todayStart = new Date(`${colomboDate(Date.now())}T00:00:00+05:30`).toISOString();
      const previous = await db.from("message_log").select("id").eq("kind", kind).eq("ok", true).neq("payload", "").gte("sent_at", todayStart).limit(1);
      fail("Checking previous delivery", previous.error);
      if (previous.data?.length) return { sent: false, skipped: "Already sent today", error: null };
    }
    let text: string | null;
    let sessionDate: string | null = null;
    if (kind === "closing") {
      const c = await buildClosingText();
      text = c.text;
      sessionDate = c.sessionDate;
    } else {
      text = await buildMorningText();
    }
    if (!test) {
      const decision = shouldSend(kind, Date.now(), await loadHolidays(), sessionDate);
      if (!decision.send) {
        await log(true, "", decision.reason);
        return { sent: false, skipped: decision.reason, error: null };
      }
    }
    if (text === null) {
      const error = "The exchange feed did not respond, so no summary could be built";
      await log(false, "", error);
      return { sent: false, skipped: null, error };
    }
    // Delivery never waits for an external AI model. Free-text bot replies still use AI.
    if (kind === "closing") {
      const outlook = await dailyOutlook();
      text = `${withoutDisclaimer(text)}\n\n${outlook.ready ? outlook.body : `Next-session forecasts are not ready from today's close yet.\n\n${DISCLAIMER}`}`;
    }
    const error = await sendTelegram(text);
    await log(error === null, text, error);
    return { sent: error === null, skipped: null, error };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await log(false, "", error);
    return { sent: false, skipped: null, error };
  }
}

export async function audit(userId: string | null, action: string, detail?: string): Promise<void> {
  const { error } = await db.from("audit_log").insert({ user_id: userId, action, detail: detail ?? null });
  if (error) console.error("[audit]", error.message);
}
