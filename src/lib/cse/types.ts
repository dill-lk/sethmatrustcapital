import type { IndexValue, MarketSummary, Quote, SectorRow } from "./parsers";

export interface Snapshot {
  quotes: Quote[];
  aspi: IndexValue | null;
  snp: IndexValue | null;
  summary: MarketSummary | null;
  status: { open: boolean; label: string } | null;
  breadth: { up: number; down: number } | null;
  sectors: SectorRow[];
  sessionDate: string | null;
}

export interface Forecast {
  predPct: number;
  loPct: number;
  hiPct: number;
  hitRate: number | null;
}

export interface BoardRow {
  symbol: string;
  name: string;
  type: string;
  price: number | null;
  pct: number | null;
  m1Pct: number | null;
  turnover: number | null;
  volume: number | null;
  trades: number | null;
  sessions: number;
  atHigh: boolean;
  atLow: boolean;
  forecast: Forecast | null;
}

export const MARKET_AVG = "^AVG";
export const MARKET_ASPI = "^ASPI";
