import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { runBackfill } from "@/lib/cse/jobs.server";

export const Route = createFileRoute("/api/public/jobs/backfill")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        try {
          return Response.json({ ok: true, ...(await runBackfill(6)) });
        } catch (e) {
          console.error("[job backfill]", e);
          return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
        }
      },
    },
  },
});
