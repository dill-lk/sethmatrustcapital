// Telegram message text. The preview page and the scheduled jobs both call these, so
// what is previewed is exactly what is sent.
import { MIN_HIT_RATE } from "./predict";

export const DISCLAIMER = "Statistical estimate, not financial advice.";

export interface Signal {
  symbol: string;
  predPct: number;
  hitRate: number | null;
}
export interface Mover {
  symbol: string;
  pct: number;
  price: number;
}

export const arrow = (v: number): string => (v > 0 ? "▲" : v < 0 ? "▼" : "■");
export const signed = (v: number, digits = 2): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}%`;
const n2 = (v: number): string => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hit = (h: number | null): string => (h === null ? "hit-rate n/a" : `hit-rate ${(h * 100).toFixed(0)}%`);

/** Only signals whose backtest hit-rate clears the bar are ever listed. */
export function pickSignals(all: Signal[], count = 5): { up: Signal[]; down: Signal[] } {
  const ok = all.filter((s) => s.hitRate !== null && s.hitRate >= MIN_HIT_RATE);
  const up = ok.filter((s) => s.predPct > 0).sort((a, b) => b.predPct - a.predPct).slice(0, count);
  const down = ok.filter((s) => s.predPct < 0).sort((a, b) => a.predPct - b.predPct).slice(0, count);
  return { up, down };
}

export interface MorningInput {
  lastSessionDate: string | null;
  forDate: string | null;
  aspi: { value: number; pct: number | null } | null;
  avg: { predPct: number; loPct: number; hiPct: number; hitRate: number | null } | null;
  signals: Signal[];
}

export function buildMorning(m: MorningInput): string {
  const lines: string[] = [`CSE morning estimate${m.forDate ? ` for ${m.forDate}` : ""}`];
  lines.push(m.lastSessionDate ? `Last session: ${m.lastSessionDate}` : "Last session: not recorded yet");
  if (m.aspi) {
    lines.push(`ASPI close: ${n2(m.aspi.value)}${m.aspi.pct !== null ? ` ${arrow(m.aspi.pct)} ${signed(m.aspi.pct)}` : ""}`);
  }
  lines.push("");
  if (m.avg) {
    lines.push(
      `Average stock estimate: ${arrow(m.avg.predPct)} ${signed(m.avg.predPct)} (80% range ${signed(m.avg.loPct)} to ${signed(m.avg.hiPct)}, ${hit(m.avg.hitRate)})`,
    );
  } else {
    lines.push("Average stock estimate: not available yet (price history is still building).");
  }
  const { up, down } = pickSignals(m.signals);
  const list = (title: string, items: Signal[]): void => {
    lines.push("", title);
    if (items.length === 0) lines.push(`None with a backtest hit-rate of ${(MIN_HIT_RATE * 100).toFixed(0)}% or more.`);
    items.forEach((s, i) => lines.push(`${i + 1}. ${s.symbol} ${arrow(s.predPct)} ${signed(s.predPct)} (${hit(s.hitRate)})`));
  };
  list("Strongest up signals", up);
  list("Strongest down signals", down);
  lines.push("", DISCLAIMER);
  return lines.join("\n");
}

export interface ClosingInput {
  date: string;
  aspi: { value: number; pct: number | null } | null;
  up: number | null;
  down: number | null;
  turnover: number | null;
  gainers: Mover[];
  losers: Mover[];
}

export function buildClosing(c: ClosingInput): string {
  const lines: string[] = [`CSE closing summary for ${c.date}`];
  lines.push(
    c.aspi
      ? `ASPI: ${n2(c.aspi.value)}${c.aspi.pct !== null ? ` ${arrow(c.aspi.pct)} ${signed(c.aspi.pct)}` : ""}`
      : "ASPI: not available from the exchange feed",
  );
  if (c.up !== null && c.down !== null) lines.push(`Advancers ${c.up} / Decliners ${c.down}`);
  if (c.turnover !== null) lines.push(`Turnover: LKR ${n2(c.turnover / 1e6)} M`);
  const list = (title: string, items: Mover[]): void => {
    lines.push("", title);
    if (items.length === 0) lines.push("None today.");
    items.forEach((s, i) => lines.push(`${i + 1}. ${s.symbol} ${arrow(s.pct)} ${signed(s.pct)} (${n2(s.price)})`));
  };
  list("Top gainers", c.gainers);
  list("Top losers", c.losers);
  lines.push("", DISCLAIMER);
  return lines.join("\n");
}

export function topMovers(quotes: { symbol: string; pct: number; price: number; trades: number | null }[], count = 5): { gainers: Mover[]; losers: Mover[] } {
  const traded = quotes.filter((q) => (q.trades ?? 0) > 0);
  const gainers = traded.filter((q) => q.pct > 0).sort((a, b) => b.pct - a.pct).slice(0, count);
  const losers = traded.filter((q) => q.pct < 0).sort((a, b) => a.pct - b.pct).slice(0, count);
  return { gainers, losers };
}
