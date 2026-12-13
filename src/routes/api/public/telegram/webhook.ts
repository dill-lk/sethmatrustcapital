import { createFileRoute } from "@tanstack/react-router";
import { handleUpdate } from "@/lib/cse/bot.server";

// Telegram calls this for every message sent to the bot. The caller is verified by the
// secret token registered with the webhook, which is derived from the connection key.
export const Route = createFileRoute("/api/public/telegram/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = process.env["TELEGRAM_API_KEY"];
        if (!key) return new Response("Telegram is not connected", { status: 500 });
        const { createHash, timingSafeEqual } = await import("node:crypto");
        const expected = Buffer.from(createHash("sha256").update(`telegram-webhook:${key}`).digest("base64url"));
        const actual = Buffer.from(request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "");
        if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
          return new Response("Unauthorized", { status: 401 });
        }
        let update: unknown;
        try {
          update = await request.json();
        } catch {
          return new Response("Bad request", { status: 400 });
        }
        try {
          await handleUpdate(update);
        } catch (e) {
          // Answer 200 anyway: a failed reply must not make Telegram resend the same message.
          console.error("[telegram webhook]", e);
        }
        return Response.json({ ok: true });
      },
    },
  },
});
