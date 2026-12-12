// Server-only access to the unofficial CSE API: timeouts, retries with backoff, and a
// health record for every endpoint. The browser never talks to cse.lk.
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

async function callRaw(endpoint: string, params: Record<string, string>): Promise<string> {
  let lastError = "unknown error";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(400 * 2 ** (attempt - 1));
    try {
      const res = await fetch(BASE + endpoint, {
        method: "POST",
        headers: HEADERS,
        body: new URLSearchParams(params).toString(),
        signal: AbortSignal.timeout(10_000),
      });
      const text = await res.text();
      if (res.ok) return text;
      lastError = `HTTP ${res.status}: ${text.slice(0, 300)}`;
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
