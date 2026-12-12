import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { loadHolidays, refreshSnapshot, runPredict } from "@/lib/cse/jobs.server";
import { colomboDate, isTradingDay } from "@/lib/cse/time";

export const Route = createFileRoute("/api/public/jobs/predict")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        try {
          // Stores the final daily row for the session first, then recomputes.
          if (isTradingDay(colomboDate(Date.now()), await loadHolidays())) await refreshSnapshot();
          return Response.json(await runPredict());
        } catch (e) {
          console.error("[job predict]", e);
          return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
        }
      },
    },
  },
});
