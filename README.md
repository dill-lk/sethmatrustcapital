# Sethma Trust Capital

A dashboard for the Colombo Stock Exchange: live prices and indices, stored daily history, next-day
statistical estimates with honest backtest hit-rates, and scheduled Telegram messages.

**Statistical estimate, not financial advice.**

## Read this first

- **The CSE API is unofficial.** It is the feed behind cse.lk, it is undocumented and it can change or stop
  without notice. Every call has a timeout, retries and a health record (Admin → Data health shows the raw
  failing response).
- **History is about one year.** The feed returns roughly 240 daily rows per security. Older history can be
  imported in Admin as CSV (`symbol,date,close,volume`).
- **Predictions are weak signals.** Daily direction is usually called correctly only 50–55% of the time.
  Each estimate is shown with its own backtest hit-rate; only those at 52% or more are listed as signals.
- **Check CSE terms and licensing before any public or commercial use**, and avoid high-frequency calls. If
  estimates are shown to anyone but the owner, check SEC Sri Lanka rules.
- **There is no sign-in**, by the owner's choice. Anyone who can open the app can view it and use the Admin
  and Messages actions. Limit who can open the published app in the project's publish settings.

## How it is built

TanStack Start (React 19, TypeScript, Tailwind v4) on Lovable Cloud (Postgres). This replaces the
Next.js + Vercel stack named in the original brief; features are the same.

| Part | Where |
| --- | --- |
| CSE parsers (tolerant, tested) | `src/lib/cse/parsers.ts` |
| CSE fetch: timeout, retry, health | `src/lib/cse/cse.server.ts` |
| Jobs: snapshot, backfill, predict, messages | `src/lib/cse/jobs.server.ts` |
| Prediction model (ridge, time-ordered validation) | `src/lib/cse/predict.ts` |
| Message text | `src/lib/cse/messages.ts` |
| Colombo time, holiday and weekend rules | `src/lib/cse/time.ts` |
| Server functions the pages call | `src/lib/cse/app.functions.ts` |
| Job endpoints | `src/routes/api/public/jobs/*` |

The browser never calls cse.lk. The latest snapshot is cached in the database for 25 seconds during market
hours (15 minutes otherwise).

## Schedules (UTC; Colombo is UTC+5:30)

| Job | Cron (UTC) | Colombo time |
| --- | --- | --- |
| snapshot | `* 3-9 * * 1-5` | every minute; the job itself only works 09:25–14:45 |
| backfill | `*/5 * * * *` | six securities per run until all have history |
| predict | `30 9 * * 1-5` | 15:00, after the close |
| morning message | `30 3 * * 1-5` | 09:00 |
| closing message | `15 9 * * 1-5` | 14:45 |

Schedules are managed by Lovable Cloud and carry their own credential; each job endpoint rejects callers
without it. Runs start within a few seconds of the minute. Holidays are edited in Admin; jobs skip weekends,
holidays and days the exchange reports no session.

## Telegram

1. Create a bot with [@BotFather](https://t.me/BotFather).
2. Connect Telegram to this project in Lovable (ask in the chat) and enter the bot token there.
3. Send any message to your bot, open Admin → Telegram, press "Find my chat id", and save the id. Several
   ids can be saved, separated by commas.
4. Messages → "Send test now".

## Run and test

```
bun install
bun run dev
bunx vitest run
```

Tests cover the CSE parsers (several row shapes), the prediction engine (including no look-ahead), the
message formatters, and the holiday and weekend skip rules.

## Requirement checklist

| Requirement | Status | Notes |
| --- | --- | --- |
| Live prices, ASPI, S&P SL20, totals, auto-refresh | Done | 60 s in market hours |
| Daily history in a database | Done | Idempotent upserts; session date taken from the exchange |
| Next-day predictions with backtest | Done | Ridge regression; gradient boosting not added |
| Telegram 09:00 and 14:45, weekdays, holidays skipped | Partial | Built and scheduled; Telegram is not connected yet |
| Login, roles, 2FA, audit of logins | Not done | Removed at the owner's request |
| Next.js, Vercel, Drizzle/Prisma, `.env.example` | Not done | Built on TanStack Start + Lovable Cloud instead |
| CSE etiquette: server-side only, retries, cache, 3 at a time | Done | |
| Full symbol as key, share class shown | Done | |
| Backfill, resumable, batches of six | Done | |
| CSV import of older history | Done | |
| Market forecast (average stock, ASPI) | Partial | ASPI estimate needs 120 recorded ASPI sessions |
| Dashboard, stock detail, predictions, messages, admin | Done | User management not applicable |
| Light and dark mode, mobile layout | Done | |
| Data health page with raw failing response | Done | |
| Rate limiting, strict CSP / X-Frame-Options headers | Not done | Not added; hosting provides HTTPS |
| Tests | Partial | Auth guard tests not applicable (no sign-in) |
