import { createFileRoute, redirect } from "@tanstack/react-router";

// The app has no public pages: / sends everyone to the dashboard, which asks for sign-in.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "CSE Pulse" },
      { name: "description", content: "Private Colombo Stock Exchange dashboard. Sign in to continue." },
      { property: "og:title", content: "CSE Pulse" },
      { property: "og:description", content: "Private Colombo Stock Exchange dashboard. Sign in to continue." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});
