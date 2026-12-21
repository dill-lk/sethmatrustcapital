import { useEffect, useState } from "react";

export function SriLankaClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const update = () => setNow(new Date());
    update();
    const timer = setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, []);
  return <div className="shrink-0 text-right text-xs text-muted-foreground">
    <p>Sri Lanka · UTC+5:30</p>
    <time aria-label="Current Sri Lanka time" dateTime={now?.toISOString()} className="block min-w-40 whitespace-nowrap font-medium text-foreground tabular-nums">
      {now ? now.toLocaleString("en-GB", { timeZone: "Asia/Colombo", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) : "—"}
    </time>
  </div>;
}