// Telegram bot: command parsing, plain-text replies and the checks applied to AI-written text.
// Pure logic, shared by the webhook and the tests.
import { DISCLAIMER, arrow, signed, topMovers } from "./messages";
import type { SectorRow } from "./parsers";
import type { Forecast, Snapshot } from "./types";

export type Command =
  | { kind: "start" | "stop" | "help" | "summary" | "top" | "sectors" | "today" }
  | { kind: "predict"; query: string }
  | { kind: "ask"; text: string }
  | { kind: "unknown"; name: string };

const ALIASES: Record<string, "start" | "stop" | "help" | "summary" | "top" | "sectors" | "today" | "predict"> = {
  start: "start",
  stop: "stop",
  help: "help",
  summary: "summary",
  market: "summary",
  movers: "summary",
  top: "top",
  signals: "top",
  predictions: "top",
  sectors: "sectors",
  today: "today",
  daily: "today",
  brief: "today",
  predict: "predict",
  p: "predict",
  stock: "predict",
};

export function parseCommand(text: string): Command {
  const t = text.trim();
  const m = /^\/([A-Za-z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/.exec(t);
  if (!m) return { kind: "ask", text: t };
  const name = (m[1] ?? "").toLowerCase();
  const kind = ALIASES[name];
  if (!kind) return { kind: "unknown", name };
  if (kind === "predict") return { kind: "predict", query: (m[2] ?? "").trim() };
  return { kind };
}

export interface SecurityName {
  symbol: string;
  name: string;
}

// Tickers that are also everyday words; in a free-text question they count only when typed in capitals.
const COMMON_WORDS = new Set([
  "ALL", "AND", "ANY", "ARE", "ASK", "BIG", "BUY", "CAN", "CARE", "DAY", "FOR", "GOOD", "HAS", "HOW", "LION", "NOW", "ONE",
  "OUR", "OUT", "SELL", "SUN", "THE", "TILE", "TOP", "WHAT", "WHY", "YOU",
]);

const ticker = (symbol: string): string => symbol.split(".")[0] ?? symbol;
const isOrdinary = (symbol: string): boolean => /\.N\d{4}$/.test(symbol);

/** Finds the securities a message refers to, by full symbol, ticker or a distinctive word of the company name. */
export function findSymbols(text: string, securities: SecurityName[], explicit: boolean, max = 3): string[] {
  const found: string[] = [];
  const add = (symbol: string): void => {
    if (!found.includes(symbol) && found.length < max) found.push(symbol);
  };
  const bySymbol = new Map(securities.map((s) => [s.symbol.toUpperCase(), s.symbol]));
  const byTicker = new Map<string, string>();
  for (const s of securities) {
    const t = ticker(s.symbol).toUpperCase();
    if (!byTicker.has(t) || isOrdinary(s.symbol)) byTicker.set(t, s.symbol);
  }
  const tokens = text.split(/[^A-Za-z0-9.]+/).map((t) => t.replace(/^\.+|\.+$/g, "")).filter(Boolean);
  for (const raw of tokens) {
    const up = raw.toUpperCase();
    const full = bySymbol.get(up);
    if (full) {
      add(full);
      continue;
    }
    const t = byTicker.get(up);
    if (t && (explicit || raw === up || !COMMON_WORDS.has(up))) {
      add(t);
      continue;
    }
    if (up.length < 4 || !/^[A-Z]+$/.test(up)) continue;
    const named = securities.filter((s) => s.name.toUpperCase().split(/[^A-Z0-9]+/).includes(up));
    const tickers = new Set(named.map((s) => ticker(s.symbol)));
    // A word shared by many companies ("LANKA", "BANK") identifies none of them.
    if (tickers.size === 1) add(named.find((s) => isOrdinary(s.symbol))?.symbol ?? named[0]?.symbol ?? "");
  }
  return found.filter(Boolean);
}

const n2 = (v: number): string => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = (v: number): string => v.toLocaleString("en-US", { maximumFractionDigits: 0 });

export function helpText(): string {
  return [
    "Here is what you can ask me:",
    "",
    "/today – today's market brief in plain words",
    "/summary – indices, turnover and the day's top movers",
    "/predict JKH – price and next-session estimate for one stock",
    "/top – strongest up and down estimates",
    "/sectors – best and worst sectors",
    "/stop – stop the daily messages (/start turns them back on)",
    "",
    "Or just type a question, like \"how is Sampath doing?\"",
    "",
    DISCLAIMER,
  ].join("\n");
}

export function marketText(s: Snapshot): string {
  const lines: string[] = [`CSE market${s.sessionDate ? ` · session ${s.sessionDate}` : ""}${s.status ? ` · ${s.status.label}` : ""}`];
  const index = (label: string, v: Snapshot["aspi"]): void => {
    if (v) lines.push(`${label}: ${n2(v.value)}${v.pct !== null ? ` ${arrow(v.pct)} ${signed(v.pct)}` : ""}`);
  };
  index("ASPI", s.aspi);
  index("S&P SL20", s.snp);
  const up = s.breadth?.up ?? s.quotes.filter((q) => q.pct > 0).length;
  const down = s.breadth?.down ?? s.quotes.filter((q) => q.pct < 0).length;
  lines.push(`Advancers ${up} / Decliners ${down}`);
  if (s.summary?.turnover != null) lines.push(`Turnover: LKR ${n2(s.summary.turnover / 1e6)} M`);
  if (s.summary?.trades != null) lines.push(`Trades: ${n0(s.summary.trades)}`);
  const { gainers, losers } = topMovers(s.quotes, 3);
  const list = (title: string, items: typeof gainers): void => {
    lines.push("", title);
    if (items.length === 0) lines.push("None in this session.");
    items.forEach((m, i) => lines.push(`${i + 1}. ${m.symbol} ${arrow(m.pct)} ${signed(m.pct)} (${n2(m.price)})`));
  };
  list("Top gainers", gainers);
  list("Top losers", losers);
  lines.push("", DISCLAIMER);
  return lines.join("\n");
}

export function sectorsText(sectors: SectorRow[], count = 5): string {
  const rated = sectors.filter((s): s is SectorRow & { pct: number } => s.pct !== null);
  if (rated.length === 0) return `The exchange feed has no sector figures right now.\n\n${DISCLAIMER}`;
  const sorted = [...rated].sort((a, b) => b.pct - a.pct);
  const line = (s: SectorRow & { pct: number }, i: number): string => `${i + 1}. ${s.name} ${arrow(s.pct)} ${signed(s.pct)}`;
  const best = sorted.slice(0, count);
  const worst = sorted.slice(-count).reverse().filter((s) => !best.includes(s));
  const lines = ["Strongest sectors", ...best.map(line)];
  if (worst.length) lines.push("", "Weakest sectors", ...worst.map(line));
  lines.push("", DISCLAIMER);
  return lines.join("\n");
}

export interface StockCardInput {
  symbol: string;
  name: string;
  price: number | null;
  pct: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  turnover: number | null;
  w1Pct: number | null;
  m1Pct: number | null;
  forDate: string | null;
  forecast: Forecast | null;
}

export function stockCard(c: StockCardInput): string {
  const lines: string[] = [`${c.symbol} · ${c.name}`];
  if (c.price === null) lines.push("Price: no price recorded yet");
  else lines.push(`Price: ${n2(c.price)}${c.pct !== null ? ` ${arrow(c.pct)} ${signed(c.pct)} in the latest session` : ""}`);
  if (c.low !== null && c.high !== null) lines.push(`Day range: ${n2(c.low)} to ${n2(c.high)}`);
  if (c.volume !== null) lines.push(`Volume: ${n0(c.volume)} shares`);
  if (c.turnover !== null) lines.push(`Turnover: LKR ${n2(c.turnover / 1e6)} M`);
  const past: string[] = [];
  if (c.w1Pct !== null) past.push(`1 week ${signed(c.w1Pct)}`);
  if (c.m1Pct !== null) past.push(`1 month ${signed(c.m1Pct)}`);
  if (past.length) lines.push(`Past change: ${past.join(", ")}`);
  lines.push("");
  if (c.forecast) {
    const f = c.forecast;
    lines.push(`Estimate${c.forDate ? ` for ${c.forDate}` : ""}: ${arrow(f.predPct)} ${signed(f.predPct)}`);
    lines.push(`80% range: ${signed(f.loPct)} to ${signed(f.hiPct)}`);
    lines.push(
      f.hitRate === null
        ? "Hit-rate: not measured (too few moving days in testing)"
        : `Hit-rate: ${(f.hitRate * 100).toFixed(0)}% (how often the direction was right in testing)`,
    );
  } else {
    lines.push("Estimate: none yet. This stock does not have enough steady trading history.");
  }
  lines.push("", DISCLAIMER);
  return lines.join("\n");
}

/** Removes the disclaimer line so several texts can be joined into one fact sheet. */
export const withoutDisclaimer = (text: string): string => text.split(DISCLAIMER).join("").trim();

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const numbersIn = (text: string): { value: number; decimals: number }[] =>
  (text.match(NUMBER) ?? []).map((raw) => {
    const clean = raw.replace(/,/g, "");
    return { value: Number(clean), decimals: clean.includes(".") ? clean.length - clean.indexOf(".") - 1 : 0 };
  });

/**
 * AI-written text is only sent when it passes this check. Returns the problem, or null when the text is usable:
 * no promise wording, and every figure is one from the fact sheet (exact, or rounded from it).
 */
export function checkAiReply(reply: string, facts: string): string | null {
  const text = reply.trim();
  if (text.length < 20) return "the reply was empty";
  if (text.length > 1800) return "the reply was too long";
  if (/\bwill\b/i.test(text) || /guarant/i.test(text)) return 'the reply used "will" or "guaranteed" about the market';
  const known = numbersIn(facts).map((n) => n.value);
  for (const n of numbersIn(text)) {
    if (n.decimals === 0 && n.value <= 12) continue; // small counts such as "top 3"
    const tolerance = 0.5 * 10 ** -n.decimals + 1e-9;
    if (!known.some((k) => Math.abs(k - n.value) <= tolerance)) return `the figure ${n.value} is not in the recorded data`;
  }
  return null;
}

/** Plain text for Telegram: no markdown marks, one disclaimer at the end. */
export function finishAiText(reply: string): string {
  const body = withoutDisclaimer(reply)
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*#+\s*/gm, "")
    .replace(/^\s*[*-]\s+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return `${body}\n\n${DISCLAIMER}`;
}

export const BOT_VOICE = [
  "You are the Telegram assistant of Sethma Trust Capital and you cover the Colombo Stock Exchange (CSE).",
  "Sound like a friendly, sharp market analyst talking to a client: natural flowing sentences, warm, direct, no lists, no markdown, no headings.",
  "Use ONLY the FACTS given in the message. Copy every figure exactly as written there and never work out or invent a figure.",
  "If the facts do not cover the question, say so plainly and suggest /predict with a stock code, /summary or /top.",
  'The "estimate" figures are next-session statistical estimates from a simple model. Describe them with words like "leans", "suggests", "may" or "could", and mention the hit-rate when you quote one.',
  'Never use the words "will" or "guaranteed". Never tell anyone to buy, sell or hold.',
  "Reply in the language the person wrote in: English, Sinhala, or Sinhala typed in English letters.",
  "Do not add a disclaimer; one is added for you.",
].join("\n");
