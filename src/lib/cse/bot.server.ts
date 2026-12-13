// Handles one incoming Telegram update: commands answer from recorded data, free text goes to the AI writer.
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { writeFromFacts } from "./ai.server";
import {
  findSymbols,
  helpText,
  marketText,
  parseCommand,
  sectorsText,
  stockCard,
  withoutDisclaimer,
  type StockCardInput,
} from "./bot";
import { stockData } from "./data.server";
import { buildMorningText, getSnapshot, setChatSubscribed, telegramCall } from "./jobs.server";
import { DISCLAIMER } from "./messages";

const Update = z.object({
  message: z
    .object({
      text: z.string().max(4096).optional(),
      chat: z.object({ id: z.number(), type: z.string().optional() }),
    })
    .optional(),
});

const FEED_DOWN = `The exchange feed is not answering right now, so I have no market figures to share. Please try again in a few minutes.\n\n${DISCLAIMER}`;

const pctOver = (closes: number[], sessions: number): number | null => {
  const last = closes[closes.length - 1];
  const before = closes[closes.length - 1 - sessions];
  return last !== undefined && before !== undefined && before > 0 ? (last / before - 1) * 100 : null;
};

async function cardFor(symbol: string): Promise<string | null> {
  const d = await stockData(symbol);
  if (!d) return null;
  const closes = d.prices.map((p) => p.close);
  const p = d.prediction;
  const input: StockCardInput = {
    symbol: d.security.symbol,
    name: d.security.name,
    price: d.quote?.price ?? closes[closes.length - 1] ?? null,
    pct: d.quote?.pct ?? null,
    high: d.quote?.high ?? null,
    low: d.quote?.low ?? null,
    volume: d.quote?.volume ?? null,
    turnover: d.quote?.turnover ?? null,
    w1Pct: pctOver(closes, 5),
    m1Pct: pctOver(closes, 21),
    forDate: p?.for_date ?? null,
    forecast: p ? { predPct: p.predicted_return_pct, loPct: p.lo_pct, hiPct: p.hi_pct, hitRate: p.backtest_hit_rate } : null,
  };
  return stockCard(input);
}

async function securityNames(): Promise<{ symbol: string; name: string }[]> {
  const { data, error } = await db.from("securities").select("symbol, name").eq("active", true).limit(1000);
  if (error) console.error("[bot] reading securities:", error.message);
  return data ?? [];
}

async function marketFacts(): Promise<{ market: string | null; sectors: string | null; estimates: string }> {
  const [snap, estimates] = await Promise.all([getSnapshot(), buildMorningText()]);
  return {
    market: snap ? marketText(snap.snapshot) : null,
    sectors: snap && snap.snapshot.sectors.length ? sectorsText(snap.snapshot.sectors, 3) : null,
    estimates,
  };
}

const sheet = (parts: (string | null)[]): string =>
  parts.filter((p): p is string => p !== null).map(withoutDisclaimer).join("\n\n---\n\n");

async function predictReply(query: string): Promise<string> {
  if (!query) return `Tell me which stock, for example /predict JKH or /predict Sampath.\n\n${DISCLAIMER}`;
  const symbols = findSymbols(query, await securityNames(), true);
  if (symbols.length === 0) {
    return `I could not find a CSE stock matching "${query.slice(0, 40)}". Try its code, for example /predict JKH.\n\n${DISCLAIMER}`;
  }
  const cards = (await Promise.all(symbols.map(cardFor))).filter((c): c is string => c !== null);
  return cards.length ? `${cards.map(withoutDisclaimer).join("\n\n")}\n\n${DISCLAIMER}` : FEED_DOWN;
}

async function todayReply(): Promise<string> {
  const f = await marketFacts();
  if (!f.market) return FEED_DOWN;
  const ai = await writeFromFacts(
    "Write today's market brief in about 110 words: how the latest session went, what stood out, and which way the estimates lean for the next session.",
    sheet([f.market, f.sectors, f.estimates]),
  );
  return ai.text ?? `${withoutDisclaimer(f.market)}\n\n${f.estimates}`;
}

async function askReply(text: string): Promise<string> {
  const question = text.slice(0, 600);
  const [f, names] = await Promise.all([marketFacts(), securityNames()]);
  const symbols = findSymbols(question, names, false);
  const cards = (await Promise.all(symbols.map(cardFor))).filter((c): c is string => c !== null);
  const facts = sheet([...cards, f.market, f.sectors, f.estimates]);
  const ai = await writeFromFacts(`Answer this message in at most 120 words.\n\nMESSAGE\n${question}`, facts);
  if (ai.text) return ai.text;
  // The AI writer is busy or its answer failed the check: answer with the recorded figures instead.
  const plain = cards.length ? cards.map(withoutDisclaimer).join("\n\n") : f.market ? withoutDisclaimer(f.market) : null;
  if (!plain) return FEED_DOWN;
  return `I could not write a fuller answer just now, so here are the recorded figures.\n\n${plain}\n\n${DISCLAIMER}`;
}

export async function handleUpdate(raw: unknown): Promise<void> {
  const parsed = Update.safeParse(raw);
  const message = parsed.success ? parsed.data.message : undefined;
  if (!message?.text) return;
  const chatId = message.chat.id;
  const isPrivate = (message.chat.type ?? "private") === "private";
  const command = parseCommand(message.text);
  // In groups the bot only answers commands, never ordinary conversation.
  if (!isPrivate && command.kind === "ask") return;

  let reply: string;
  try {
    switch (command.kind) {
      case "start": {
        await setChatSubscribed(String(chatId), true);
        reply = `Welcome to Sethma Trust Capital. This chat now gets the morning estimate at 09:00 and the closing summary at 14:45 on trading days.\n\n${helpText()}`;
        break;
      }
      case "stop": {
        await setChatSubscribed(String(chatId), false);
        reply = `Done. This chat no longer gets the daily messages. Send /start to turn them back on; you can still ask me anything.\n\n${DISCLAIMER}`;
        break;
      }
      case "help":
        reply = helpText();
        break;
      case "unknown":
        reply = `I do not know /${command.name}.\n\n${helpText()}`;
        break;
      case "summary": {
        const snap = await getSnapshot();
        reply = snap ? marketText(snap.snapshot) : FEED_DOWN;
        break;
      }
      case "sectors": {
        const snap = await getSnapshot();
        reply = snap ? sectorsText(snap.snapshot.sectors) : FEED_DOWN;
        break;
      }
      case "top":
        reply = await buildMorningText();
        break;
      case "predict":
        reply = await predictReply(command.query);
        break;
      case "today":
        await telegramCall("sendChatAction", { chat_id: chatId, action: "typing" });
        reply = await todayReply();
        break;
      case "ask":
        await telegramCall("sendChatAction", { chat_id: chatId, action: "typing" });
        reply = await askReply(command.text);
        break;
    }
  } catch (e) {
    console.error("[bot]", e);
    reply = `Something went wrong while I was reading the market data. Please try again in a minute.\n\n${DISCLAIMER}`;
  }
  await telegramCall("sendMessage", { chat_id: chatId, text: reply.slice(0, 4000), disable_web_page_preview: true });
}
