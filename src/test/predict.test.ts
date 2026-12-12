import { describe, expect, it } from "vitest";
import { backtest, buildDataset, featuresAt, isLiquid, predictSeries } from "@/lib/cse/predict";

// Deterministic pseudo-random walk so the tests never depend on Math.random.
function walk(n: number, seed = 7): { closes: number[]; volumes: number[] } {
  let s = seed;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  const closes = [100];
  const volumes = [1000];
  for (let i = 1; i < n; i++) {
    closes.push((closes[i - 1] as number) * (1 + (rnd() - 0.5) * 0.04));
    volumes.push(500 + Math.floor(rnd() * 1000));
  }
  return { closes, volumes };
}

describe("prediction engine", () => {
  it("builds each day's features from that day and earlier only (no look-ahead)", () => {
    const { closes, volumes } = walk(200);
    const full = buildDataset(closes, volumes);
    const k = 120;
    const row = full.idx.indexOf(k);
    const truncated = featuresAt(closes.slice(0, k + 1), volumes.slice(0, k + 1), k, full.useVolume);
    expect(full.X[row]).toEqual(truncated);
    const changed = [...closes];
    for (let i = k + 1; i < changed.length; i++) changed[i] = (changed[i] as number) * 3;
    expect(buildDataset(changed, volumes).X[row]).toEqual(full.X[row]);
    expect(full.y[row]).toBeCloseTo((closes[k + 1] as number) / (closes[k] as number) - 1, 12);
  });

  it("validation predictions do not depend on validation outcomes", () => {
    const { closes, volumes } = walk(220);
    const ds = buildDataset(closes, volumes);
    const split = Math.floor(ds.X.length * 0.8);
    const tampered = ds.y.map((v, i) => (i >= split ? v * -5 + 0.01 : v));
    expect(backtest(ds.X, tampered).preds).toEqual(backtest(ds.X, ds.y).preds);
  });

  it("skips stocks with under 120 sessions or fewer than 8 price changes in 60 sessions", () => {
    expect(predictSeries(walk(119).closes, [])).toEqual({ status: "skipped", reason: "history" });
    const flat = [...walk(150).closes.slice(0, 90), ...Array.from({ length: 60 }, () => 50)];
    expect(isLiquid(flat)).toEqual({ ok: false, reason: "illiquid" });
    expect(predictSeries(flat, [])).toEqual({ status: "skipped", reason: "illiquid" });
  });

  it("reports no hit-rate when fewer than 20 validation days had a price move", () => {
    const X = Array.from({ length: 100 }, (_, i) => [Math.sin(i), Math.cos(i * 1.3)]);
    const y = X.map((_, i) => (i >= 80 && i < 99 ? (i % 2 ? 0.01 : -0.01) : i < 80 ? Math.sin(i * 0.7) * 0.01 : 0));
    const few = backtest(X, y);
    expect(few.nVal).toBe(19);
    expect(few.hitRate).toBeNull();
    expect(backtest(X, y.map((v, i) => (i === 99 ? 0.01 : v))).hitRate).not.toBeNull();
  });

  it("returns a finite estimate inside the ±10% band with an 80% range around it", () => {
    const { closes, volumes } = walk(250);
    const p = predictSeries(closes, volumes);
    expect(p.status).toBe("ok");
    if (p.status !== "ok") return;
    expect(Number.isFinite(p.predPct)).toBe(true);
    expect(Math.abs(p.predPct)).toBeLessThanOrEqual(10);
    expect(p.loPct).toBeLessThanOrEqual(p.predPct);
    expect(p.hiPct).toBeGreaterThanOrEqual(p.predPct);
    expect(p.loPct).toBeGreaterThanOrEqual(-10);
    expect(p.hiPct).toBeLessThanOrEqual(10);
    expect(p.hitRate).toBeGreaterThanOrEqual(0);
    expect(p.hitRate).toBeLessThanOrEqual(1);
  });
});
