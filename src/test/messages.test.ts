import { describe, expect, it } from "vitest";
import { DISCLAIMER, buildClosing, buildMorning, pickSignals } from "@/lib/cse/messages";
import { isTradingDay, nextTradingDay, shouldSend } from "@/lib/cse/time";

const at = (iso: string) => Date.parse(iso); // UTC instants; Colombo is UTC+5:30

describe("message formatters", () => {
  const signals = [
    { symbol: "AAA.N0000", predPct: 1.2, hitRate: 0.56 },
    { symbol: "BBB.N0000", predPct: 3.0, hitRate: 0.51 },
    { symbol: "CCC.X0000", predPct: -0.8, hitRate: 0.52 },
    { symbol: "DDD.N0000", predPct: -2.0, hitRate: null },
  ];

  it("lists only signals with a hit-rate of at least 52%", () => {
    const { up, down } = pickSignals(signals);
    expect(up.map((s) => s.symbol)).toEqual(["AAA.N0000"]);
    expect(down.map((s) => s.symbol)).toEqual(["CCC.X0000"]);
  });

  it("morning message shows hit-rates, the disclaimer, and no promises", () => {
    const text = buildMorning({
      lastSessionDate: "2026-12-11",
      forDate: "2026-12-14",
      aspi: { value: 20967.19, pct: 0.46 },
      avg: { predPct: 0.12, loPct: -0.9, hiPct: 1.14, hitRate: 0.54 },
      signals,
    });
    expect(text).toContain("Last session: 2026-12-11");
    expect(text).toContain("ASPI close: 20,967.19 ▲ +0.46%");
    expect(text).toContain("1. AAA.N0000 ▲ +1.20% (hit-rate 56%)");
    expect(text).not.toContain("BBB.N0000");
    expect(text.endsWith(DISCLAIMER)).toBe(true);
    expect(text).not.toMatch(/guaranteed|\bwill\b|undefined/i);
    expect(text).not.toContain("NaN");
  });

  it("morning message explains missing data instead of printing blanks", () => {
    const text = buildMorning({ lastSessionDate: null, forDate: null, aspi: null, avg: null, signals: [] });
    expect(text).toContain("not available yet");
    expect(text).not.toMatch(/NaN|undefined|null/);
  });

  it("closing message carries breadth, turnover in LKR millions, movers and the disclaimer", () => {
    const text = buildClosing({
      date: "2026-12-11",
      aspi: { value: 20967.19, pct: -0.46 },
      up: 118,
      down: 82,
      turnover: 2036586476.8,
      gainers: [{ symbol: "AAA.N0000", pct: 9.5, price: 12.5 }],
      losers: [],
    });
    expect(text).toContain("ASPI: 20,967.19 ▼ −0.46%");
    expect(text).toContain("Advancers 118 / Decliners 82");
    expect(text).toContain("Turnover: LKR 2,036.59 M");
    expect(text).toContain("1. AAA.N0000 ▲ +9.50% (12.50)");
    expect(text).toContain("None today.");
    expect(text.endsWith(DISCLAIMER)).toBe(true);
  });
});

describe("holiday and weekend skip logic", () => {
  const holidays = new Set(["2026-12-24"]);

  it("uses the Colombo date, not the UTC date", () => {
    // 2026-12-11 20:00 UTC is already Saturday 01:30 in Colombo.
    expect(shouldSend("morning", at("2026-12-11T20:00:00Z"), holidays, null).send).toBe(false);
    // Monday 09:00 Colombo is 03:30 UTC.
    expect(shouldSend("morning", at("2026-12-14T03:30:00Z"), holidays, null)).toEqual({ send: true, reason: null });
  });

  it("skips weekends and holidays", () => {
    expect(shouldSend("closing", at("2026-12-12T09:15:00Z"), holidays, "2026-12-11").reason).toBe("Skipped: weekend");
    expect(shouldSend("morning", at("2026-12-24T03:30:00Z"), holidays, null).reason).toBe("Skipped: CSE holiday");
  });

  it("skips the closing message when the exchange has no session for today", () => {
    expect(shouldSend("closing", at("2026-12-14T09:15:00Z"), holidays, "2026-12-11").send).toBe(false);
    expect(shouldSend("closing", at("2026-12-14T09:15:00Z"), holidays, "2026-12-14").send).toBe(true);
  });

  it("finds the next trading day across weekends and holidays", () => {
    expect(nextTradingDay("2026-12-11", holidays)).toBe("2026-12-14");
    expect(nextTradingDay("2026-12-23", holidays)).toBe("2026-12-25");
    expect(isTradingDay("2026-12-13", holidays)).toBe(false);
  });
});
