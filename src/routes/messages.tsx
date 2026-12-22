import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { sendTest } from "@/lib/cse/app.functions";
import { messagesQuery } from "@/lib/cse/queries";
import { fmtTime } from "@/lib/format";
import { Empty, Panel } from "@/components/market";
import { RouteError, RouteNotFound } from "@/components/route-error";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/messages")({
  head: () => ({
    meta: [
      { title: "Messages · Sethma Trust Capital" },
      { name: "description", content: "Preview and history of the morning and closing Telegram messages." },
      { property: "og:title", content: "Messages · Sethma Trust Capital" },
      { property: "og:description", content: "Preview and history of the morning and closing Telegram messages." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(messagesQuery),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: MessagesPage,
});

function Preview({ title, when, kind, text, ready }: { title: string; when: string; kind: "morning" | "closing"; text: string | null; ready: boolean }) {
  const queryClient = useQueryClient();
  const send = useServerFn(sendTest);
  const test = useMutation({
    mutationFn: () => send({ data: { kind } }),
    onSuccess: (r) => {
      if (r.sent) toast.success("Test message sent to Telegram");
      else toast.error(r.error ?? r.skipped ?? "The message was not sent");
      void queryClient.invalidateQueries({ queryKey: ["messages"] });
    },
    onError: () => toast.error("The message could not be sent. Try again in a moment."),
  });
  const enc = encodeURIComponent(text ?? "");
  const linkClass = "inline-flex min-h-11 items-center justify-center rounded-lg border px-3 py-2 text-xs hover:bg-accent";
  return (
    <Panel title={title} note={when}>
      {text === null ? (
        <Empty>The exchange feed did not answer, so there is nothing to preview right now.</Empty>
      ) : (
        <>
          <pre className="max-h-96 overflow-auto rounded-md bg-muted p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap">{text}</pre>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => test.mutate()} disabled={test.isPending || !ready}>
              {test.isPending ? "Sending…" : "Send test now"}
            </Button>
            <button
              type="button"
              className={linkClass}
              onClick={() => navigator.clipboard.writeText(text).then(() => toast.success("Copied"), () => toast.error("Copying is blocked in this browser"))}
            >
              Copy
            </button>
            <a className={linkClass} href={`https://wa.me/?text=${enc}`} target="_blank" rel="noreferrer">WhatsApp</a>
            <a className={linkClass} href={`https://t.me/share/url?url=${encodeURIComponent("https://www.cse.lk")}&text=${enc}`} target="_blank" rel="noreferrer">Telegram</a>
            <a className={linkClass} href={`mailto:?subject=${encodeURIComponent(title)}&body=${enc}`}>Email</a>
          </div>
        </>
      )}
    </Panel>
  );
}

function MessagesPage() {
  const { data } = useSuspenseQuery(messagesQuery);
  const ready = data.telegram.connected && data.telegram.chats > 0;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Telegram messages</h1>
        <p className="text-sm text-muted-foreground">
          Sent Monday to Friday, Sri Lanka time, and skipped on weekends and CSE holidays. Each one starts within a few
          seconds of its minute. A short AI-written note is added above the figures when a message goes out; if the
          AI is busy, the figures are sent on their own.
        </p>
      </div>
      {!ready ? (
        <p className="rounded-md border border-down bg-down-soft px-3 py-2 text-sm">
          {data.telegram.connected
            ? "Telegram is connected, but no chat is saved yet, so nothing can be sent."
            : "Telegram is not connected yet, so nothing can be sent. The previews below still show exactly what would go out."}{" "}
          <Link to="/admin" className="font-medium underline">Open Admin</Link>
        </p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Preview title="Morning estimate" when="09:00" kind="morning" text={data.morning} ready={ready} />
        <Preview
          title="Closing summary"
          when={`14:45${data.closingSessionDate ? ` · session ${data.closingSessionDate}` : ""}`}
          kind="closing"
          text={data.closing}
          ready={ready}
        />
      </div>
      <Panel title="Send history" note="Latest 50">
        {data.log.length === 0 ? (
          <Empty>Nothing has been sent or skipped yet.</Empty>
        ) : (
          <ul className="divide-y text-sm">
            {data.log.map((m) => {
              const skipped = m.ok && m.payload === "";
              return (
                <li key={m.id} className="py-2">
                  <details>
                    <summary className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-3">
                      <span className="truncate">
                        <span className="font-medium capitalize">{m.kind.replace("-", " ")}</span>
                        <span className="ml-2 text-xs text-muted-foreground">{fmtTime(m.sent_at)}</span>
                      </span>
                      <span className={skipped ? "text-muted-foreground" : m.ok ? "text-up" : "text-down"}>
                        {skipped ? "■ Skipped" : m.ok ? "✓ Sent" : "✕ Failed"}
                      </span>
                    </summary>
                    {m.error ? <p className="mt-2 text-xs text-muted-foreground">{m.error}</p> : null}
                    {m.payload ? <pre className="mt-2 rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">{m.payload}</pre> : null}
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
