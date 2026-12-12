import { describe, expect, it } from "vitest";
import { mergeVolumes, parseChartRows, parseDayVolumes, parseIndex, parseMarketSummary, parseStockId, parseTradeSummary, symbolType } from "@/lib/cse/parsers";
import { parseHistoryCsv } from "@/lib/cse/csv";

describe("CSE parsers", () => {
  it("reads the observed chart shape: close in p, date in t as epoch ms", () => {
    const { rows } = parseChartRows({ chartData: [{ h: 21.4, l: 21, o: null, q: 3086559, p: 21.1, c: null, pc: null, t: 1765737000000, id: 297 }] });
    expect(rows).toEqual([{ date: "2025-12-15", close: 21.1, high: 21.4, low: 21, volume: 3086559 }]);
  });

  it("prefers c, then p, then pc, whichever is above zero", () => {
    const { rows } = parseChartRows({
      chartData: [
        { c: 10, p: 11, pc: 12, t: "2025-01-02" },
        { c: 0, p: 11, pc: 12, t: "2025-01-03" },
        { c: null, p: 0, pc: 12, t: "2025-01-06" },
      ],
    });
    expect(rows.map((r) => r.close)).toEqual([10, 11, 12]);
  });

  it("accepts epoch seconds, ISO strings and a date in another field, and dedupes by date", () => {
    const { rows } = parseChartRows({
      chartData: [
        { p: 5, t: 1765737000, v: 100 },
        { p: 6, t: "2025-12-16T04:00:00Z" },
        { p: 7, tradeDate: 1765909800000 },
        { p: 8, t: 1765909900000 },
      ],
    });
    expect(rows.map((r) => [r.date, r.close])).toEqual([
      ["2025-12-15", 5],
      ["2025-12-16", 6],
      ["2025-12-17", 8],
    ]);
    expect(rows[0]?.volume).toBe(100);
  });

  it("drops rows with no close or date, and fails loudly when nothing parses", () => {
    expect(parseChartRows({ chartData: [{ p: 5, t: 1765737000000 }, { p: 0, t: 1765823400000 }, { p: 4 }] }).dropped).toBe(2);
    expect(() => parseChartRows({ chartData: [{ foo: "bar" }] })).toThrow();
    expect(() => parseChartRows({ nope: [] })).toThrow();
  });

  it("never uses quantity as day volume, and merges real volume by full symbol", () => {
    const quotes = parseTradeSummary({
      reqTradeSummery: [
        { id: 1, symbol: "ABC.N0000", name: "ABC PLC", price: 10, change: 0.5, percentageChange: 5.26, previousClose: 9.5, quantity: 7 },
        { id: 2, symbol: "ABC.X0000", name: "ABC PLC", price: 8, previousClose: 8, quantity: 3 },
        { id: 3, symbol: "BAD.N0000", price: 0 },
      ],
    });
    expect(quotes.map((q) => q.symbol)).toEqual(["ABC.N0000", "ABC.X0000"]);
    expect(quotes[0]?.volume).toBeNull();
    const merged = mergeVolumes(quotes, parseDayVolumes({ reqASPIIndices: [{ symbol: "ABC.X0000", sharevolume: 900, turnover: 7200, tradevolume: 4 }] }));
    expect(merged[0]?.volume).toBeNull();
    expect(merged[1]).toMatchObject({ volume: 900, turnover: 7200, trades: 4, pct: 0 });
    expect(symbolType("ABC.X0000")).toBe("X");
  });

  it("normalises index responses that arrive as an object or a nested array", () => {
    expect(parseIndex({ value: 20967.19, change: 96.17, percentage: 0.46 })).toEqual({ value: 20967.19, change: 96.17, pct: 0.46 });
    expect(parseIndex([[{ value: 100, change: 1 }]]).pct).toBeCloseTo(1.0101, 3);
    expect(() => parseIndex({ marketTurnover: 1 })).toThrow();
  });

  it("reads the session date from the exchange and the right stock id", () => {
    expect(parseMarketSummary({ tradeVolume: 2e9, shareVolume: 5, trades: 3, tradeDate: 1796981220341 }).tradeDateMs).toBe(1796981220341);
    expect(parseStockId({ reqSymbolBetaInfo: { securityId: 508 }, reqSymbolInfo: { id: 297 } })).toBe(297);
  });

  it("validates imported history lines", () => {
    const r = parseHistoryCsv("symbol,date,close,volume\nJKH.N0000,2024-01-02,190.5,1000\nJKH,2024-01-02,1,1\nJKH.N0000,02/01/2024,1,1\nJKH.N0000,2024-01-03,-1,\n");
    expect(r.rows).toEqual([{ symbol: "JKH.N0000", date: "2024-01-02", close: 190.5, volume: 1000 }]);
    expect(r.errors).toHaveLength(3);
  });
});
