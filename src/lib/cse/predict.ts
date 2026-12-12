// Next-day return model: ridge regression on standardised features, validated in time
// order only (first 80% trains, last 20% validates). Nothing here ever shuffles rows.
export const MODEL_VERSION = "ridge-v1";
export const MIN_SESSIONS = 120;
export const MIN_CHANGES_60 = 8;
export const MIN_HIT_RATE = 0.52;
/** A hit-rate measured on fewer moving days than this is noise, so it is not reported. */
export const MIN_VALIDATION_DAYS = 20;
const LAMBDA = 10;
const LOOKBACK = 20;
const LIMIT_PCT = 10; // CSE daily price band

export interface Dataset {
  /** Feature rows; row k describes day idx[k] using only closes up to that day. */
  X: number[][];
  /** Next-day return (fraction) for each row; the last day has no target yet. */
  y: number[];
  idx: number[];
  last: number[] | null;
  useVolume: boolean;
}

const mean = (a: number[]): number => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const std = (a: number[]): number => {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1));
};

export function featuresAt(closes: number[], volumes: number[], i: number, useVolume: boolean): number[] {
  const c = (k: number): number => closes[k] as number;
  const ret = (k: number): number => c(i) / c(i - k) - 1;
  const daily: number[] = [];
  for (let k = i - 9; k <= i; k++) daily.push(c(k) / c(k - 1) - 1);
  const win = closes.slice(i - LOOKBACK + 1, i + 1);
  const f = [ret(1), ret(2), ret(5), ret(10), std(daily), c(i) / mean(win) - 1];
  if (useVolume) {
    const vm = mean(volumes.slice(i - LOOKBACK + 1, i + 1));
    f.push(vm > 0 ? (volumes[i] as number) / vm - 1 : 0);
  }
  return f;
}

export function buildDataset(closes: number[], volumes: number[]): Dataset {
  const n = closes.length;
  const withVol = volumes.length === n ? volumes.filter((v) => v > 0).length : 0;
  const useVolume = n > 0 && withVol / n >= 0.8;
  const X: number[][] = [];
  const y: number[] = [];
  const idx: number[] = [];
  for (let i = LOOKBACK; i < n - 1; i++) {
    X.push(featuresAt(closes, volumes, i, useVolume));
    y.push((closes[i + 1] as number) / (closes[i] as number) - 1);
    idx.push(i);
  }
  const last = n > LOOKBACK ? featuresAt(closes, volumes, n - 1, useVolume) : null;
  return { X, y, idx, last, useVolume };
}

interface Model {
  mu: number[];
  sd: number[];
  w: number[];
  b: number;
}

function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i] as number]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs((M[r] as number[])[col] as number) > Math.abs((M[piv] as number[])[col] as number)) piv = r;
    }
    const tmp = M[col] as number[];
    M[col] = M[piv] as number[];
    M[piv] = tmp;
    const prow = M[col] as number[];
    const p = prow[col] as number;
    if (Math.abs(p) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const row = M[r] as number[];
      const f = (row[col] as number) / p;
      if (f === 0) continue;
      for (let k = col; k <= n; k++) row[k] = (row[k] as number) - f * (prow[k] as number);
    }
  }
  return M.map((row, i) => {
    const p = row[i] as number;
    return Math.abs(p) < 1e-12 ? 0 : (row[n] as number) / p;
  });
}

export function fitRidge(X: number[][], y: number[]): Model {
  const d = X[0]?.length ?? 0;
  const mu: number[] = [];
  const sd: number[] = [];
  for (let j = 0; j < d; j++) {
    const col = X.map((r) => r[j] as number);
    mu.push(mean(col));
    sd.push(std(col) || 1);
  }
  const b = mean(y);
  const Z = X.map((r) => r.map((v, j) => (v - (mu[j] as number)) / (sd[j] as number)));
  const A: number[][] = Array.from({ length: d }, () => Array.from({ length: d }, () => 0));
  const rhs: number[] = Array.from({ length: d }, () => 0);
  Z.forEach((z, i) => {
    const yi = (y[i] as number) - b;
    for (let j = 0; j < d; j++) {
      rhs[j] = (rhs[j] as number) + (z[j] as number) * yi;
      const Aj = A[j] as number[];
      for (let k = 0; k < d; k++) Aj[k] = (Aj[k] as number) + (z[j] as number) * (z[k] as number);
    }
  });
  for (let j = 0; j < d; j++) (A[j] as number[])[j] = ((A[j] as number[])[j] as number) + LAMBDA;
  return { mu, sd, w: solve(A, rhs), b };
}

export function predictOne(m: Model, x: number[]): number {
  return m.b + x.reduce((s, v, j) => s + ((v - (m.mu[j] as number)) / (m.sd[j] as number)) * (m.w[j] as number), 0);
}

export interface Backtest {
  preds: number[];
  actual: number[];
  hitRate: number | null;
  residStd: number;
  nVal: number;
}

/** Trains on the first 80% of rows and scores the last 20%, in date order. */
export function backtest(X: number[][], y: number[]): Backtest {
  const split = Math.floor(X.length * 0.8);
  const model = fitRidge(X.slice(0, split), y.slice(0, split));
  const preds = X.slice(split).map((x) => predictOne(model, x));
  const actual = y.slice(split);
  let hits = 0;
  let counted = 0;
  const resid: number[] = [];
  actual.forEach((a, i) => {
    const p = preds[i] as number;
    resid.push(a - p);
    if (a !== 0) {
      counted++;
      if (Math.sign(p) === Math.sign(a)) hits++;
    }
  });
  return { preds, actual, hitRate: counted >= MIN_VALIDATION_DAYS ? hits / counted : null, residStd: std(resid), nVal: counted };
}

export function isLiquid(closes: number[]): { ok: boolean; reason: string | null } {
  if (closes.length < MIN_SESSIONS) return { ok: false, reason: "history" };
  const tail = closes.slice(-61);
  let changes = 0;
  for (let i = 1; i < tail.length; i++) if (tail[i] !== tail[i - 1]) changes++;
  if (changes < MIN_CHANGES_60) return { ok: false, reason: "illiquid" };
  return { ok: true, reason: null };
}

const clamp = (v: number): number => Math.max(-LIMIT_PCT, Math.min(LIMIT_PCT, v));

export type Prediction =
  | { status: "ok"; predPct: number; loPct: number; hiPct: number; hitRate: number | null; residStdPct: number; nVal: number }
  | { status: "skipped"; reason: string };

export function predictSeries(closes: number[], volumes: number[]): Prediction {
  if (closes.some((c) => !(c > 0))) return { status: "skipped", reason: "bad-data" };
  const liq = isLiquid(closes);
  if (!liq.ok) return { status: "skipped", reason: liq.reason ?? "illiquid" };
  const ds = buildDataset(closes, volumes);
  if (ds.X.length < 60 || !ds.last) return { status: "skipped", reason: "history" };
  const bt = backtest(ds.X, ds.y);
  const model = fitRidge(ds.X, ds.y);
  const predPct = clamp(predictOne(model, ds.last) * 100);
  const band = 1.28 * bt.residStd * 100;
  return {
    status: "ok",
    predPct,
    loPct: clamp(predPct - band),
    hiPct: clamp(predPct + band),
    hitRate: bt.hitRate,
    residStdPct: bt.residStd * 100,
    nVal: bt.nVal,
  };
}

/** Turns a daily return series into a price-like index starting at 100. */
export function cumulate(returns: number[]): number[] {
  const out: number[] = [100];
  for (const r of returns) out.push((out[out.length - 1] as number) * (1 + r));
  return out;
}
