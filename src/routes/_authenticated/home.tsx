import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BottomNav } from "@/components/BottomNav";
import { categoryLabel, todayISO, daysBetween, AI_PARTNER_ID, reactionEmoji } from "@/lib/commit-helpers";
import { toast } from "sonner";
import { Copy, CheckCircle2, Flame, Circle, Sparkles } from "lucide-react";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { CheckinFlow } from "@/components/CheckinFlow";

export const Route = createFileRoute("/_authenticated/home")({
  component: HomePage,
});


type Profile = { id: string; name: string; avatar_url?: string | null; is_ai?: boolean };
type Checkin = { user_id: string; date: string; id: string };

function monthStartISO() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 10);
}
function last14Dates(): string[] {
  const out: string[] = [];
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function HomePage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<any>(null);
  const [myProfile, setMyProfile] = useState<Profile | null>(null);
  const [commitment, setCommitment] = useState<any>(null);
  const [partner, setPartner] = useState<Profile | null>(null);
  const [streak, setStreak] = useState<any>(null);
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [monthCheckins, setMonthCheckins] = useState<Checkin[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [reactingTo, setReactingTo] = useState<string | null>(null);
  const [checkinOpen, setCheckinOpen] = useState(false);


  const today = todayISO();

  async function load() {
    setLoading(true);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    setMe(u.user);

    const { data: myP } = await supabase.rpc("get_public_profile", { _user_id: u.user.id });
    setMyProfile(Array.isArray(myP) ? myP[0] : myP);

    const { data: cms } = await supabase
      .from("commitments").select("*")
      .or(`created_by.eq.${u.user.id},partner_id.eq.${u.user.id}`)
      .order("created_at", { ascending: false }).limit(1);
    const c = cms?.[0];
    if (!c) { setLoading(false); navigate({ to: "/onboarding" }); return; }
    setCommitment(c);

    const partnerId = c.created_by === u.user.id ? c.partner_id : c.created_by;
    const isAi = partnerId === AI_PARTNER_ID;
    if (partnerId && !isAi) {
      const { data: pRows } = await supabase.rpc("get_public_profile", { _user_id: partnerId });
      setPartner(Array.isArray(pRows) ? pRows[0] : pRows);
    } else if (isAi) {
      setPartner({ id: AI_PARTNER_ID, name: "AI Partner", is_ai: true });
    } else setPartner(null);

    const { data: s } = await supabase.from("streaks").select("*").eq("commitment_id", c.id).maybeSingle();
    setStreak(s);

    const start = monthStartISO();
    const { data: cks } = await supabase
      .from("checkins").select("id,user_id,date")
      .eq("commitment_id", c.id).gte("date", start);
    setMonthCheckins(cks ?? []);
    setCheckins((cks ?? []).filter((x) => x.date === today));

    setLoading(false);
  }

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const partnerId = useMemo(
    () => commitment ? (commitment.created_by === me?.id ? commitment.partner_id : commitment.created_by) : null,
    [commitment, me]
  );
  const isAi = partnerId === AI_PARTNER_ID;
  const myCheckin = checkins.find((c) => c.user_id === me?.id) ?? null;
  const aiAutoChecked = isAi && new Date().getHours() >= 9;
  const partnerCheckin = isAi
    ? (aiAutoChecked ? { id: "ai", user_id: AI_PARTNER_ID, date: today } as Checkin : null)
    : (partnerId ? checkins.find((c) => c.user_id === partnerId) ?? null : null);

  async function checkInNow() {
    if (!commitment || !me) return;
    setSubmitting(true);
    try {
      const { error } = await supabase.from("checkins").insert({
        commitment_id: commitment.id, user_id: me.id, date: today,
      });
      if (error && !error.message.includes("duplicate")) throw error;

      // recalc streak if both done
      const { data: todayCks } = await supabase
        .from("checkins").select("user_id").eq("commitment_id", commitment.id).eq("date", today);
      const partnerDone = isAi
        ? aiAutoChecked
        : !!(partnerId && todayCks?.some((c) => c.user_id === partnerId));
      const meDone = todayCks?.some((c) => c.user_id === me.id);
      if (partnerDone && meDone) {
        const { data: s } = await supabase
          .from("streaks").select("*").eq("commitment_id", commitment.id).maybeSingle();
        if (!s) {
          await supabase.from("streaks").insert({
            commitment_id: commitment.id, current_streak: 1, longest_streak: 1, last_updated: today,
          });
        } else {
          const gap = s.last_updated ? daysBetween(s.last_updated, today) : 999;
          const next = gap === 1 ? s.current_streak + 1 : gap === 0 ? s.current_streak : 1;
          await supabase.from("streaks").update({
            current_streak: next,
            longest_streak: Math.max(next, s.longest_streak),
            last_updated: today,
          }).eq("commitment_id", commitment.id);
        }
      }
      await supabase.from("activity_feed").insert({
        commitment_id: commitment.id, event_type: "checkin", user_id: me.id, message: "checked in for today",
      });
      toast.success("Checked in.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not check in");
    } finally {
      setSubmitting(false);
    }
  }

  async function sendReaction(checkinId: string, type: string) {
    if (!me) return;
    setReactingTo(type);
    try {
      const { error } = await supabase.from("reactions").insert({
        checkin_id: checkinId, from_user_id: me.id, reaction_type: type,
      });
      if (error) throw error;
      toast.success("Sent");
    } catch (e) {
      toast.error("Could not send");
    } finally {
      setReactingTo(null);
    }
  }

  if (loading) {
    return <main className="min-h-dvh bg-background grid place-items-center text-muted-foreground">Loading…</main>;
  }
  if (!commitment) return null;

  const isPending = commitment.status === "pending_partner" || (!partner && !isAi);
  const myName = myProfile?.name?.split(" ")[0] ?? (me?.email?.split("@")[0] ?? "You");
  const partnerName = partner?.name?.split(" ")[0] ?? "Partner";
  const graceRemaining = Math.max(0, 2 - (streak?.grace_days_used_this_month ?? 0));
  const currentStreak = streak?.current_streak ?? 0;
  const bothDone = !!myCheckin && !!partnerCheckin;

  const inviteLink = typeof window !== "undefined"
    ? `${window.location.origin}/invite/${commitment.invite_token}`
    : `/invite/${commitment.invite_token}`;

  // Streak calendar build
  const days14 = last14Dates();
  const byDate = new Map<string, Checkin[]>();
  for (const c of monthCheckins) {
    const arr = byDate.get(c.date) ?? [];
    arr.push(c);
    byDate.set(c.date, arr);
  }
  const monthDoneCount = (() => {
    const dates = new Set<string>();
    const set = new Map<string, Set<string>>();
    for (const c of monthCheckins) {
      const s = set.get(c.date) ?? new Set();
      s.add(c.user_id);
      set.set(c.date, s);
    }
    for (const [date, users] of set) {
      const partnerOk = isAi || (partnerId && users.has(partnerId));
      if (users.has(me!.id) && partnerOk) dates.add(date);
    }
    return dates.size;
  })();
  const partnerCompletionPct = (() => {
    if (!partnerId || isAi) return isAi ? 100 : 0;
    const myDays = new Set(monthCheckins.filter((c) => c.user_id === me!.id).map((c) => c.date));
    const partnerDays = new Set(monthCheckins.filter((c) => c.user_id === partnerId).map((c) => c.date));
    if (myDays.size === 0) return 0;
    let both = 0;
    for (const d of myDays) if (partnerDays.has(d)) both++;
    return Math.round((both / myDays.size) * 100);
  })();

  return (
    <main className="min-h-dvh bg-background pb-28">
      {/* SECTION 1 — Header */}
      <header className="max-w-md mx-auto px-6 pt-8 flex items-center justify-between">
        <span className="text-base font-semibold tracking-tight">Commit</span>
        <Link to="/profile" aria-label="Profile" className="size-9 rounded-full overflow-hidden bg-secondary grid place-items-center text-xs font-medium text-foreground">
          {myProfile?.avatar_url
            ? <img src={myProfile.avatar_url} alt="" className="size-full object-cover" />
            : (myName?.[0]?.toUpperCase() ?? "Y")}
        </Link>
      </header>

      <div className="max-w-md mx-auto px-6">
        {/* SECTION 2 — Streak */}
        <section className="mt-10 text-center">
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
            {categoryLabel[commitment.category] ?? commitment.category}
          </p>
          <h1 className="mt-2 text-xl font-medium tracking-tight">{commitment.target_label}</h1>

          <div className={`mt-6 ${bothDone ? "animate-commit-pulse" : ""}`}>
            <div className="text-[80px] leading-none font-extrabold tracking-tight text-foreground">
              {currentStreak}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">day streak</p>
            {currentStreak > 0 && (
              <div className="mt-2 inline-flex items-center gap-1 text-accent">
                <Flame size={18} fill="currentColor" strokeWidth={1.5} />
              </div>
            )}
          </div>

          {!isPending && (
            <div className="mt-6 grid grid-cols-2 gap-3">
              <PersonRow
                avatarUrl={partner?.avatar_url ?? null}
                isAi={!!partner?.is_ai}
                name={partnerName}
                done={!!partnerCheckin}
              />
              <PersonRow
                avatarUrl={myProfile?.avatar_url ?? null}
                name="You"
                done={!!myCheckin}
                isMe
              />
            </div>
          )}

          {graceRemaining < 2 && !isPending && (
            <div className="mt-5 inline-flex items-center px-3 py-1.5 rounded-full bg-secondary text-xs text-muted-foreground">
              {graceRemaining} grace day{graceRemaining === 1 ? "" : "s"} remaining this month
            </div>
          )}
        </section>

        {/* SECTION 3 — Today's Action Card */}
        <section className="mt-8">
          {isPending ? (
            <PendingCard
              commitment={commitment}
              inviteLink={inviteLink}
              partnerName={partner?.name}
            />
          ) : bothDone ? (
            <Card>
              <div className="flex items-center justify-center gap-6">
                <DoneTick label={partnerName} />
                <DoneTick label="You" />
              </div>
              <p className="mt-5 text-center text-sm text-foreground/80 leading-relaxed">
                You both showed up today.<br />That's what this is about.
              </p>
            </Card>
          ) : myCheckin && !partnerCheckin ? (
            <Card>
              <div className="flex items-center gap-3">
                <CheckCircle2 className="text-success" size={22} />
                <p className="text-sm font-medium">You checked in today.</p>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                {partnerName} hasn't checked in yet.
              </p>
              {partner && !isAi && (
                <>
                  <div className="mt-4 flex items-center justify-between gap-2">
                    {(["heart","fire","clap","muscle"] as const).map((k) => (
                      <button
                        key={k}
                        disabled={reactingTo === k}
                        onClick={() => sendReaction(myCheckin.id, k)}
                        className="flex-1 h-11 rounded-[12px] border border-border bg-background text-lg active:scale-95 transition"
                        aria-label={`Send ${k}`}
                      >
                        {k === "heart" ? "❤️" : k === "fire" ? "🔥" : k === "clap" ? "👏" : "💪"}
                      </button>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-center text-muted-foreground">Nudge them gently</p>
                </>
              )}
            </Card>
          ) : !myCheckin && partnerCheckin ? (
            <Card>
              <div className="flex items-center gap-3">
                <CheckCircle2 className="text-success" size={22} />
                <p className="text-sm font-medium">{partnerName} already completed today.</p>
              </div>
              <button
                onClick={checkInNow}
                disabled={submitting}
                className="mt-5 w-full rounded-[12px] bg-accent text-accent-foreground font-medium py-4"
              >
                {submitting ? "Saving…" : "Complete mine now"}
              </button>
              <p className="mt-2 text-xs text-center text-muted-foreground">Don't leave them waiting.</p>
            </Card>
          ) : (
            <Card>
              <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Today</p>
              <p className="mt-2 text-base font-medium">{commitment.target_label}</p>
              <p className="mt-3 text-sm text-muted-foreground">
                Neither of you has checked in yet today.
              </p>
              <button
                onClick={() => setCheckinOpen(true)}
                disabled={submitting}
                className="mt-5 w-full rounded-[12px] bg-accent text-accent-foreground font-medium py-4"
              >
                I completed today's commitment
              </button>

            </Card>
          )}
        </section>

        {/* SECTION 4 — Streak calendar */}
        {!isPending && (
          <section className="mt-8">
            <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Last 14 days</p>
            <div className="mt-3 -mx-1 overflow-x-auto">
              <div className="flex gap-2 px-1 min-w-max">
                {days14.map((date) => {
                  const users = new Set((byDate.get(date) ?? []).map((c) => c.user_id));
                  const meDid = users.has(me!.id);
                  const partnerDid = isAi ? true : !!(partnerId && users.has(partnerId));
                  const isFuture = date > today;
                  const both = meDid && partnerDid;
                  const half = (meDid || partnerDid) && !both;
                  const missed = !meDid && !partnerDid && !isFuture;
                  return (
                    <div key={date} className="flex flex-col items-center gap-1">
                      <div
                        className={`size-7 rounded-full border ${
                          isFuture ? "bg-secondary border-border" :
                          both ? "bg-accent border-accent" :
                          half ? "border-accent bg-gradient-to-r from-accent from-50% to-secondary to-50%" :
                          missed ? "bg-destructive/10 border-destructive/30" :
                          "bg-secondary border-border"
                        }`}
                        aria-label={date}
                      />
                      <span className="text-[10px] text-muted-foreground">
                        {new Date(date + "T00:00:00Z").getUTCDate()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* SECTION 5 — Quick stats */}
        {!isPending && (
          <section className="mt-8 grid grid-cols-3 gap-2">
            <Stat label="Best streak" value={`${streak?.longest_streak ?? 0}d`} />
            <Stat label="This month" value={`${monthDoneCount}d`} />
            <Stat label="Partner" value={`${partnerCompletionPct}%`} />
          </section>
        )}
      </div>

      <BottomNav />

      <Sheet open={checkinOpen} onOpenChange={setCheckinOpen}>
        <SheetContent side="bottom" className="rounded-t-[20px] p-0 max-h-[92dvh] overflow-y-auto sm:max-w-md sm:mx-auto">
          <CheckinFlow
            onClose={() => setCheckinOpen(false)}
            onFinished={() => load()}
          />
        </SheetContent>
      </Sheet>
    </main>
  );
}


function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-[16px] border border-border bg-card p-6">{children}</div>;
}

function PersonRow({
  avatarUrl, name, done, isAi, isMe,
}: { avatarUrl: string | null; name: string; done: boolean; isAi?: boolean; isMe?: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-[12px] border border-border bg-card px-3 py-2.5">
      <div className="size-8 rounded-full overflow-hidden bg-secondary grid place-items-center text-xs font-medium">
        {isAi ? <Sparkles size={14} className="text-accent" /> :
          avatarUrl ? <img src={avatarUrl} alt="" className="size-full object-cover" /> :
          (name?.[0]?.toUpperCase() ?? "?")}
      </div>
      <div className="flex-1 min-w-0 text-left">
        <p className="text-sm font-medium truncate">{isMe ? "You" : name}</p>
      </div>
      {done
        ? <CheckCircle2 size={18} className="text-success" />
        : <Circle size={18} className="text-muted-foreground/50" />}
    </div>
  );
}

function DoneTick({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="size-12 rounded-full bg-success/15 grid place-items-center">
        <CheckCircle2 className="text-success" size={28} />
      </div>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[12px] border border-border bg-card px-3 py-3 text-center">
      <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-semibold">{value}</p>
    </div>
  );
}

function PendingCard({
  commitment, inviteLink, partnerName,
}: { commitment: any; inviteLink: string; partnerName?: string }) {
  const [starting, setStarting] = useState(false);
  const navigate = useNavigate();

  async function startWithAi() {
    setStarting(true);
    try {
      const { error } = await supabase.from("commitments").update({
        partner_id: AI_PARTNER_ID,
        status: "active",
        started_at: new Date().toISOString(),
      }).eq("id", commitment.id);
      if (error) throw error;
      toast.success("Started with AI Partner");
      navigate({ to: "/home" });
      setTimeout(() => window.location.reload(), 100);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start");
    } finally {
      setStarting(false);
    }
  }

  return (
    <Card>
      <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{categoryLabel[commitment.category] ?? commitment.category}</p>
      <p className="mt-1 text-base font-medium">{commitment.target_label}</p>
      <p className="mt-3 text-sm text-muted-foreground">
        Waiting for {partnerName ?? "your partner"} to join…
      </p>
      <div className="mt-4 flex items-center gap-2 rounded-[12px] bg-secondary px-3 py-3">
        <code className="truncate text-xs flex-1">{inviteLink}</code>
        <button
          onClick={() => { navigator.clipboard.writeText(inviteLink); toast.success("Link copied"); }}
          className="rounded-[8px] bg-primary text-primary-foreground p-2"
          aria-label="Copy invite link"
        ><Copy size={14} /></button>
      </div>
      <button
        onClick={() => { navigator.share?.({ url: inviteLink, title: "Join my Commit" }).catch(() => {
          navigator.clipboard.writeText(inviteLink); toast.success("Link copied");
        }); }}
        className="mt-3 w-full text-xs text-muted-foreground underline underline-offset-4"
      >
        Resend invite
      </button>
      <div className="mt-5 pt-5 border-t border-border">
        <button
          onClick={startWithAi}
          disabled={starting}
          className="w-full rounded-[12px] border border-border bg-background py-3 text-sm font-medium"
        >
          {starting ? "Starting…" : "Start with AI Partner instead"}
        </button>
      </div>
    </Card>
  );
}
