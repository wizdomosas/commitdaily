import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BottomNav } from "@/components/BottomNav";
import { formatDistanceToNow } from "date-fns";
import { AI_PARTNER_ID } from "@/lib/commit-helpers";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/feed")({
  component: FeedPage,
});

type FeedRow = {
  id: string;
  commitment_id: string;
  event_type: string;
  user_id: string | null;
  message: string;
  created_at: string;
};

type Commitment = {
  id: string;
  target_label: string;
  created_by: string;
  partner_id: string | null;
};

type Profile = { id: string; name: string; avatar_url: string | null };
type Checkin = { id: string; commitment_id: string; user_id: string; date: string; checked_in_at: string };
type Reaction = { id: string; checkin_id: string; from_user_id: string; reaction_type: string };

const REACTIONS: { key: string; emoji: string; label: string }[] = [
  { key: "heart", emoji: "❤️", label: "Love" },
  { key: "fire", emoji: "🔥", label: "Fire" },
  { key: "clap", emoji: "👏", label: "Applause" },
  { key: "muscle", emoji: "💪", label: "Strength" },
];

function relTime(iso: string) {
  const d = new Date(iso);
  const diffMs = Date.now() - d.getTime();
  if (diffMs < 60_000) return "Just now";
  return formatDistanceToNow(d, { addSuffix: true });
}

function extractNumber(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = s.match(/\d+/);
  return m ? Number(m[0]) : null;
}

