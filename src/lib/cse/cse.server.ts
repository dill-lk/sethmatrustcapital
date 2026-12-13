// Server-only access to the unofficial CSE API: timeouts, retries with backoff, and a
// health record for every endpoint. The browser never talks to cse.lk.
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const BASE = "https://www.cse.lk/api/";
const HEADERS = {
  "Content-Type": "application/x-www-form-urlencoded",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Origin: "https://www.cse.lk",
  Referer: "https://www.cse.lk/",
  Accept: "application/json, text/plain, */*",
};

export interface HealthRecord {
  endpoint: string;
  ok: boolean;
  error?: string;
  raw?: string;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The relay itself could not be used (as opposed to the exchange answering with an error). */
class RelayError extends Error {}

type Answer = { ok: boolean; status: number; text: string };

// The exchange refuses requests from the published site's servers (HTTP 403), so the
// request is made by the database (pg_net) and the answer collected from it.
async function viaBackend(endpoint: string, params: Record<string, string>): Promise<Answer> {
  const sent = await db.rpc("cse_request", { p_endpoint: endpoint, p_params: params });
  if (sent.error || sent.data === null) throw new RelayError(sent.error?.message ?? "no request id");
  const deadline = Date.now() + 12_000;
  let wait = 150;
  while (Date.now() < deadline) {
    await sleep(wait);
    wait = Math.min(wait * 1.5, 600);
    const got = await db.rpc("cse_collect", { p_id: sent.data });
    if (got.error) throw new RelayError(got.error.message);
    const row = got.data?.[0];
    if (!row) continue;
    if (row.status === null) throw new Error(row.problem ?? "No answer from the exchange");
    return { ok: row.status >= 200 && row.status < 300, status: row.status, text: row.body ?? "" };
  }
  throw new Error("The exchange did not answer within 12 seconds");
}

async function direct(endpoint: string, params: Record<string, string>): Promise<Answer> {
  const res = await fetch(BASE + endpoint, {
    method: "POST",
    headers: HEADERS,
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  return { ok: res.ok, status: res.status, text: await res.text() };
}

async function callRaw(endpoint: string, params: Record<string, string>): Promise<string> {
  let lastError = "unknown error";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(400 * 2 ** (attempt - 1));
    try {
      let res: Answer;
      try {
        res = await viaBackend(endpoint, params);
      } catch (e) {
        if (!(e instanceof RelayError)) throw e;
        console.error(`[cse] relay unavailable for ${endpoint}: ${e.message}`);
        res = await direct(endpoint, params);
      }
      if (res.ok) return res.text;
      lastError = `HTTP ${res.status}: ${res.text.slice(0, 300)}`;
      if (res.status >= 400 && res.status < 500 && res.status !== 429) break;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastError);
}

/**
 * Calls one endpoint and parses it. Returns null on any failure and pushes what
 * happened, with the raw response when parsing failed, onto `health`.
 */
export async function cseGet<T>(
  endpoint: string,
  params: Record<string, string>,
  parse: (raw: unknown) => T,
  health: HealthRecord[],
): Promise<T | null> {
  let text: string;
  try {
    text = await callRaw(endpoint, params);
  } catch (e) {
    health.push({ endpoint, ok: false, error: e instanceof Error ? e.message : String(e) });
    return null;
  }
  try {
    const value = parse(JSON.parse(text));
    health.push({ endpoint, ok: true });
    return value;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`[cse] ${endpoint} parse failed: ${message}; raw: ${text.slice(0, 500)}`);
    health.push({ endpoint, ok: false, error: `Unexpected response: ${message}`, raw: text.slice(0, 2000) });
    return null;
  }
}

/** Runs tasks a few at a time with a short pause between groups. */
export async function inBatches<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    if (i > 0) await sleep(250);
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return out;
}
