import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
export async function learningData() {
  const [summary, recent] = await Promise.all([
    db.rpc('learning_summary'),
    db.from('prediction_learning').select('symbol,for_date,selected_model,selection_basis,predicted_pct,actual_pct,absolute_error_pct,direction_hit,in_range,evaluated_at')
      .order('for_date',{ascending:false}).order('symbol').limit(40),
  ]);
  if (summary.error || recent.error) throw new Error('Could not read prediction learning results');
  return { summary: summary.data as unknown as { scored: number; pending: number; sessions: number; hitRate: number|null; mae: number|null; rangeCoverage: number|null; baselineMae: number|null; latestScored: string|null }, recent: recent.data ?? [] };
}
