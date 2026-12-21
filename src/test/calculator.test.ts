import { describe, expect, it } from "vitest";
import { calculateStock } from "@/lib/cse/calculator";

describe("stock profit calculator", () => {
  it("calculates profit and percentage return", () => {
    expect(calculateStock(100, 120, 10, 0)).toEqual({ invested: 1000, proceeds: 1200, fees: 0, profit: 200, returnPct: 20, breakEven: 100 });
  });
  it("deducts the entered fee from both sides and computes break-even", () => {
    const result = calculateStock(100, 120, 10, 1);
    expect(result?.invested).toBe(1010);
    expect(result?.proceeds).toBe(1188);
    expect(result?.profit).toBe(178);
    expect(result?.fees).toBe(22);
    expect(result?.breakEven).toBeCloseTo(102.020202);
    expect(calculateStock(100, result!.breakEven, 10, 1)?.profit).toBeCloseTo(0);
  });
  it("shows losses, including a zero sale price", () => {
    expect(calculateStock(100, 80, 10, 0)?.profit).toBe(-200);
    expect(calculateStock(100, 0, 10, 0)?.returnPct).toBe(-100);
  });
  it("rejects invalid, fractional-share, and overflowing inputs", () => {
    for (const args of [[0, 100, 10, 0], [100, -1, 10, 0], [100, 100, 1.5, 0], [100, 100, 0, 0], [100, 100, 10, -1], [100, 100, 10, 100], [NaN, 100, 10, 0], [1e308, 1e308, 10, 0]] as const) expect(calculateStock(args[0], args[1], args[2], args[3])).toBeNull();
  });
});