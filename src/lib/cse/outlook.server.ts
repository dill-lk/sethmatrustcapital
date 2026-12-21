import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { summarizeOutlook } from "./outlook";

export async function dailyOutlook() {
  const latest = await db.from("predictions").select("for_date").order("for_date", { ascending: false }).limit(1).maybeSingle();
  if (latest.error) throw new Error(latest.error.message);
  const forDate = latest.data?.for_date ?? null;
  const [predictions, original, holidays] = await Promise.all([
    forDate ? db.from("predictions").select("symbol,predicted_return_pct,backtest_hit_rate").eq("for_date", forDate).limit(1000) : Promise.resolve({ data: [], error: null }),
    forDate ? db.from("prediction_learning").select("trained_through").eq("for_date", forDate).order("trained_through", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null, error: null }),
    db.from("holidays").select("date"),
  ]);
  for (const result of [predictions, original, holidays]) if (result.error) throw new Error(result.error.message);
  return summarizeOutlook(predictions.data ?? [], forDate, original.data?.trained_through ?? null, Date.now(), new Set((holidays.data ?? []).map((h) => h.date)));
}