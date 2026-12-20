ALTER TABLE public.daily_prices ADD COLUMN final_close boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.daily_prices.final_close IS 'True only for an exchange snapshot fetched after the session close or an earlier historical daily chart row.';
CREATE OR REPLACE FUNCTION public.score_prediction_learning(_through date) RETURNS integer LANGUAGE plpgsql SET search_path=public AS $$
DECLARE n integer;
BEGIN
 UPDATE public.prediction_learning l SET actual_pct=(d.close/l.base_close-1)*100,
 absolute_error_pct=abs((d.close/l.base_close-1)*100-l.predicted_pct),
 direction_hit=CASE WHEN d.close=l.base_close THEN NULL ELSE sign((d.close/l.base_close-1)*100)=sign(l.predicted_pct) END,
 in_range=((d.close/l.base_close-1)*100 BETWEEN l.lo_pct AND l.hi_pct), evaluated_at=now()
 FROM public.daily_prices d WHERE d.symbol=l.symbol AND d.date=l.for_date AND d.close>0 AND d.final_close
 AND l.for_date<=_through AND l.evaluated_at IS NULL;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;