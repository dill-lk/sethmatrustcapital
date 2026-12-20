import { describe, expect, it } from 'vitest';
import { chooseModel, completedSession, trainAdaptive } from '@/lib/cse/learning';
const errors = { 'ridge-252': .8, 'ridge-80': .7, 'mean-20': .9, zero: 1 };
const prices = Array.from({length:260},(_,i)=>100*Math.exp(.001*i+.04*Math.sin(i*.8)));
describe('daily prediction learning',()=>{
  it('waits for the real session to finish before learning',()=>{
    expect(completedSession('2026-12-18',Date.parse('2026-12-18T09:29:00Z'))).toBe(false);
    expect(completedSession('2026-12-18',Date.parse('2026-12-18T09:30:00Z'))).toBe(true);
    expect(completedSession('2026-12-21',Date.parse('2026-12-20T11:00:00Z'))).toBe(false);
    expect(completedSession('2026-12-18',Date.parse('2026-12-20T11:00:00Z'))).toBe(true);
  });
  it('requires 20 real forecasts before live evidence can choose a model',()=>{
    expect(chooseModel(errors,[{model:'zero',n:19,mae:.1},{model:'ridge-252',n:19,mae:.01}]).model).toBe('ridge-80');
    expect(chooseModel(errors,[{model:'zero',n:20,mae:1},{model:'ridge-252',n:20,mae:.5}]).model).toBe('ridge-252');
  });
  it('does not promote an alternative that fails to improve baseline error by 2%',()=>{
    expect(chooseModel(errors,[{model:'zero',n:20,mae:1},{model:'ridge-80',n:20,mae:.99}]).model).toBe('zero');
    expect(chooseModel({...errors,zero:.5}).model).toBe('zero');
  });
  it('retraining produces finite bounded forecasts and honest uncertainty',()=>{
    const p=trainAdaptive(prices);
    expect(p.status).toBe('ok'); if(p.status!=='ok') return;
    expect(Number.isFinite(p.predPct)).toBe(true);
    expect(p.loPct).toBeLessThanOrEqual(p.predPct); expect(p.hiPct).toBeGreaterThanOrEqual(p.predPct);
    expect(p.loPct).toBeGreaterThanOrEqual(-10); expect(p.hiPct).toBeLessThanOrEqual(10);
    expect(Object.keys(p.candidates)).toHaveLength(4);
  });
  it('final test outcomes do not choose the historically validated model',()=>{
    const original=trainAdaptive(prices);
    const changed=prices.map((v,i)=>i>=212?v*(1+(i-211)*.01):v);
    const retest=trainAdaptive(changed);
    expect(original.status).toBe('ok'); expect(retest.status).toBe('ok');
    if(original.status!=='ok'||retest.status!=='ok') return;
    expect(retest.validationModel).toBe(original.validationModel);
    expect(retest.validationMae).not.toBe(original.validationMae);
  });
  it('live selection does not mislabel historical hit-rate from another model',()=>{
    const p=trainAdaptive(prices,[{model:'zero',n:20,mae:1},{model:'ridge-252',n:20,mae:0}]);
    expect(p.status).toBe('ok'); if(p.status!=='ok') return;
    expect(p.selectedModel).toBe('ridge-252');
    if(p.validationModel!==p.selectedModel) expect(p.hitRate).toBeNull();
  });
  it('rejects invalid prices and short histories',()=>{
    expect(trainAdaptive([100,Infinity]).status).toBe('skipped');
    expect(trainAdaptive(prices.slice(0,119))).toEqual({status:'skipped',reason:'history'});
  });
});
