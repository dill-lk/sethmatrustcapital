// Tolerant parsers for the unofficial CSE API. Each throws an Error describing the
// shape problem; callers record it on the data health page instead of crashing.
import { z } from "zod";
import { colomboDate } from "./time";

export interface Quote {
  symbol: string;
  stockId: number | null;
  name: string;
  type: string;
  price: number;
  change: number;
  pct: number;
  prevClose: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  turnover: number | null;
  trades: number | null;
}
export interface IndexValue {
  value: number;
  change: number | null;
  pct: number | null;
}
export interface MarketSummary {
  turnover: number | null;
  shareVolume: number | null;
  trades: number | null;
  tradeDateMs: number | null;
  topSector: string | null;
}
export interface SectorRow {
  name: string;
  value: number | null;
  pct: number | null;
  turnover: number | null;
}
export interface HistoryRow {
  date: string;
  close: number;
  high: number | null;
  low: number | null;
  volume: number | null;
}

const Obj = z.record(z.string(), z.unknown());
type Rec = z.infer<typeof Obj>;

export function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}
const pos = (v: unknown): number | null => {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** Unwraps nested arrays ([[{...}]]) down to the first object. */
function firstObject(raw: unknown): Rec {
  let cur = raw;
  for (let i = 0; i < 4 && Array.isArray(cur); i++) cur = cur[0];
  const r = Obj.safeParse(cur);
  if (!r.success) throw new Error("Expected an object in the response");
  return r.data;
}

function listAt(raw: unknown, key: string): Rec[] {
  const top = Obj.safeParse(raw);
  if (!top.success) throw new Error("Expected an object in the response");
  const arr = z.array(z.unknown()).safeParse(top.data[key]);
  if (!arr.success) throw new Error(`Missing list "${key}" in the response`);
  const out: Rec[] = [];
  for (const item of arr.data) {
    const r = Obj.safeParse(item);
    if (r.success) out.push(r.data);
  }
  return out;
}

/** Share class from the full symbol suffix: N voting, X non-voting, R rights, and so on. */
export function symbolType(symbol: string): string {
  const suffix = symbol.split(".")[1] ?? "";
  return suffix.charAt(0).toUpperCase() || "N";
}

export function parseTradeSummary(raw: unknown): Quote[] {
  const rows = listAt(raw, "reqTradeSummery");
  const out: Quote[] = [];
  for (const r of rows) {
    const symbol = str(r["symbol"]);
    const price = pos(r["price"]) ?? pos(r["closingPrice"]) ?? pos(r["previousClose"]);
    if (!symbol || price === null) continue;
    const prevClose = pos(r["previousClose"]);
    const change = num(r["change"]) ?? (prevClose !== null ? price - prevClose : 0);
    const pct = num(r["percentageChange"]) ?? (prevClose !== null ? (change / prevClose) * 100 : 0);
    out.push({
      symbol,
      stockId: num(r["id"]),
      name: str(r["name"]) ?? symbol,
      type: symbolType(symbol),
      price,
      change,
      pct,
      prevClose,
      high: pos(r["high"]),
      low: pos(r["low"]),
      // `quantity` is the last trade size, never the day volume, so it is not read here.
      volume: num(r["sharevolume"]),
      turnover: num(r["turnover"]),
      trades: num(r["tradevolume"]),
    });
  }
  if (rows.length > 0 && out.length === 0) throw new Error("No usable rows in reqTradeSummery");
  return out;
}

export interface DayVolume {
  volume: number | null;
  turnover: number | null;
  trades: number | null;
}
export function parseDayVolumes(raw: unknown): Map<string, DayVolume> {
  const map = new Map<string, DayVolume>();
  for (const r of listAt(raw, "reqASPIIndices")) {
    const symbol = str(r["symbol"]);
    if (!symbol) continue;
    map.set(symbol, { volume: num(r["sharevolume"]), turnover: num(r["turnover"]), trades: num(r["tradevolume"]) });
  }
  return map;
}

export function mergeVolumes(quotes: Quote[], volumes: Map<string, DayVolume> | null): Quote[] {
  if (!volumes) return quotes;
  return quotes.map((q) => {
    const v = volumes.get(q.symbol);
    if (!v) return q;
    return { ...q, volume: v.volume ?? q.volume, turnover: v.turnover ?? q.turnover, trades: v.trades ?? q.trades };
  });
}

export function parseIndex(raw: unknown): IndexValue {
  const o = firstObject(raw);
  const value = pos(o["value"]) ?? pos(o["indexValue"]);
  if (value === null) throw new Error("Index response has no value");
  const change = num(o["change"]);
  let pct = num(o["percentage"]) ?? num(o["percentageChange"]) ?? num(o["changePercentage"]);
  if (pct === null && change !== null && value - change > 0) pct = (change / (value - change)) * 100;
  return { value, change, pct };
}

export function parseMarketSummary(raw: unknown): MarketSummary {
  const o = firstObject(raw);
  const s: MarketSummary = {
    turnover: num(o["tradeVolume"]),
    shareVolume: num(o["shareVolume"]),
    trades: num(o["trades"]),
    tradeDateMs: pos(o["tradeDate"]),
    topSector: str(o["topSector"]),
  };
  if (s.turnover === null && s.tradeDateMs === null) throw new Error("Market summary has no turnover or trade date");
  return s;
}

export function parseStatus(raw: unknown): { open: boolean; label: string } {
  const label = str(firstObject(raw)["status"]);
  if (!label) throw new Error("Market status is missing");
  return { open: /open/i.test(label) && !/closed/i.test(label), label };
}

export function parseContributors(raw: unknown): { up: number; down: number } {
  const o = firstObject(raw);
  const up = num(o["reqPositiveCount"]);
  const down = num(o["reqNegativeCount"]);
  if (up === null || down === null) throw new Error("Breadth counts are missing");
  return { up, down };
}

export function parseSectors(raw: unknown): SectorRow[] {
  const arr = z.array(z.unknown()).safeParse(Array.isArray(raw) ? raw : (Obj.safeParse(raw).data?.["reqSectors"] ?? null));
  if (!arr.success) throw new Error("Expected a list of sectors");
  const out: SectorRow[] = [];
  for (const item of arr.data) {
    const r = Obj.safeParse(item);
    if (!r.success) continue;
    const name = str(r.data["name"]) ?? str(r.data["indexName"]);
    if (!name || /S&P SL20|ALL SHARE/i.test(name)) continue;
    out.push({
      name,
      value: pos(r.data["indexValue"]) ?? pos(r.data["value"]),
      pct: num(r.data["percentage"]) ?? num(r.data["changePercentage"]),
      turnover: num(r.data["sectorTurnoverToday"]) ?? num(r.data["turnover"]),
    });
  }
  return out;
}

export function parseStockId(raw: unknown): number | null {
  const top = Obj.safeParse(raw);
  if (!top.success) throw new Error("Expected an object in the response");
  const info = Obj.safeParse(top.data["reqSymbolInfo"]);
  // reqSymbolBetaInfo.securityId is a different id and returns an empty chart: never use it.
  return info.success ? pos(info.data["id"]) : null;
}

const MIN_MS = Date.UTC(2000, 0, 1);
const MAX_MS = Date.UTC(2100, 0, 1);
function toDate(v: unknown): string | null {
  let ms: number | null = null;
  if (typeof v === "number" && Number.isFinite(v)) ms = v < 1e11 ? v * 1000 : v;
  else if (typeof v === "string" && v.trim() !== "") {
    const s = v.trim();
    if (/^\d+(\.\d+)?$/.test(s)) {
      const n = Number(s);
      ms = n < 1e11 ? n * 1000 : n;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      return s;
    } else {
      const p = Date.parse(s);
      ms = Number.isNaN(p) ? null : p;
    }
  }
  if (ms === null || ms < MIN_MS || ms > MAX_MS) return null;
  return colomboDate(ms);
}

export function parseChartRows(raw: unknown): { rows: HistoryRow[]; firstRaw: unknown; dropped: number } {
  const list = listAt(raw, "chartData");
  const byDate = new Map<string, HistoryRow>();
  let dropped = 0;
  for (const r of list) {
    const close = pos(r["c"]) ?? pos(r["p"]) ?? pos(r["pc"]);
    let date = toDate(r["t"]);
    if (date === null) {
      for (const [k, v] of Object.entries(r)) {
        if (["h", "l", "o", "c", "p", "pc", "q", "v", "s", "id"].includes(k)) continue;
        date = toDate(v);
        if (date !== null) break;
      }
    }
    if (close === null || date === null) {
      dropped++;
      continue;
    }
    byDate.set(date, { date, close, high: pos(r["h"]), low: pos(r["l"]), volume: num(r["q"]) ?? num(r["v"]) });
  }
  const rows = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (list.length > 0 && rows.length === 0) throw new Error("No chart row could be parsed (no close or date found)");
  return { rows, firstRaw: list[0] ?? null, dropped };
}
