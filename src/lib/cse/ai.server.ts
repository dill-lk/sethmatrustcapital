// AI-written text through the owner's OpenRouter key, on free models only.
// Every reply is checked against the fact sheet before use; callers fall back to plain text when it fails.
import { BOT_VOICE, checkAiReply, finishAiText } from "./bot";

const URL = "https://openrouter.ai/api/v1/chat/completions";
// Free models are rate-limited by OpenRouter, so several are listed and the next is tried when one is busy.
const MODELS = ["nvidia/nemotron-3-ultra-550b-a55b:free", "nvidia/nemotron-3.5-super-vl:free", "openrouter/free"];

export const aiConfigured = (): boolean => Boolean(process.env["Openrouter_key"]);

async function complete(system: string, user: string): Promise<{ text: string | null; error: string | null }> {
  const key = process.env["Openrouter_key"];
  if (!key) return { text: null, error: "The OpenRouter key is not set" };
  try {
    const res = await fetch(URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "Sethma Trust Capital" },
      body: JSON.stringify({
        models: MODELS,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        max_tokens: 900,
        temperature: 0.4,
        reasoning: { effort: "low", exclude: true },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = await res.text();
    if (!res.ok) {
      console.error(`[ai] OpenRouter request failed [${res.status}]: ${body.slice(0, 500)}`);
      return { text: null, error: `OpenRouter answered [${res.status}] ${body.slice(0, 200)}` };
    }
    const parsed = JSON.parse(body) as { choices?: { message?: { content?: string | null } }[]; error?: { message?: string } };
    const text = parsed.choices?.[0]?.message?.content ?? null;
    if (!text) return { text: null, error: parsed.error?.message ?? "The model sent an empty answer" };
    return { text, error: null };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error("[ai]", error);
    return { text: null, error };
  }
}

/**
 * Writes a short text from the fact sheet. Returns null when no model answered or the answer
 * failed the check twice, so the caller sends its plain text instead.
 */
export async function writeFromFacts(task: string, facts: string): Promise<{ text: string | null; error: string | null }> {
  let note = "";
  let error: string | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const out = await complete(BOT_VOICE, `${task}${note}\n\nFACTS\n${facts}`);
    if (out.text === null) return { text: null, error: out.error };
    const problem = checkAiReply(out.text, facts);
    if (problem === null) return { text: finishAiText(out.text), error: null };
    error = `AI text rejected: ${problem}`;
    console.error(`[ai] ${error}`);
    note = `\n\nYour previous answer was rejected because ${problem}. Write it again and fix that.`;
  }
  return { text: null, error };
}
