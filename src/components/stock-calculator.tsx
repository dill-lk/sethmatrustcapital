import { useState } from "react";
import { Panel, Pct } from "@/components/market";
import { Input } from "@/components/ui/input";
import { fmtNum } from "@/lib/format";
import { calculateStock } from "@/lib/cse/calculator";

export function StockCalculator() {
  const [values, setValues] = useState({ buy: "", sell: "", shares: "", fee: "0" });
  const result = Object.values(values).every((v) => v.trim() !== "")
    ? calculateStock(Number(values.buy), Number(values.sell), Number(values.shares), Number(values.fee)) : null;
  const fields = [
    { key: "buy", label: "Buy price (LKR)", min: "0.01", step: "0.01" },
    { key: "sell", label: "Sell / target price (LKR)", min: "0", step: "0.01" },
    { key: "shares", label: "Number of shares", min: "1", step: "1" },
    { key: "fee", label: "Fee per transaction (%)", min: "0", step: "0.01" },
  ] as const;
  return (
    <Panel title="Stock calculator" note="Profit / loss · LKR">
      <p className="mb-4 text-sm text-muted-foreground">Explore a trade using your own prices. Enter your broker’s total fee percentage; it applies to both buying and selling. No fees are assumed.</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {fields.map((field) => <label key={field.key} className="space-y-1.5 text-xs font-medium">
          <span>{field.label}</span>
          <Input type="number" inputMode="decimal" min={field.min} step={field.step} {...(field.key === "fee" ? { max: "99.99" } : {})}
            value={values[field.key]} onChange={(e) => {
              const value = e.target.value;
              setValues((prev) => ({ ...prev, [field.key]: value }));
            }} />
        </label>)}
      </div>
      {result ? <dl aria-label="Calculator results" className="mt-4 grid grid-cols-2 gap-4 rounded-md bg-muted p-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Total investment", fmtNum(result.invested)],
          ["Net sale proceeds", fmtNum(result.proceeds)],
          ["Total fees", fmtNum(result.fees)],
          ["Net profit / loss", fmtNum(result.profit)],
          ["Return", <Pct key="return" value={result.returnPct} />],
          ["Break-even price", fmtNum(result.breakEven, 4)],
        ].map(([label, value]) => <div key={String(label)}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-semibold tabular-nums">{value}</dd></div>)}
      </dl> : <p className="mt-4 text-sm text-muted-foreground">Enter a positive buy price, a sell price of zero or more, a whole number of shares, and a fee from 0% to below 100%.</p>}
      <p className="mt-3 text-xs text-muted-foreground">Hypothetical calculation, not a price prediction. Taxes and other charges are excluded unless included in your fee.</p>
    </Panel>
  );
}