import { Link, useLocation } from "@tanstack/react-router";
import { Home, Activity, User, CheckCircle2 } from "lucide-react";

const tabs = [
  { to: "/home", label: "Home", Icon: Home },
  { to: "/checkin", label: "Check in", Icon: CheckCircle2 },
  { to: "/feed", label: "Feed", Icon: Activity },
  { to: "/profile", label: "You", Icon: User },
] as const;

export function BottomNav() {
  const { pathname } = useLocation();
  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 border-t border-border bg-background/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto flex max-w-md justify-around px-2 py-2">
        {tabs.map(({ to, label, Icon }) => {
          const active = pathname === to;
          return (
            <li key={to}>
              <Link
                to={to}
                className={`flex flex-col items-center gap-1 px-3 py-2 rounded-[12px] transition ${
                  active ? "text-foreground" : "text-muted-foreground"
                }`}
              >
                <Icon size={22} strokeWidth={active ? 2.25 : 1.75} />
                <span className="text-[11px] tracking-wide">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
