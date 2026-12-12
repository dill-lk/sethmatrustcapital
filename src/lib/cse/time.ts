// Sri Lanka time helpers. Asia/Colombo is a fixed UTC+5:30 with no daylight saving.
export const COLOMBO_OFFSET_MS = 330 * 60 * 1000;
export const MARKET_OPEN_MIN = 9 * 60 + 25;
export const MARKET_CLOSE_MIN = 14 * 60 + 45;

export function colomboParts(ms: number): { date: string; minutes: number; dow: number } {
  const d = new Date(ms + COLOMBO_OFFSET_MS);
  return {
    date: d.toISOString().slice(0, 10),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
    dow: d.getUTCDay(),
  };
}

export function colomboDate(ms: number): string {
  return colomboParts(ms).date;
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function isWeekend(date: string): boolean {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6;
}

export function isTradingDay(date: string, holidays: ReadonlySet<string>): boolean {
  return !isWeekend(date) && !holidays.has(date);
}

export function nextTradingDay(after: string, holidays: ReadonlySet<string>): string {
  let d = addDays(after, 1);
  for (let i = 0; i < 30 && !isTradingDay(d, holidays); i++) d = addDays(d, 1);
  return d;
}

export function inMarketHours(ms: number, holidays: ReadonlySet<string>): boolean {
  const p = colomboParts(ms);
  return isTradingDay(p.date, holidays) && p.minutes >= MARKET_OPEN_MIN && p.minutes <= MARKET_CLOSE_MIN;
}

export type MessageKind = "morning" | "closing";

/**
 * Decides whether a scheduled message goes out. The closing message also needs the
 * exchange's own session date to be today, so a silent holiday never produces a summary.
 */
export function shouldSend(
  kind: MessageKind,
  nowMs: number,
  holidays: ReadonlySet<string>,
  sessionDate: string | null,
): { send: boolean; reason: string | null } {
  const today = colomboDate(nowMs);
  if (isWeekend(today)) return { send: false, reason: "Skipped: weekend" };
  if (holidays.has(today)) return { send: false, reason: "Skipped: CSE holiday" };
  if (kind === "closing" && sessionDate !== today) {
    return { send: false, reason: `Skipped: the exchange reports no session for ${today}` };
  }
  return { send: true, reason: null };
}
