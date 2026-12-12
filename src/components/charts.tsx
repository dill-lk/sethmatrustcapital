import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtNum } from "@/lib/format";

export interface SeriesPoint {
  date: string;
  value: number | null;
  /** Forecast range [low, high]; set on the last real point and the forecast point. */
  band?: [number, number];
  volume?: number | null;
}

const tipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 6,
  color: "var(--popover-foreground)",
  fontSize: 12,
};

function tip(value: unknown): string {
  if (Array.isArray(value)) return value.map((v) => fmtNum(Number(v))).join(" to ");
  return fmtNum(Number(value));
}

export function SeriesChart({ data, height = 240, label }: { data: SeriesPoint[]; height?: number; label: string }) {
  const values = data.flatMap((d) => [d.value, ...(d.band ?? [])]).filter((v): v is number => typeof v === "number");
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = (max - min) * 0.08 || max * 0.01 || 1;
  return (
    <div role="img" aria-label={label} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickFormatter={(d: string) => d.slice(5)} minTickGap={40} stroke="var(--border)" />
          <YAxis
            domain={[min - pad, max + pad]}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickFormatter={(v: number) => fmtNum(v, v >= 1000 ? 0 : 2)}
            width={56}
            stroke="var(--border)"
          />
          <Tooltip contentStyle={tipStyle} formatter={(v, name) => [tip(v), name === "band" ? "80% range" : "Value"]} />
          <Area dataKey="band" stroke="none" fill="var(--band)" isAnimationActive={false} connectNulls />
          <Line dataKey="value" stroke="var(--chart-1)" strokeWidth={1.75} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function VolumeBars({ data, height = 90 }: { data: SeriesPoint[]; height?: number }) {
  return (
    <div role="img" aria-label="Daily share volume" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
          <XAxis dataKey="date" hide />
          <YAxis
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickFormatter={(v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}K` : String(v))}
            width={56}
            stroke="var(--border)"
          />
          <Tooltip contentStyle={tipStyle} formatter={(v) => [fmtNum(Number(v), 0), "Shares"]} />
          <Bar dataKey="volume" fill="var(--chart-5)" isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
