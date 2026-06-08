import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AI_PARTNER_ID, categoryLabel, daysBetween, todayISO } from "@/lib/commit-helpers";
import { toast } from "sonner";
import { Check, Sparkles } from "lucide-react";

type Profile = { id: string; name: string; avatar_url?: string | null; is_ai?: boolean };
type Step = "confirm" | "done" | "missed";

export function CheckinFlow({
  onClose,
  onFinished,
}: {
  onClose: () => void;
  onFinished?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState<Step>("confirm");
  const [me, setMe] = useState<any>(null);
  const [myProfile, setMyProfile] = useState<Profile | null>(null);
  const [commitment, setCommitment] = useState<any>(null);
  const [partner, setPartner] = useState<Profile | null>(null);
  const [streak, setStreak] = useState<any>(null);
  const [alreadyDone, setAlreadyDone] = useState(false);
  const [partnerDoneToday, setPartnerDoneToday] = useState(false);
  // post-checkin state
  const [streakAfter, setStreakAfter] = useState<number>(0);
  const [streakExtended, setStreakExtended] = useState(false);
  const [showPartnerStatus, setShowPartnerStatus] = useState(false);
  // missed state
  const [graceApplied, setGraceApplied] = useState<null | boolean>(null);
  const [graceRemainingAfter, setGraceRemainingAfter] = useState(0);
  const [streakAtBreak, setStreakAtBreak] = useState(0);
  const [reactingTo, setReactingTo] = useState<string | null>(null);
  const [myCheckinId, setMyCheckinId] = useState<string | null>(null);

  const today = todayISO();

  useEffect(() => {
    (async () => {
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
      if (!c) { setLoading(false); return; }
      setCommitment(c);

      const partnerId = c.created_by === u.user.id ? c.partner_id : c.created_by;
      const isAi = partnerId === AI_PARTNER_ID;
      if (partnerId && !isAi) {
        const { data: pRows } = await supabase.rpc("get_public_profile", { _user_id: partnerId });
        setPartner(Array.isArray(pRows) ? pRows[0] : pRows);
      } else if (isAi) {
        setPartner({ id: AI_PARTNER_ID, name: "AI Partner", is_ai: true });
      }

      const { data: s } = await supabase.from("streaks").select("*").eq("commitment_id", c.id).maybeSingle();
      setStreak(s);

      const { data: cks } = await supabase
        .from("checkins").select("id,user_id,date")
        .eq("commitment_id", c.id).eq("date", today);
      const mine = cks?.find((x) => x.user_id === u.user.id) ?? null;
      setAlreadyDone(!!mine);
      setMyCheckinId(mine?.id ?? null);
      const aiAuto = isAi && new Date().getHours() >= 9;
      const pDone = isAi ? aiAuto : !!(partnerId && cks?.some((x) => x.user_id === partnerId));
      setPartnerDoneToday(pDone);
      setLoading(false);
    })();
  }, []);

  const partnerName = partner?.name?.split(" ")[0] ?? "Your partner";

  async function confirmYes() {
    if (!commitment || !me) return;
    setSubmitting(true);
    try {
      let checkinId = myCheckinId;
      if (!alreadyDone) {
        const { data: ins, error } = await supabase.from("checkins").insert({
          commitment_id: commitment.id, user_id: me.id, date: today,
        }).select("id").maybeSingle();
        if (error && !error.message.includes("duplicate")) throw error;
        checkinId = ins?.id ?? null;
        setMyCheckinId(checkinId);
      }

      const partnerId = commitment.created_by === me.id ? commitment.partner_id : commitment.created_by;
      const isAi = partnerId === AI_PARTNER_ID;
      const aiAuto = isAi && new Date().getHours() >= 9;

      const { data: todayCks } = await supabase
        .from("checkins").select("user_id").eq("commitment_id", commitment.id).eq("date", today);
      const pDone = isAi ? aiAuto : !!(partnerId && todayCks?.some((c) => c.user_id === partnerId));
      setPartnerDoneToday(pDone);

      let nextStreak = streak?.current_streak ?? 0;
      let extended = false;
      if (pDone) {
        if (!streak) {
          await supabase.from("streaks").insert({
            commitment_id: commitment.id, current_streak: 1, longest_streak: 1, last_updated: today,
          });
          nextStreak = 1; extended = true;
        } else {
          const gap = streak.last_updated ? daysBetween(streak.last_updated, today) : 999;
          const next = gap === 1 ? streak.current_streak + 1 : gap === 0 ? streak.current_streak : 1;
          extended = next > streak.current_streak;
          await supabase.from("streaks").update({
            current_streak: next,
            longest_streak: Math.max(next, streak.longest_streak ?? 0),
            last_updated: today,
          }).eq("commitment_id", commitment.id);
          nextStreak = next;
        }
      }

      await supabase.from("activity_feed").insert({
        commitment_id: commitment.id, event_type: "checkin", user_id: me.id, message: "checked in for today",
      });

      setStreakAfter(nextStreak);
      setStreakExtended(extended);
      setStep("done");
      setTimeout(() => setShowPartnerStatus(true), 1500);
      onFinished?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not check in");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmMissed() {
    if (!commitment || !me) return;
    setSubmitting(true);
    try {
      const usedThisMonth = streak?.grace_days_used_this_month ?? 0;
      const canGrace = usedThisMonth < 2 && (streak?.current_streak ?? 0) > 0;
      const currentBefore = streak?.current_streak ?? 0;

      if (canGrace && streak) {
        await supabase.from("streaks").update({
          grace_days_used_this_month: usedThisMonth + 1,
          last_updated: today,
        }).eq("commitment_id", commitment.id);
        await supabase.from("activity_feed").insert({
          commitment_id: commitment.id, event_type: "grace_day_used", user_id: me.id,
          message: "used a grace day",
        });
        setGraceApplied(true);
        setGraceRemainingAfter(Math.max(0, 2 - (usedThisMonth + 1)));
        setStreakAtBreak(currentBefore);
      } else {
        if (streak) {
          await supabase.from("streaks").update({
            current_streak: 0, last_updated: today,
          }).eq("commitment_id", commitment.id);
        }
        await supabase.from("activity_feed").insert({
          commitment_id: commitment.id, event_type: "streak_broke", user_id: me.id,
          message: "missed today",
        });
        setGraceApplied(false);
        setStreakAtBreak(currentBefore);
      }
      setStep("missed");
      onFinished?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSubmitting(false);
    }
  }

  async function sendReaction(type: string) {
    if (!me || !myCheckinId) return;
    setReactingTo(type);
    try {
      const { error } = await supabase.from("reactions").insert({
        checkin_id: myCheckinId, from_user_id: me.id, reaction_type: type,
      });
      if (error) throw error;
      toast.success("Sent");
    } catch {
      toast.error("Could not send");
    } finally {
      setReactingTo(null);
    }
  }

  if (loading) {
    return <div className="p-10 text-center text-muted-foreground text-sm">Loading…</div>;
  }
  if (!commitment) {
    return <div className="p-10 text-center text-muted-foreground text-sm">No active commitment.</div>;
  }

  // ---- Screen 1: Confirm ----
  if (step === "confirm") {
    return (
      <div className="px-6 py-10 text-center max-w-md mx-auto">
        <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
          {categoryLabel[commitment.category] ?? commitment.category} · {commitment.target_label}
        </p>
        <h2 className="mt-10 text-2xl font-medium tracking-tight leading-snug">
          Did you complete today's commitment?
        </h2>
        <button
          onClick={confirmYes}
          disabled={submitting}
          className="mt-12 w-full rounded-[12px] bg-accent text-accent-foreground font-medium py-4 active:scale-[0.99] transition"
        >
          {submitting ? "Saving…" : "Yes, I completed it"}
        </button>
        <button
          onClick={confirmMissed}
          disabled={submitting}
          className="mt-6 text-xs text-muted-foreground underline-offset-4 hover:underline"
        >
          I missed today
        </button>
      </div>
    );
  }

  // ---- Screen 2: Completion ----
  if (step === "done") {
    const dateStr = new Date().toLocaleDateString(undefined, {
      weekday: "long", month: "long", day: "numeric",
    });
    return (
      <div className="px-6 py-12 text-center max-w-md mx-auto flex flex-col items-center">
        <DrawCheck />
        <p className="mt-6 text-xs uppercase tracking-[0.18em] text-muted-foreground">{dateStr}</p>
        <h2 className="mt-2 text-5xl font-medium tracking-tight">Done.</h2>

        <div className="mt-6 inline-flex items-center gap-2">
          <span className="text-base text-foreground">
            {streakAfter}-day streak
          </span>
          {streakExtended && (
            <span className="text-sm font-medium text-accent animate-[fadeIn_0.4s_ease-out]">+1</span>
          )}
        </div>

        <div
          className={`mt-10 w-full transition-opacity duration-500 ${
            showPartnerStatus ? "opacity-100" : "opacity-0"
          }`}
        >
          {showPartnerStatus && (
            partnerDoneToday ? (
              <div className="rounded-[16px] border border-border bg-card p-5">
                <div className="flex items-center justify-center gap-6">
                  <Avatar profile={partner} />
                  <Avatar profile={myProfile} fallbackInitial="Y" />
                </div>
                <p className="mt-4 text-sm text-foreground/80">
                  So did {partnerName}. You're both on {streakAfter} days.
                </p>
              </div>
            ) : (
              <div className="rounded-[16px] border border-border bg-card p-5">
                <p className="text-sm text-foreground/80">
                  {partnerName} hasn't checked in yet today.
                </p>
                {partner && !partner.is_ai && myCheckinId && (
                  <>
                    <div className="mt-4 flex items-center justify-between gap-2">
                      {(["heart","fire","clap","muscle"] as const).map((k) => (
                        <button
                          key={k}
                          disabled={reactingTo === k}
                          onClick={() => sendReaction(k)}
                          className="flex-1 h-11 rounded-[12px] border border-border bg-background text-lg active:scale-95 transition"
                          aria-label={`Send ${k}`}
                        >
                          {k === "heart" ? "❤️" : k === "fire" ? "🔥" : k === "clap" ? "👏" : "💪"}
                        </button>
                      ))}
                    </div>
                    <p className="mt-3 text-xs text-muted-foreground">Send them something.</p>
                  </>
                )}
              </div>
            )
          )}
        </div>

        <button
          onClick={onClose}
          className="mt-12 text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Back to home
        </button>
      </div>
    );
  }

  // ---- Screen 3: Missed ----
  return (
    <div className="px-6 py-12 text-center max-w-md mx-auto">
      <h2 className="text-3xl font-medium tracking-tight">That happens.</h2>

      {graceApplied ? (
        <>
          <p className="mt-6 text-sm text-foreground/80 leading-relaxed">
            We've used one of your grace days for today.<br />
            Your streak is protected.
          </p>
          <div className="mt-8 inline-flex flex-col items-center gap-1">
            <span className="text-[64px] leading-none font-extrabold tracking-tight">
              {streakAtBreak}
            </span>
            <span className="text-xs text-muted-foreground">day streak — still intact</span>
          </div>
          <p className="mt-6 text-xs text-muted-foreground">
            {graceRemainingAfter} grace day{graceRemainingAfter === 1 ? "" : "s"} remaining this month
          </p>
          <button
            onClick={onClose}
            className="mt-10 w-full rounded-[12px] bg-accent text-accent-foreground font-medium py-4"
          >
            Back to home
          </button>
        </>
      ) : (
        <>
          <p className="mt-6 text-base text-foreground">
            Your {streakAtBreak}-day streak has ended.
          </p>
          <p className="mt-4 text-sm text-muted-foreground leading-relaxed">
            That was real. {streakAtBreak} days of showing up
            {partner ? <> with {partnerName}</> : null}.
          </p>
          <button
            onClick={onClose}
            className="mt-10 w-full rounded-[12px] bg-accent text-accent-foreground font-medium py-4"
          >
            Start again tomorrow
          </button>
          <button
            onClick={() => { toast.success("We'll remind you tomorrow."); onClose(); }}
            className="mt-3 w-full rounded-[12px] border border-border bg-card text-foreground font-medium py-4"
          >
            Set a reminder for tomorrow
          </button>
        </>
      )}
    </div>
  );
}

function Avatar({ profile, fallbackInitial }: { profile: Profile | null; fallbackInitial?: string }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative size-12 rounded-full overflow-hidden bg-secondary grid place-items-center text-sm font-medium">
        {profile?.is_ai
          ? <Sparkles size={18} className="text-accent" />
          : profile?.avatar_url
          ? <img src={profile.avatar_url} alt="" className="size-full object-cover" />
          : (profile?.name?.[0]?.toUpperCase() ?? fallbackInitial ?? "?")}
        <span className="absolute -bottom-1 -right-1 size-5 rounded-full bg-success grid place-items-center">
          <Check size={12} className="text-success-foreground" strokeWidth={3} />
        </span>
      </div>
      <span className="text-xs text-muted-foreground">{profile?.name?.split(" ")[0] ?? "You"}</span>
    </div>
  );
}

function DrawCheck() {
  return (
    <div className="size-24 rounded-full bg-success/15 grid place-items-center">
      <svg viewBox="0 0 52 52" className="size-14">
        <circle
          cx="26" cy="26" r="24"
          fill="none" stroke="currentColor"
          className="text-success/40"
          strokeWidth="2"
        />
        <path
          d="M14 27 L23 36 L39 18"
          fill="none" stroke="currentColor"
          className="text-success"
          strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"
          style={{
            strokeDasharray: 60,
            strokeDashoffset: 60,
            animation: "draw-check 0.6s ease-out 0.1s forwards",
          }}
        />
      </svg>
    </div>
  );
}
