import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BottomNav } from "@/components/BottomNav";
import { todayISO, daysBetween } from "@/lib/commit-helpers";
import { toast } from "sonner";
import { Check } from "lucide-react";

export const Route = createFileRoute("/_authenticated/checkin")({
  component: CheckinPage,
});

function CheckinPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [commitment, setCommitment] = useState<any>(null);
  const [done, setDone] = useState(false);

  async function load() {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const { data: cms } = await supabase
      .from("commitments")
      .select("*")
      .or(`created_by.eq.${u.user.id},partner_id.eq.${u.user.id}`)
      .order("created_at", { ascending: false })
      .limit(1);
    const c = cms?.[0];
    if (!c) { navigate({ to: "/onboarding" }); return; }
    setCommitment(c);
    const { data: existing } = await supabase
      .from("checkins")
      .select("id")
      .eq("commitment_id", c.id)
      .eq("user_id", u.user.id)
      .eq("date", todayISO())
      .maybeSingle();
    setDone(!!existing);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  async function submit() {
    if (!commitment) return;
    setSubmitting(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const today = todayISO();
      const { error } = await supabase.from("checkins").insert({
        commitment_id: commitment.id, user_id: u.user.id, date: today,
      });
      if (error && !error.message.includes("duplicate")) throw error;

      // Update streak if both partners checked in today
      const { data: todayCheckins } = await supabase
        .from("checkins").select("user_id")
        .eq("commitment_id", commitment.id).eq("date", today);
      const both =
        commitment.partner_id &&
        todayCheckins?.some((c) => c.user_id === commitment.created_by) &&
        todayCheckins?.some((c) => c.user_id === commitment.partner_id);

      if (both) {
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
        commitment_id: commitment.id,
        event_type: "checkin",
        user_id: u.user.id,
        message: "checked in for today",
      });

      setDone(true);
      toast.success("Checked in.");
      setTimeout(() => navigate({ to: "/home" }), 800);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not check in");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <main className="min-h-dvh grid place-items-center text-muted-foreground">Loading…</main>;

  return (
    <main className="min-h-dvh bg-background pb-28 flex flex-col">
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center max-w-md mx-auto w-full">
        <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Today</p>
        <h1 className="mt-3 text-3xl font-medium tracking-tight">{commitment?.target_label}</h1>
        <p className="mt-3 text-sm text-muted-foreground max-w-xs">
          Mark today complete when you've honored your commitment.
        </p>

        <button
          onClick={submit} disabled={done || submitting}
          className={`mt-12 size-44 rounded-full grid place-items-center transition shadow-lg ${
            done ? "bg-success text-success-foreground" : "bg-accent text-accent-foreground active:scale-95"
          } disabled:opacity-100`}
        >
          {done ? <Check size={56} strokeWidth={2.5} /> : <span className="text-lg font-medium">Mark today</span>}
        </button>

        <p className="mt-12 text-xs text-muted-foreground">
          {done ? "Honored." : "One small act, kept faithfully."}
        </p>
      </div>
      <BottomNav />
    </main>
  );
}
