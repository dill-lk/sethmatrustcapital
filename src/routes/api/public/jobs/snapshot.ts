import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { loadHolidays, refreshSnapshot } from "@/lib/cse/jobs.server";
import { inMarketHours } from "@/lib/cse/time";

export const Route = createFileRoute("/api/public/jobs/snapshot")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        try {
          // Runs every minute on weekdays; only the 09:25-14:45 Colombo window does any work.
          if (!inMarketHours(Date.now(), await loadHolidays())) return Response.json({ ok: true, skipped: "outside market hours" });
          const result = await refreshSnapshot();
          return Response.json({ ok: result !== null, sessionDate: result?.snapshot.sessionDate ?? null });
        } catch (e) {
          console.error("[job snapshot]", e);
          return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
        }
      },
    },
  },
});
