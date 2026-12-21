import { DISCLAIMER, signed } from "./messages";
import { completedSession } from "./learning";
import { colomboDate, nextTradingDay } from "./time";

export interface OutlookRow { symbol: string; predicted_return_pct: number; backtest_hit_rate: number | null }
export function summarizeOutlook(rows: OutlookRow[], forDate: string | null, trainedThrough: string | null, now: number, holidays: ReadonlySet<string>) {
  const stocks = rows.filter((r) => !r.symbol.startsWith("^") && Number.isFinite(r.predicted_return_pct));
  const qualified = stocks.filter((r) => r.backtest_hit_rate !== null && r.backtest_hit_rate >= 0.52);
  const up = qualified.filter((r) => r.predicted_return_pct > 0).sort((a,b) => b.predicted_return_pct-a.predicted_return_pct).slice(0,3);
  const down = qualified.filter((r) => r.predicted_return_pct < 0).sort((a,b) => a.predicted_return_pct-b.predicted_return_pct).slice(0,3);
  const avg = rows.find((r) => r.symbol === "^AVG")?.predicted_return_pct ?? null;
  const ready = stocks.length > 0 && forDate !== null && trainedThrough === colomboDate(now) && completedSession(trainedThrough, now) && forDate === nextTradingDay(trainedThrough, holidays);
  const title = forDate ? `Next-session outlook · ${forDate}` : "Next-session outlook";
  const lines = [title, trainedThrough ? `Based on the completed session of ${trainedThrough}.` : "Waiting for completed-session forecasts.",
    `${stocks.length} stock estimates available.`, avg === null ? "Average-stock estimate is not available." : `Average-stock estimate: ${signed(avg)}.`,
    up.length ? `Stronger up signals: ${up.map((r) => `${r.symbol} ${signed(r.predicted_return_pct)}`).join(", ")}.` : "No up signals meet the 52% historical hit-rate filter.",
    down.length ? `Stronger down signals: ${down.map((r) => `${r.symbol} ${signed(r.predicted_return_pct)}`).join(", ")}.` : "No down signals meet the 52% historical hit-rate filter.",
    "Historical hit-rates are not a promise of future accuracy.", DISCLAIMER];
  return { ready, id: ready ? `${trainedThrough}:${forDate}` : null, title, body: lines.join("\n"), forDate, trainedThrough, count: stocks.length, avg, up, down };
}