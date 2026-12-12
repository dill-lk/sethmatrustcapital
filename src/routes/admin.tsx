import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { addHoliday, backfillBatch, findChats, importCsv, removeHoliday, saveChatIds } from "@/lib/cse/app.functions";
import { adminQuery } from "@/lib/cse/queries";
import { fmtTime } from "@/lib/format";
import { Empty, Panel } from "@/components/market";
import { RouteError, RouteNotFound } from "@/components/route-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin · Sethma Trust Capital" },
      { name: "description", content: "Data health, price history, holidays and Telegram settings." },
      { property: "og:title", content: "Admin · Sethma Trust Capital" },
      { property: "og:description", content: "Data health, price history, holidays and Telegram settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(adminQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: AdminPage,
});

function AdminPage() {
  const { data } = useSuspenseQuery(adminQuery);
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries();
  const fail = () => toast.error("That did not go through. Try again in a moment.");

  const runBatch = useServerFn(backfillBatch);
  const stop = useRef(false);
  const [filling, setFilling] = useState<string | null>(null);
  const fill = async () => {
    stop.current = false;
    setFilling("Starting…");
    try {
      for (let i = 0; i < 80 && !stop.current; i++) {
        const r = await runBatch();
        setFilling(`${r.remaining} securities left to fetch`);
        if (r.processed === 0 || r.remaining === 0) break;
      }
      toast.success("History fetch finished for now");
    } catch {
      fail();
    }
    setFilling(null);
    void refresh();
  };

  const addFn = useServerFn(addHoliday);
  const removeFn = useServerFn(removeHoliday);
  const [hDate, setHDate] = useState("");
  const [hName, setHName] = useState("");
  const add = useMutation({ mutationFn: () => addFn({ data: { date: hDate, name: hName } }), onSuccess: () => { setHDate(""); setHName(""); void refresh(); }, onError: fail });
  const remove = useMutation({ mutationFn: (date: string) => removeFn({ data: { date } }), onSuccess: () => void refresh(), onError: fail });

  const saveFn = useServerFn(saveChatIds);
  const findFn = useServerFn(findChats);
  const [chats, setChats] = useState(data.chatIds);
  const save = useMutation({
    mutationFn: () => saveFn({ data: { value: chats } }),
    onSuccess: (r) => { toast.success(`${r.saved} chat${r.saved === 1 ? "" : "s"} saved`); void refresh(); },
    onError: fail,
  });
  const find = useMutation({ mutationFn: () => findFn(), onError: fail });

  const importFn = useServerFn(importCsv);
  const [csvResult, setCsvResult] = useState<{ stored: number; errors: string[]; errorCount: number } | null>(null);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > 2_500_000) throw new Error("big");
      return importFn({ data: { text: await file.text() } });
    },
    onSuccess: (r) => { setCsvResult(r); void refresh(); },
    onError: (e) => toast.error(e.message === "big" ? "That file is over 2.5 MB. Split it into smaller files." : "The file could not be imported."),
  });

  const pct = data.backfill.total ? Math.round((data.backfill.ready / data.backfill.total) * 100) : 0;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">Admin</h1>

      <Panel title="Data health" note="Unofficial CSE feed, one row per part">
        {data.health.length === 0 ? (
          <Empty>The feed has not been called yet. Open the dashboard once to trigger the first call.</Empty>
        ) : (
          <ul className="divide-y text-sm">
            {data.health.map((h) => (
              <li key={h.endpoint} className="py-2">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                  <span className="truncate font-mono text-xs">{h.endpoint}</span>
                  <span className={h.ok ? "text-up" : "text-down"}>{h.ok ? "✓ Working" : "✕ Failing"}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Last good answer {fmtTime(h.last_ok_at)}
                  {h.last_error_at ? ` · last problem ${fmtTime(h.last_error_at)}` : ""}
                </p>
                {h.error ? (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs">{h.ok ? "Last problem" : "What went wrong"}: {h.error}</summary>
                    {h.raw_sample ? (
                      <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-muted p-2 font-mono text-[11px] whitespace-pre-wrap">{h.raw_sample}</pre>
                    ) : (
                      <p className="mt-1 text-xs text-muted-foreground">No response body was received.</p>
                    )}
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Price history" note={`${data.backfill.ready} of ${data.backfill.total} ready`}>
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Securities with 120 sessions of history">
            <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-sm">
            Building price history {pct}%. {data.backfill.waiting} securities are waiting to be fetched; this happens on its own, six
            every five minutes, or all at once with the button.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">The exchange feed provides about one year of daily history. Older history can be added by file below.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={fill} disabled={filling !== null || data.backfill.waiting === 0}>
              {filling !== null ? "Fetching…" : "Fetch history now"}
            </Button>
            {filling !== null ? (
              <>
                <Button size="sm" variant="outline" onClick={() => { stop.current = true; }}>Stop</Button>
                <span className="text-xs text-muted-foreground" role="status">{filling}</span>
              </>
            ) : null}
          </div>
          {data.backfill.short.length > 0 ? (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer">{data.backfill.short.length} securities have under 120 sessions after fetching</summary>
              <ul className="mt-2 max-h-40 space-y-0.5 overflow-auto text-xs text-muted-foreground">
                {data.backfill.short.map((s) => (
                  <li key={s.symbol}>{s.symbol}: {s.sessions} sessions{s.error ? ` (${s.error})` : ""}</li>
                ))}
              </ul>
            </details>
          ) : null}
          <div className="mt-4 border-t pt-4">
            <Label htmlFor="csv">Import older history (CSV: symbol,date,close,volume)</Label>
            <Input
              id="csv"
              type="file"
              accept=".csv,text/csv"
              className="mt-1.5"
              disabled={upload.isPending}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ""; }}
            />
            <p className="mt-1 text-xs text-muted-foreground">Use the full symbol (JKH.N0000) and dates as YYYY-MM-DD. Rows already recorded from the exchange are kept.</p>
            {csvResult ? (
              <div className="mt-2 text-sm" role="status">
                <p>{csvResult.stored} rows accepted{csvResult.errorCount ? `, ${csvResult.errorCount} lines rejected` : ""}.</p>
                {csvResult.errors.length ? (
                  <ul className="mt-1 text-xs text-muted-foreground">{csvResult.errors.map((e) => <li key={e}>{e}</li>)}</ul>
                ) : null}
              </div>
            ) : null}
          </div>
        </Panel>

        <Panel title="CSE holidays" note="No messages or daily rows on these dates">
          <form className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); add.mutate(); }}>
            <div>
              <Label htmlFor="h-date">Date</Label>
              <Input id="h-date" type="date" required value={hDate} onChange={(e) => setHDate(e.target.value)} className="mt-1.5" />
            </div>
            <div>
              <Label htmlFor="h-name">Name</Label>
              <Input id="h-name" maxLength={80} value={hName} onChange={(e) => setHName(e.target.value)} className="mt-1.5" placeholder="Poya day" />
            </div>
            <Button type="submit" disabled={add.isPending}>Add</Button>
          </form>
          {data.holidays.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No holidays saved. Weekends are skipped already; add each CSE holiday here.</p>
          ) : (
            <ul className="mt-3 max-h-64 divide-y overflow-auto text-sm">
              {data.holidays.map((h) => (
                <li key={h.date} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-1.5">
                  <span className="tabular-nums">{h.date}</span>
                  <span className="truncate text-muted-foreground">{h.name}</span>
                  <Button size="sm" variant="ghost" onClick={() => remove.mutate(h.date)} aria-label={`Remove holiday ${h.date}`}>Remove</Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Telegram" note={data.telegramConnected ? "Connected" : "Not connected"}>
        {!data.telegramConnected ? (
          <p className="mb-3 rounded-md bg-down-soft px-3 py-2 text-sm">
            Telegram is not connected to this project yet, so messages cannot be sent. Ask in the chat to connect Telegram and approve the request.
          </p>
        ) : null}
        <form className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
          <div>
            <Label htmlFor="chats">Chat ids to send to (comma separated)</Label>
            <Input id="chats" value={chats} onChange={(e) => setChats(e.target.value)} className="mt-1.5" placeholder="123456789, -1001234567890" />
          </div>
          <Button type="submit" disabled={save.isPending}>Save</Button>
        </form>
        <div className="mt-3 text-sm">
          <Button size="sm" variant="outline" onClick={() => find.mutate()} disabled={find.isPending || !data.telegramConnected}>Find my chat id</Button>
          <span className="ml-2 text-xs text-muted-foreground">Send any message to your bot first, then press this.</span>
          {find.data ? (
            find.data.error ? <p className="mt-2 text-xs text-down">{find.data.error}</p>
            : find.data.chats.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">No recent messages to the bot were found.</p>
            : <ul className="mt-2 text-xs">{find.data.chats.map((c) => <li key={c.id}><span className="font-mono">{c.id}</span> · {c.label}</li>)}</ul>
          ) : null}
        </div>
      </Panel>

      <Panel title="Activity log" note="Latest 50 admin actions">
        {data.audit.length === 0 ? (
          <Empty>No admin actions recorded yet.</Empty>
        ) : (
          <ul className="max-h-64 divide-y overflow-auto text-sm">
            {data.audit.map((a) => (
              <li key={a.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 py-1.5">
                <span className="text-xs whitespace-nowrap text-muted-foreground">{fmtTime(a.at)}</span>
                <span className="truncate">{a.action.replaceAll("_", " ")}{a.detail ? `: ${a.detail}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
