CREATE OR REPLACE FUNCTION public.cse_request(p_endpoint text, p_params jsonb DEFAULT '{}'::jsonb)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_endpoint !~ '^[A-Za-z]{1,60}$' THEN
    RAISE EXCEPTION 'invalid endpoint';
  END IF;
  RETURN net.http_post(
    url := 'https://www.cse.lk/api/' || p_endpoint,
    body := '{}'::jsonb,
    params := COALESCE(p_params, '{}'::jsonb),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Origin', 'https://www.cse.lk',
      'Referer', 'https://www.cse.lk/',
      'Accept', 'application/json, text/plain, */*'
    ),
    timeout_milliseconds := 10000
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cse_collect(p_id bigint)
RETURNS TABLE(status integer, body text, problem text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  DELETE FROM net._http_response r
  WHERE r.id = p_id
  RETURNING r.status_code, r.content, CASE WHEN r.timed_out THEN 'timed out' ELSE r.error_msg END;
END;
$$;

REVOKE ALL ON FUNCTION public.cse_request(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cse_collect(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cse_request(text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.cse_collect(bigint) TO service_role;