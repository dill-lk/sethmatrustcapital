export interface CsvRow {
  symbol: string;
  date: string;
  close: number;
  volume: number | null;
}

/** Parses "symbol,date,close,volume" lines. A header line is allowed; bad lines are reported. */
export function parseHistoryCsv(text: string): { rows: CsvRow[]; errors: string[] } {
  const rows: CsvRow[] = [];
  const errors: string[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const t = line.trim();
    if (t === "") return;
    const parts = t.split(",").map((p) => p.trim());
    if (i === 0 && /symbol/i.test(parts[0] ?? "")) return;
    const symbol = (parts[0] ?? "").toUpperCase();
    const date = parts[1] ?? "";
    const close = Number(parts[2]);
    const volRaw = parts[3] ?? "";
    const volume = volRaw === "" ? null : Number(volRaw);
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`));
    if (!/^[A-Z0-9]+\.[A-Z]\d{4}$/.test(symbol)) errors.push(`Line ${i + 1}: symbol must be the full code, such as JKH.N0000`);
    else if (!validDate) errors.push(`Line ${i + 1}: date must be YYYY-MM-DD`);
    else if (!(close > 0)) errors.push(`Line ${i + 1}: close must be a positive number`);
    else if (volume !== null && !(volume >= 0)) errors.push(`Line ${i + 1}: volume must be a number`);
    else rows.push({ symbol, date, close, volume });
  });
  return { rows, errors };
}
