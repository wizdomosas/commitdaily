import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BottomNav } from "@/components/BottomNav";
import { formatDistanceToNow } from "date-fns";

export const Route = createFileRoute("/_authenticated/feed")({
  component: FeedPage,
});

const ICON: Record<string, string> = {
  checkin: "✓",
  streak_milestone: "✦",
  grace_day_used: "◐",
  streak_broke: "○",
  partner_joined: "→",
  streak_restarted: "↻",
};

function FeedPage() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data: cms } = await supabase
        .from("commitments").select("id")
        .or(`created_by.eq.${u.user.id},partner_id.eq.${u.user.id}`);
      const ids = (cms ?? []).map((c) => c.id);
      if (!ids.length) { setLoading(false); return; }
      const { data } = await supabase
        .from("activity_feed")
        .select("*, profiles:user_id(name)")
        .in("commitment_id", ids)
        .order("created_at", { ascending: false })
        .limit(50);
      setItems(data ?? []);
      setLoading(false);
    })();
  }, []);

  return (
    <main className="min-h-dvh bg-background pb-28">
      <div className="max-w-md mx-auto px-6 pt-12">
        <h1 className="text-3xl font-medium tracking-tight">Feed</h1>
        <p className="mt-2 text-sm text-muted-foreground">Moments from your shared practice.</p>

        <ul className="mt-8 space-y-3">
          {loading && <li className="text-sm text-muted-foreground">Loading…</li>}
          {!loading && items.length === 0 && (
            <li className="rounded-[16px] border border-border bg-card p-6 text-sm text-muted-foreground">
              Nothing yet. Check in to begin.
            </li>
          )}
          {items.map((it) => (
            <li key={it.id} className="rounded-[16px] border border-border bg-card p-5 flex gap-4">
              <span className="size-9 rounded-full bg-secondary grid place-items-center text-accent text-lg">
                {ICON[it.event_type] ?? "•"}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-foreground">
                  <span className="font-medium">{it.profiles?.name ?? "Someone"}</span>{" "}
                  <span className="text-muted-foreground">{it.message}</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatDistanceToNow(new Date(it.created_at), { addSuffix: true })}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <BottomNav />
    </main>
  );
}
