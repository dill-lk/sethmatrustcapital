<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- No sign-in: server functions in `src/lib/cse/app.functions.ts` are public by the owner's choice. Why: owner removed login; re-adding it means adding `requireSupabaseAuth` to every function.
- All CSE calls go through `cseGet` in `src/lib/cse/cse.server.ts` with a parser from `parsers.ts`. Why: timeouts, retries and the data health record live there.
- Pure logic (parsers, predict, messages, time, csv) stays free of server imports. Why: it is unit-tested in `src/test/` and shared with pages.
- Session dates come from the exchange (`marketSummery.tradeDate`), never the server clock. Why: avoids fake rows on weekends and holidays.
- Database writes use the service-role client in `*.server.ts`; tables have no browser write access. Why: jobs and admin actions share one path.
- Scheduled jobs are managed HTTP schedules hitting `src/routes/api/public/jobs/*`, each guarded by `authenticateCronRequest`. Why: no hand-rolled cron secret.
- `cseGet` reaches cse.lk through the database (`cse_request` / `cse_collect`, pg_net), not a direct fetch. Why: cse.lk answers 403 to the published site's servers; direct fetch is only the fallback when the relay itself errors.

- Prediction learning uses an immutable first-issued ledger, exact target-session closes, and bounded chronological training; only completed outcomes may select models. Why: prevents hindsight and fake live accuracy.
