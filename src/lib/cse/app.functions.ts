// No sign-in by the owner's choice: these functions are callable by anyone who can open the app.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { boardData, predictionsData, stockData } from "./data.server";
import {
  audit,
  buildClosingText,
  buildMorningText,
  getChatIds,
  runBackfill,
  runPredict,
  sendKind,
  telegramConnected,
} from "./jobs.server";
import { parseHistoryCsv } from "./csv";
import { dailyOutlook } from "./outlook.server";

export const getDailyOutlook = createServerFn({ method: "GET" }).handler(async () => dailyOutlook());

const symbolSchema = z.object({ symbol: z.string().regex(/^[A-Za-z0-9]+\.[A-Za-z]\d{4}$/).max(20) });
const kindSchema = z.object({ kind: z.enum(["morning", "closing"]) });
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const getBoard = createServerFn({ method: "GET" })
  .handler(async () => {
    return boardData();
  });

export const getStock = createServerFn({ method: "GET" })
  .inputValidator((d) => symbolSchema.parse(d))
  .handler(async ({ data }) => {
    return stockData(data.symbol.toUpperCase());
  });

export const getPredictions = createServerFn({ method: "GET" })
  .handler(async () => {
    return predictionsData();
  });

export const getMessages = createServerFn({ method: "GET" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [morning, closing, chats, log] = await Promise.all([
      buildMorningText(),
      buildClosingText(),
      getChatIds(),
      supabaseAdmin.from("message_log").select("id, kind, sent_at, ok, payload, error").order("sent_at", { ascending: false }).limit(50),
    ]);
    return {
      morning,
      closing: closing.text,
      closingSessionDate: closing.sessionDate,
      telegram: { connected: telegramConnected(), chats: chats.length },
      log: log.data ?? [],
    };
  });

export const sendTest = createServerFn({ method: "POST" })
  .inputValidator((d) => kindSchema.parse(d))
  .handler(async ({ data }) => {
    const result = await sendKind(data.kind, true);
    await audit(null, "send_test_message", `${data.kind}: ${result.sent ? "sent" : (result.error ?? "not sent")}`);
    return result;
  });

export const getAdmin = createServerFn({ method: "GET" })
  .handler(async () => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [health, holidays, auditRows, secs, stats] = await Promise.all([
      db.from("data_health").select("endpoint, ok, last_ok_at, last_error_at, error, raw_sample").order("endpoint"),
      db.from("holidays").select("date, name").order("date"),
      db.from("audit_log").select("id, at, action, detail").order("at", { ascending: false }).limit(50),
      db.from("securities").select("symbol, backfill_attempted_at, backfill_error").eq("active", true).order("symbol").limit(1000),
      db.rpc("security_stats"),
    ]);
    const sessions = new Map((stats.data ?? []).map((s) => [s.symbol, s.sessions]));
    const list = secs.data ?? [];
    const ready = list.filter((s) => (sessions.get(s.symbol) ?? 0) >= 120).length;
    const short = list.filter((s) => (sessions.get(s.symbol) ?? 0) < 120);
    return {
      health: health.data ?? [],
      holidays: holidays.data ?? [],
      audit: auditRows.data ?? [],
      chatIds: (await getChatIds()).join(", "),
      telegramConnected: telegramConnected(),
      backfill: {
        total: list.length,
        ready,
        waiting: short.filter((s) => !s.backfill_attempted_at).length,
        short: short
          .filter((s) => s.backfill_attempted_at)
          .map((s) => ({ symbol: s.symbol, sessions: sessions.get(s.symbol) ?? 0, error: s.backfill_error })),
      },
    };
  });

export const addHoliday = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ date: dateSchema, name: z.string().trim().max(80) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { error } = await db.from("holidays").upsert({ date: data.date, name: data.name });
    if (error) throw new Error(error.message);
    await audit(null, "add_holiday", `${data.date} ${data.name}`);
    return { ok: true };
  });

export const removeHoliday = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ date: dateSchema }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { error } = await db.from("holidays").delete().eq("date", data.date);
    if (error) throw new Error(error.message);
    await audit(null, "remove_holiday", data.date);
    return { ok: true };
  });

export const saveChatIds = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ value: z.string().max(500) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { error } = await db.from("app_settings").upsert({ key: "telegram_chat_ids", value: data.value });
    if (error) throw new Error(error.message);
    await audit(null, "save_telegram_chats");
    return { saved: (await getChatIds()).length };
  });

export const importCsv = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ text: z.string().max(3_000_000) }).parse(d))
  .handler(async ({ data }) => {
    const { rows, errors } = parseHistoryCsv(data.text);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    let stored = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const part = rows.slice(i, i + 500);
      // Imported rows never replace rows already recorded from the exchange.
      const { error } = await db.from("daily_prices").upsert(part, { onConflict: "symbol,date", ignoreDuplicates: true });
      if (error) {
        errors.push(`Rows ${i + 1}-${i + part.length}: ${error.message}`);
        break;
      }
      stored += part.length;
    }
    await audit(null, "import_csv", `${stored} rows accepted, ${errors.length} problems`);
    return { stored, errors: errors.slice(0, 20), errorCount: errors.length };
  });

export const backfillBatch = createServerFn({ method: "POST" })
  .handler(async () => {
    return runBackfill(6);
  });

export const predictNow = createServerFn({ method: "POST" })
  .handler(async () => {
    const result = await runPredict();
    await audit(null, "run_predictions", result.note ?? `${result.predicted} predicted for ${result.forDate}`);
    return result;
  });