function FeedPage() {
  const navigate = useNavigate();
  const [me, setMe] = useState<string | null>(null);
  const [items, setItems] = useState<FeedRow[]>([]);
  const [commitments, setCommitments] = useState<Record<string, Commitment>>({});
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [checkinByEvent, setCheckinByEvent] = useState<Record<string, Checkin>>({});
  const [reactions, setReactions] = useState<Record<string, Reaction[]>>({});
  const [loading, setLoading] = useState(true);

  async function load() {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    setMe(u.user.id);

    const { data: cms } = await supabase
      .from("commitments")
      .select("id, target_label, created_by, partner_id")
      .or(`created_by.eq.${u.user.id},partner_id.eq.${u.user.id}`);
    const cmList = (cms ?? []) as Commitment[];
    const cmMap: Record<string, Commitment> = {};
    cmList.forEach((c) => (cmMap[c.id] = c));
    setCommitments(cmMap);
    const ids = cmList.map((c) => c.id);
    if (!ids.length) {
      setLoading(false);
      return;
    }

    const [{ data: feed }, { data: cks }] = await Promise.all([
      supabase
        .from("activity_feed")
        .select("*")
        .in("commitment_id", ids)
        .order("created_at", { ascending: false })
        .limit(80),
      supabase
        .from("checkins")
        .select("id, commitment_id, user_id, date, checked_in_at")
        .in("commitment_id", ids)
        .order("checked_in_at", { ascending: false })
        .limit(200),
    ]);

    const rows = (feed ?? []) as FeedRow[];
    setItems(rows);

    // Map checkin events to their corresponding checkin row by user + date proximity
    const ckList = (cks ?? []) as Checkin[];
    const eventToCheckin: Record<string, Checkin> = {};
    for (const ev of rows) {
      if (ev.event_type !== "checkin" || !ev.user_id) continue;
      const evDate = new Date(ev.created_at);
      const match = ckList.find(
        (c) =>
          c.commitment_id === ev.commitment_id &&
          c.user_id === ev.user_id &&
          Math.abs(new Date(c.checked_in_at).getTime() - evDate.getTime()) < 5 * 60_000,
      );
      if (match) eventToCheckin[ev.id] = match;
    }
    setCheckinByEvent(eventToCheckin);

    // Load reactions for matched checkins
    const ckIds = Object.values(eventToCheckin).map((c) => c.id);
    if (ckIds.length) {
      const { data: rx } = await supabase
        .from("reactions")
        .select("id, checkin_id, from_user_id, reaction_type")
        .in("checkin_id", ckIds);
      const byCk: Record<string, Reaction[]> = {};
      (rx ?? []).forEach((r) => {
        (byCk[r.checkin_id] = byCk[r.checkin_id] ?? []).push(r as Reaction);
      });
      setReactions(byCk);
    }

    // Load profiles for unique participants (creator + partner across commitments + feed user_ids)
    const userIds = new Set<string>();
    cmList.forEach((c) => {
      userIds.add(c.created_by);
      if (c.partner_id) userIds.add(c.partner_id);
    });
    rows.forEach((r) => r.user_id && userIds.add(r.user_id));
    userIds.delete(AI_PARTNER_ID);
    const profMap: Record<string, Profile> = {};
    await Promise.all(
      Array.from(userIds).map(async (uid) => {
        const { data } = await supabase.rpc("get_public_profile", { _user_id: uid });
        const p = Array.isArray(data) ? data[0] : data;
        if (p) profMap[uid] = p as Profile;
      }),
    );
    profMap[AI_PARTNER_ID] = { id: AI_PARTNER_ID, name: "Solo (AI)", avatar_url: null };
    setProfiles(profMap);

    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggleReaction(checkinId: string, key: string) {
    if (!me) return;
    const existing = (reactions[checkinId] ?? []).find(
      (r) => r.from_user_id === me && r.reaction_type === key,
    );
    if (existing) {
      // optimistic
      setReactions((prev) => ({
        ...prev,
        [checkinId]: (prev[checkinId] ?? []).filter((r) => r.id !== existing.id),
      }));
      const { error } = await supabase.from("reactions").delete().eq("id", existing.id);
      if (error) toast.error("Couldn't remove reaction");
    } else {
      const optimistic: Reaction = {
        id: `tmp-${Math.random()}`,
        checkin_id: checkinId,
        from_user_id: me,
        reaction_type: key,
      };
      setReactions((prev) => ({
        ...prev,
        [checkinId]: [...(prev[checkinId] ?? []), optimistic],
      }));
      const { data, error } = await supabase
        .from("reactions")
        .insert({ checkin_id: checkinId, from_user_id: me, reaction_type: key })
        .select("id, checkin_id, from_user_id, reaction_type")
        .single();
      if (error) {
        setReactions((prev) => ({
          ...prev,
          [checkinId]: (prev[checkinId] ?? []).filter((r) => r.id !== optimistic.id),
        }));
        toast.error("Couldn't send reaction");
      } else if (data) {
        setReactions((prev) => ({
          ...prev,
          [checkinId]: (prev[checkinId] ?? []).map((r) => (r.id === optimistic.id ? (data as Reaction) : r)),
        }));
      }
    }
  }

  const empty = !loading && items.length === 0;

  return (
    <main className="min-h-dvh bg-background pb-28">
      <div className="max-w-md mx-auto px-6 pt-12">
        <header>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Your Story</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Everything that's happened between you.
          </p>
        </header>

        {loading && (
          <div className="mt-10 text-sm text-muted-foreground">Loading…</div>
        )}

        {empty && <EmptyState onCheckIn={() => navigate({ to: "/checkin" })} />}

        {!loading && items.length > 0 && (
          <ul className="mt-8 space-y-3">
            {items.map((it) => {
              const c = commitments[it.commitment_id];
              const author = it.user_id ? profiles[it.user_id] : undefined;
              const ck = checkinByEvent[it.id];
              const ckReactions = ck ? reactions[ck.id] ?? [] : [];
              return (
                <FeedItem
                  key={it.id}
                  item={it}
                  commitment={c}
                  author={author}
                  meId={me}
                  checkinId={ck?.id}
                  reactionsForCheckin={ckReactions}
                  onToggleReaction={toggleReaction}
                />
              );
            })}
          </ul>
        )}
      </div>
      <BottomNav />
    </main>
  );
}

function EmptyState({ onCheckIn }: { onCheckIn: () => void }) {
  return (
    <div className="mt-16 flex flex-col items-center text-center">
      <div className="relative h-32 w-44" aria-hidden>
        <div
          className="absolute left-2 top-2 size-24 rounded-full opacity-90"
          style={{ background: "#1A1A2E" }}
        />
        <div
          className="absolute right-2 bottom-2 size-24 rounded-full mix-blend-multiply opacity-90"
          style={{ background: "#F5A623" }}
        />
      </div>
      <p className="mt-8 text-lg font-medium text-foreground">
        This is where your story begins.
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        Check in today and start writing it.
      </p>
      <button
        onClick={onCheckIn}
        className="mt-8 rounded-[12px] bg-accent px-6 py-3 text-sm font-semibold text-accent-foreground hover:opacity-95 active:scale-[0.99] transition"
      >
        Check in now
      </button>
    </div>
  );
}

function Avatar({ profile, size = 36 }: { profile?: Profile; size?: number }) {
  const initial = (profile?.name ?? "?").trim().charAt(0).toUpperCase();
  if (profile?.avatar_url) {
    return (
      <img
        src={profile.avatar_url}
        alt={profile.name}
        className="rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="rounded-full bg-secondary text-foreground grid place-items-center font-medium"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden
    >
      {initial}
    </div>
  );
}

function FeedItem({
  item,
  commitment,
  author,
  meId,
  checkinId,
  reactionsForCheckin,
  onToggleReaction,
}: {
  item: FeedRow;
  commitment?: Commitment;
  author?: Profile;
  meId: string | null;
  checkinId?: string;
  reactionsForCheckin: Reaction[];
  onToggleReaction: (checkinId: string, key: string) => void;
}) {
  const name = author?.name ?? "Someone";
  const ts = relTime(item.created_at);
  const target = commitment?.target_label ?? "their commitment";

  switch (item.event_type) {
    case "checkin": {
      // Tally reaction counts per type
      const counts: Record<string, number> = {};
      const mine = new Set<string>();
      reactionsForCheckin.forEach((r) => {
        counts[r.reaction_type] = (counts[r.reaction_type] ?? 0) + 1;
        if (meId && r.from_user_id === meId) mine.add(r.reaction_type);
      });
      return (
        <li className="rounded-[16px] border border-border bg-card p-5">
          <div className="flex gap-4">
            <Avatar profile={author} />
            <div className="flex-1 min-w-0">
              <p className="text-sm text-foreground">
                <span className="font-semibold">{name}</span>
                <span className="text-muted-foreground"> completed </span>
                <span className="font-medium">{target}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{ts}</p>
            </div>
            <span className="size-8 rounded-full bg-accent/15 text-accent grid place-items-center text-sm shrink-0">
              ✓
            </span>
          </div>
          {checkinId && (
            <div className="mt-4 flex items-center gap-1.5">
              {REACTIONS.map((r) => {
                const count = counts[r.key] ?? 0;
                const active = mine.has(r.key);
                return (
                  <button
                    key={r.key}
                    onClick={() => onToggleReaction(checkinId, r.key)}
                    aria-label={r.label}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs transition ${
                      active
                        ? "bg-accent/15 ring-1 ring-accent/40"
                        : "bg-secondary hover:bg-secondary/70"
                    }`}
                  >
                    <span>{r.emoji}</span>
                    {count > 0 && (
                      <span className="text-muted-foreground tabular-nums">{count}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </li>
      );
    }

    case "streak_milestone": {
      const n = extractNumber(item.message) ?? 0;
      return (
        <li
          className="rounded-[16px] p-7 text-center"
          style={{
            background: "linear-gradient(180deg, #F5A623 0%, #E5941A 100%)",
            boxShadow: "0 8px 32px -8px rgba(245, 166, 35, 0.45)",
          }}
        >
          <p
            className="font-semibold text-white leading-none tabular-nums"
            style={{ fontSize: 64 }}
          >
            {n}
          </p>
          <p className="mt-2 text-sm uppercase tracking-[0.18em] text-white/90 font-medium">
            Day Streak
          </p>
          <p className="mt-4 text-sm text-white/95">
            You've both shown up for {n} days straight.
          </p>
          <p className="mt-3 text-xs text-white/70">{ts}</p>
        </li>
      );
    }

    case "grace_day_used": {
      return (
        <li className="rounded-[16px] bg-muted/60 border border-border p-5">
          <div className="flex gap-4">
            <Avatar profile={author} />
            <div className="flex-1 min-w-0">
              <p className="text-sm text-foreground">
                <span className="font-medium">{name}</span> had a tough day.
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Grace day used. Streak protected.
              </p>
              <p className="mt-2 text-xs text-muted-foreground">{ts}</p>
            </div>
          </div>
        </li>
      );
    }

    case "streak_broke": {
      const n = extractNumber(item.message) ?? extractNumber(target) ?? 0;
      const hoursSince = (Date.now() - new Date(item.created_at).getTime()) / 3_600_000;
      return (
        <li className="rounded-[16px] border border-border bg-card p-5">
          <p className="text-base font-medium text-foreground">
            Your {n > 0 ? `${n}-day ` : ""}streak ended.
          </p>
          {n > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              That was {n} days of real commitment. It counts.
            </p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">{ts}</p>
          {hoursSince > 24 && (
            <button
              onClick={() => window.location.assign("/checkin")}
              className="mt-4 text-sm font-medium text-accent hover:underline"
            >
              Start again →
            </button>
          )}
        </li>
      );
    }

    case "partner_joined": {
      return (
        <li
          className="rounded-[16px] p-5 border"
          style={{
            background: "color-mix(in oklab, #F5A623 8%, transparent)",
            borderColor: "color-mix(in oklab, #F5A623 30%, transparent)",
          }}
        >
          <div className="flex gap-4">
            <Avatar profile={author} />
            <div className="flex-1 min-w-0">
              <p className="text-sm text-foreground">
                <span className="font-semibold">{name}</span> joined your commitment.
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Your shared streak starts today.
              </p>
              <p className="mt-2 text-xs text-muted-foreground">{ts}</p>
            </div>
            <span className="text-accent text-lg shrink-0">✦</span>
          </div>
        </li>
      );
    }

    case "streak_restarted": {
      const n = extractNumber(item.message) ?? 0;
      return (
        <li className="rounded-[16px] border border-border bg-card p-5">
          <p className="text-base font-semibold text-foreground">You're back.</p>
          <p className="mt-1 text-sm text-muted-foreground">Day 1 of a new streak.</p>
          {n > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              The {n}-day streak you built together still happened.
            </p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">{ts}</p>
        </li>
      );
    }

    default:
      return (
        <li className="rounded-[16px] border border-border bg-card p-5">
          <p className="text-sm text-foreground">
            <span className="font-medium">{name}</span>{" "}
            <span className="text-muted-foreground">{item.message}</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{ts}</p>
        </li>
      );
  }
}
