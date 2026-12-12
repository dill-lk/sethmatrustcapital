import { createFileRoute } from "@tanstack/react-router";

// Public health check: says the app is up and nothing else.
export const Route = createFileRoute("/api/public/health")({
  server: {
    handlers: {
      GET: async () => Response.json({ ok: true }),
    },
  },
});
