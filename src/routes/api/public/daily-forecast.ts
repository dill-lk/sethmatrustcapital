import { createFileRoute } from "@tanstack/react-router";
import { dailyOutlook } from "@/lib/cse/outlook.server";

// Public market information only: no device tokens, chat IDs, or account data.
export const Route = createFileRoute("/api/public/daily-forecast")({ server: { handlers: {
  GET: async () => {
    try { return Response.json(await dailyOutlook(), { headers: { "Cache-Control": "public, max-age=60" } }); }
    catch (e) { console.error("[daily forecast]", e); return Response.json({ ready: false, error: "Forecasts are temporarily unavailable." }, { status: 503 }); }
  },
} } });