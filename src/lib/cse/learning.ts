// Pure, chronological training. Live outcomes select a model; they never rewrite forecasts.
import { buildDataset, fitRidge, isLiquid, MIN_VALIDATION_DAYS, predictOne } from './predict';
import { colomboParts } from './time';
export const LEARNING_VERSION = 'adaptive-v2';
export const MODELS = ['ridge-252', 'ridge-80', 'mean-20', 'zero'] as const;
export type ModelName = typeof MODELS[number];
export interface Evidence { model: string; n: number; mae: number }
const mean = (v: number[]) => v.length ? v.reduce((a,b) => a+b,0)/v.length : 0;
const clamp = (v: number) => Math.max(-10,Math.min(10,v));
export function completedSession(date: string, now: number): boolean {
  const p = colomboParts(now);
  return date < p.date || (date === p.date && p.minutes >= 15 * 60);
}
export function chooseModel(errors: Record<ModelName, number>, evidence: Evidence[] = []): { model: ModelName; basis: string } {
  const live = evidence.filter(e => e.n >= 20 && Number.isFinite(e.mae));
  const baseline = live.find(e => e.model === 'zero');
  if (baseline) {
    const best = [...live].filter(e => MODELS.includes(e.model as ModelName)).sort((a,b)=>a.mae-b.mae)[0];
    return { model: best && best.mae < baseline.mae * 0.98 ? best.model as ModelName : 'zero', basis: 'last 60 completed live outcomes' };
  }
  const best = [...MODELS].sort((a,b) => errors[a]-errors[b])[0] ?? 'zero';
  return { model: errors[best] < errors.zero * 0.98 ? best : 'zero', basis: 'chronological tuning; collecting live outcomes' };
}
function forecast(model: ModelName, X: number[][], y: number[], x: number[]): number {
  if (model === 'zero') return 0;
  if (model === 'mean-20') return mean(y.slice(-20));
  const window = model === 'ridge-80' ? 80 : 252;
  return predictOne(fitRidge(X.slice(-window),y.slice(-window)),x);
}
export function trainAdaptive(closes: number[], evidence: Evidence[] = []) {
  if (closes.some(c => !Number.isFinite(c) || c <= 0)) return { status: 'skipped' as const, reason: 'bad-data' };
  const liq = isLiquid(closes);
  if (!liq.ok) return { status: 'skipped' as const, reason: liq.reason ?? 'history' };
  // Price-only features avoid a changing volume-availability decision leaking future information.
  const ds = buildDataset(closes, []);
  if (!ds.last || ds.X.length < 60) return { status: 'skipped' as const, reason: 'history' };
  const tuneStart = Math.floor(ds.X.length * .6);
  const testStart = Math.floor(ds.X.length * .8);
  const tuning = Object.fromEntries(MODELS.map(m => [m,0])) as Record<ModelName,number>;
  const held: Record<ModelName,number[]> = { 'ridge-252': [], 'ridge-80': [], 'mean-20': [], zero: [] };
  // Blocked walk-forward: each block is fitted only on outcomes available before it.
  for (let start = tuneStart; start < ds.X.length; start += 10) {
    const X = ds.X.slice(0,start), y = ds.y.slice(0,start);
    const models = MODELS.map(m => m.startsWith('ridge') ? fitRidge(X.slice(m === 'ridge-80' ? -80 : -252),y.slice(m === 'ridge-80' ? -80 : -252)) : null);
    for (let i=start;i<Math.min(start+10,ds.X.length);i++) {
      for (const [k,m] of MODELS.entries()) {
        const fit = models[k];
        const p = clamp((fit ? predictOne(fit,ds.X[i] ?? []) : m === 'mean-20' ? mean(y.slice(-20)) : 0)*100);
        if (i < testStart) tuning[m] += Math.abs((ds.y[i] ?? 0)*100-p)/(testStart-tuneStart);
        else held[m].push(p);
      }
    }
  }
  const historical = chooseModel(tuning);
  const selected = chooseModel(tuning,evidence);
  // Test scores reflect the historically chosen model, NOT today's live-selected alternative.
  const actual = ds.y.slice(testStart).map(v=>v*100);
  const validation = held[historical.model];
  const residual = actual.map((v,i)=>Math.abs(v-(validation[i] ?? 0))).sort((a,b)=>a-b);
  const band = residual[Math.min(residual.length-1,Math.ceil(residual.length*.8)-1)] ?? 0;
  const moving = actual.map((v,i)=>({v,p:validation[i] ?? 0})).filter(r=>r.v!==0);
  const candidates = Object.fromEntries(MODELS.map(m=>[m,clamp(forecast(m,ds.X,ds.y,ds.last ?? [])*100)])) as Record<ModelName,number>;
  const predPct = candidates[selected.model];
  // Calibrate range for the model actually used, using its held-out errors.
  const selectedErrors = actual.map((v,i)=>Math.abs(v-(held[selected.model][i] ?? 0))).sort((a,b)=>a-b);
  const selectedBand = selectedErrors[Math.min(selectedErrors.length-1,Math.ceil(selectedErrors.length*.8)-1)] ?? band;
  const hitRate = moving.length >= MIN_VALIDATION_DAYS ? moving.filter(r=>Math.sign(r.v)===Math.sign(r.p)).length/moving.length : null;
  return { status: 'ok' as const, predPct, loPct: clamp(predPct-selectedBand), hiPct: clamp(predPct+selectedBand),
    hitRate: selected.model === historical.model ? hitRate : null, nVal: moving.length, residStdPct: selectedBand/1.28, candidates, selectedModel: selected.model,
    selectionBasis: selected.basis, validationModel: historical.model,
    validationMae: mean(actual.map((v,i)=>Math.abs(v-(validation[i] ?? 0)))), baselineMae: mean(actual.map(Math.abs)) };
}
