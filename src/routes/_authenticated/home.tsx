import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BottomNav } from "@/components/BottomNav";
import { categoryLabel, todayISO, AI_PARTNER_ID } from "@/lib/commit-helpers";
import { toast } from "sonner";
import { Copy, CheckCircle2 } from "lucide-react";

type Search = { invite?: string };

export const Route = createFileRoute("/_authenticated/home")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    invite: typeof s.invite === "string" ? s.invite : undefined,
  }),
  component: HomePage,
});

function HomePage() {
  const navigate = useNavigate();
  const { invite } = useSearch({ from: "/_authenticated/home" });
  const [loading, setLoading] = useState(true);
  const [commitment, setCommitment] = useState<any>(null);
  const [partner, setPartner] = useState<any>(null);
  const [streak, setStreak] = useState<any>(null);
  const [myCheckin, setMyCheckin] = useState<any>(null);
  const [partnerCheckin, setPartnerCheckin] = useState<any>(null);
  const [me, setMe] = useState<any>(null);

  async function load() {
    setLoading(true);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    setMe(u.user);

    const { data: cms } = await supabase
      .from("commitments")
      .select("*")
      .or(`created_by.eq.${u.user.id},partner_id.eq.${u.user.id}`)
      .order("created_at", { ascending: false })
      .limit(1);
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

    const today = todayISO();
    const { data: cks } = await supabase
      .from("checkins").select("*").eq("commitment_id", c.id).eq("date", today);
    setMyCheckin(cks?.find((x) => x.user_id === u.user!.id) ?? null);
    setPartnerCheckin(partnerId ? cks?.find((x) => x.user_id === partnerId) ?? null : null);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  if (loading) {
    return <main className="min-h-dvh bg-background grid place-items-center text-muted-foreground">Loading…</main>;
  }
  if (!commitment) return null;

  const inviteLink = typeof window !== "undefined"
    ? `${window.location.origin}/invite/${commitment.invite_token}`
    : `/invite/${commitment.invite_token}`;

  const isPending = commitment.status === "pending_partner" || !partner;

  return (
    <main className="min-h-dvh bg-background pb-28">
      <div className="max-w-md mx-auto px-6 pt-12">
        <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
          {categoryLabel[commitment.category] ?? commitment.category}
        </p>
        <h1 className="mt-2 text-3xl font-medium tracking-tight">{commitment.target_label}</h1>

        {isPending ? (
          <section className="mt-10 rounded-[16px] border border-border bg-card p-6">
            <h2 className="text-lg font-medium">Invite your partner</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Commit only begins when someone joins you. Share this link with one person.
            </p>
            <div className="mt-5 flex items-center gap-2 rounded-[12px] bg-secondary px-3 py-3">
              <code className="truncate text-xs text-foreground flex-1">{inviteLink}</code>
              <button
                onClick={() => { navigator.clipboard.writeText(inviteLink); toast.success("Link copied"); }}
                className="rounded-[8px] bg-primary text-primary-foreground p-2"
                aria-label="Copy link"
              ><Copy size={16} /></button>
            </div>
            {invite && (
              <p className="mt-4 text-xs text-muted-foreground">Your invite token: {invite}</p>
            )}
          </section>
        ) : (
          <>
            <section className="mt-10 rounded-[16px] border border-border bg-card p-6 text-center">
              <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Shared streak</p>
              <p className="mt-3 text-6xl font-medium tracking-tight text-foreground">
                {streak?.current_streak ?? 0}
                <span className="ml-1 text-base font-normal text-muted-foreground">days</span>
              </p>
              {streak?.longest_streak ? (
                <p className="mt-2 text-xs text-muted-foreground">Best: {streak.longest_streak} days</p>
              ) : null}
            </section>

            <section className="mt-6 grid grid-cols-2 gap-3">
              <PartnerCard label="You" name={me?.email?.split("@")[0] ?? "You"} done={!!myCheckin} />
              <PartnerCard label="Partner" name={partner?.name ?? "Partner"} done={!!partnerCheckin} />
            </section>

            <Link
              to="/checkin"
              className="mt-8 block rounded-[12px] bg-accent text-accent-foreground text-center font-medium px-5 py-4"
            >
              {myCheckin ? "You checked in today" : "Check in for today"}
            </Link>
          </>
        )}
      </div>
      <BottomNav />
    </main>
  );
}

function PartnerCard({ label, name, done }: { label: string; name: string; done: boolean }) {
  return (
    <div className="rounded-[16px] border border-border bg-card p-5">
      <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{label}</p>
      <p className="mt-2 text-base font-medium truncate">{name}</p>
      <div className={`mt-4 inline-flex items-center gap-1.5 text-xs ${done ? "text-success" : "text-muted-foreground"}`}>
        {done ? <CheckCircle2 size={14} /> : <span className="size-2 rounded-full bg-border" />}
        {done ? "Checked in" : "Waiting"}
      </div>
    </div>
  );
}
