import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { Moon, Sun, LayoutDashboard, TrendingUp, MessageCircle, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DISCLAIMER_TEXT } from "@/components/market";
import { SriLankaClock } from "@/components/sri-lanka-clock";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/predictions", label: "Predictions", icon: TrendingUp },
  { to: "/messages", label: "Messages", icon: MessageCircle },
  { to: "/admin", label: "Admin", icon: Settings },
] as const;

export function Brand() {
  return (
    <span className="flex min-w-0 items-center gap-2.5 font-semibold tracking-tight">
      <img src="/logo.png" alt="" height={24} className="h-6 w-auto rounded-sm bg-logo-surface px-1" />
      <span className="min-w-0 text-sm sm:text-base">Sethma Trust Capital</span>
    </span>
  );
}

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
  };
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}>
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="app-frame flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 lg:flex lg:flex-wrap">
          <Link to="/dashboard" aria-label="Sethma Trust Capital dashboard">
            <Brand />
          </Link>
          <nav aria-label="Main" className="mobile-navigation fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t bg-card/95 px-2 pt-2 backdrop-blur-lg lg:static lg:flex lg:w-auto lg:gap-1 lg:border-0 lg:bg-transparent lg:p-0">
            {NAV.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground lg:min-h-0 lg:flex-row lg:px-3 lg:py-1.5 lg:text-sm"
                activeProps={{ className: "bg-accent text-accent-foreground font-medium" }}
              >
                <n.icon className="size-5 lg:hidden" aria-hidden="true" />
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="contents lg:ml-auto lg:flex lg:items-center lg:gap-2">
            <div className="col-start-2 row-start-1"><ThemeToggle /></div>
            <div className="col-span-2 border-t pt-2 lg:border-0 lg:pt-0"><SriLankaClock /></div>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 px-4 py-5">{children}</main>
      <footer className="border-t">
        <p className="mx-auto max-w-7xl px-4 py-4 text-xs text-muted-foreground">
          {DISCLAIMER_TEXT} Prices come from an unofficial CSE feed and can be delayed or wrong. Daily direction
          estimates are weak signals, usually right only 50 to 55% of the time.
        </p>
      </footer>
    </div>
  );
}
