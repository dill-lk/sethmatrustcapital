CREATE TABLE public.prediction_learning (
 symbol text NOT NULL, for_date date NOT NULL, trained_through date NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT now(), model_version text NOT NULL,
 selected_model text NOT NULL, selection_basis text NOT NULL, base_close double precision NOT NULL CHECK(base_close>0),
 predicted_pct double precision NOT NULL, lo_pct double precision NOT NULL, hi_pct double precision NOT NULL,
 candidates jsonb NOT NULL, actual_pct double precision, absolute_error_pct double precision,
 direction_hit boolean, in_range boolean, evaluated_at timestamptz,
 PRIMARY KEY(symbol,for_date), CHECK(trained_through < for_date),
 CHECK(issued_at < (for_date::timestamp AT TIME ZONE 'Asia/Colombo'))
);
GRANT ALL ON public.prediction_learning TO service_role;
ALTER TABLE public.prediction_learning ENABLE ROW LEVEL SECURITY;
CREATE INDEX prediction_learning_results_idx ON public.prediction_learning(for_date DESC,symbol) WHERE evaluated_at IS NOT NULL;
CREATE FUNCTION public.protect_prediction_learning() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF (to_jsonb(NEW) - ARRAY['actual_pct','absolute_error_pct','direction_hit','in_range','evaluated_at']) IS DISTINCT FROM
 (to_jsonb(OLD) - ARRAY['actual_pct','absolute_error_pct','direction_hit','in_range','evaluated_at']) THEN
 RAISE EXCEPTION 'Original forecasts are immutable'; END IF;
 IF OLD.evaluated_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Scored outcomes are immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_prediction_learning BEFORE UPDATE ON public.prediction_learning FOR EACH ROW EXECUTE FUNCTION public.protect_prediction_learning();
CREATE FUNCTION public.score_prediction_learning(_through date) RETURNS integer LANGUAGE plpgsql SET search_path=public AS $$
DECLARE n integer;
BEGIN
 UPDATE public.prediction_learning l SET actual_pct=(d.close/l.base_close-1)*100,
 absolute_error_pct=abs((d.close/l.base_close-1)*100-l.predicted_pct),
 direction_hit=CASE WHEN d.close=l.base_close THEN NULL ELSE sign((d.close/l.base_close-1)*100)=sign(l.predicted_pct) END,
 in_range=((d.close/l.base_close-1)*100 BETWEEN l.lo_pct AND l.hi_pct), evaluated_at=now()
 FROM public.daily_prices d WHERE d.symbol=l.symbol AND d.date=l.for_date AND d.close>0
 AND l.for_date<=_through AND l.evaluated_at IS NULL;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;
CREATE FUNCTION public.learning_candidates(_symbols text[],_before date) RETURNS TABLE(symbol text,model text,n integer,mae double precision) LANGUAGE sql STABLE SET search_path=public AS $$
 WITH recent AS (SELECT l.*,row_number() OVER(PARTITION BY l.symbol ORDER BY l.for_date DESC) rn
 FROM public.prediction_learning l WHERE l.symbol=ANY(_symbols) AND l.for_date<=_before AND l.evaluated_at IS NOT NULL)
 SELECT r.symbol,c.key,count(*)::integer,avg(abs(c.value::double precision-r.actual_pct))
 FROM recent r CROSS JOIN LATERAL jsonb_each_text(r.candidates) c WHERE r.rn<=60 GROUP BY r.symbol,c.key;
$$;
CREATE FUNCTION public.learning_summary() RETURNS jsonb LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT jsonb_build_object('scored',count(*) FILTER(WHERE evaluated_at IS NOT NULL),'pending',count(*) FILTER(WHERE evaluated_at IS NULL),
 'sessions',count(DISTINCT for_date) FILTER(WHERE evaluated_at IS NOT NULL),
 'hitRate',avg(direction_hit::int) FILTER(WHERE evaluated_at IS NOT NULL),'mae',avg(absolute_error_pct),
 'rangeCoverage',avg(in_range::int),'baselineMae',avg(abs(actual_pct)),
 'latestScored',max(for_date) FILTER(WHERE evaluated_at IS NOT NULL)) FROM public.prediction_learning;
$$;
REVOKE ALL ON FUNCTION public.score_prediction_learning(date),public.learning_candidates(text[],date),public.learning_summary() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.score_prediction_learning(date),public.learning_candidates(text[],date),public.learning_summary() TO service_role;
CREATE FUNCTION public.learning_price_series(_symbols text[],_through date) RETURNS TABLE(symbol text,dates date[],closes double precision[],volumes double precision[]) LANGUAGE sql STABLE SET search_path=public AS $$
 WITH bounded AS (SELECT d.*,row_number() OVER(PARTITION BY d.symbol ORDER BY d.date DESC) rn FROM public.daily_prices d
 WHERE d.symbol=ANY(_symbols) AND d.date<=_through AND d.close>0)
 SELECT b.symbol,array_agg(b.date ORDER BY b.date),array_agg(b.close ORDER BY b.date),array_agg(coalesce(b.volume,0) ORDER BY b.date)
 FROM bounded b WHERE rn<=500 GROUP BY b.symbol;
$$;
REVOKE ALL ON FUNCTION public.learning_price_series(text[],date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.learning_price_series(text[],date) TO service_role;