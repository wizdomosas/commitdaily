import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AI_PARTNER_ID } from "@/lib/commit-helpers";
import { toast } from "sonner";
import {
  Flame, Sparkles, BookOpen, Users, Bot, Share2, Copy, Check, ArrowLeft,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/onboarding")({
  component: Onboarding,
});

type CategoryId = "health" | "faith" | "personal_growth";

const CATEGORIES: {
  id: CategoryId; label: string; examples: string; Icon: React.ComponentType<{ size?: number }>;
}[] = [
  { id: "health", label: "Health", examples: "Exercise, walking, hydration", Icon: Flame },
  { id: "faith", label: "Faith", examples: "Prayer, Bible study, reflection", Icon: Sparkles },
  { id: "personal_growth", label: "Personal Growth", examples: "Reading, journaling, learning", Icon: BookOpen },
];

type CommitmentOption = { id: string; label: string; targets: string[] };

const COMMITMENTS: Record<CategoryId, CommitmentOption[]> = {
  health: [
    { id: "walk_daily", label: "Walk Daily", targets: ["5,000 steps", "8,000 steps", "10,000 steps"] },
    { id: "exercise", label: "Exercise Daily", targets: ["20 minutes", "30 minutes", "45 minutes"] },
    { id: "hydrate", label: "Drink Water Daily", targets: ["6 glasses", "8 glasses"] },
  ],
  faith: [
    { id: "pray_daily", label: "Pray Daily", targets: ["Daily completion"] },
    { id: "bible_study", label: "Bible Study Daily", targets: ["1 chapter", "2 chapters"] },
    { id: "morning_devotion", label: "Morning Devotion", targets: ["Daily completion"] },
  ],
  personal_growth: [
    { id: "read", label: "Read Daily", targets: ["10 pages", "20 pages", "30 pages"] },
    { id: "journal", label: "Journal Daily", targets: ["Daily completion"] },
    { id: "study", label: "Study Daily", targets: ["30 minutes", "60 minutes"] },
  ],
};

function Onboarding() {
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [category, setCategory] = useState<CategoryId | "">("");
  const [commitmentId, setCommitmentId] = useState("");
  const [target, setTarget] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [transition, setTransition] = useState(false);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data: p } = await supabase.from("profiles").select("name").eq("id", u.user.id).maybeSingle();
      setName(p?.name ?? "");
      const { data } = await supabase
        .from("commitments")
        .select("id")
        .or(`created_by.eq.${u.user.id},partner_id.eq.${u.user.id}`)
        .limit(1);
      if (data && data.length > 0) navigate({ to: "/home", replace: true });
    })();
  }, [navigate]);

  const selectedCommitment = useMemo(
    () => (category ? COMMITMENTS[category].find((c) => c.id === commitmentId) ?? null : null),
    [category, commitmentId],
  );

  const commitmentLabel = selectedCommitment
    ? `${selectedCommitment.label}${target && target !== "Daily completion" ? ` — ${target}` : ""}`
    : "";

  async function createCommitment(mode: "partner" | "ai") {
    setLoading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      if (!category || !selectedCommitment || !target) throw new Error("Missing selections");

      const payload =
        mode === "ai"
          ? {
              category,
              commitment_type: selectedCommitment.id,
              target_label: commitmentLabel,
              created_by: u.user.id,
              partner_id: AI_PARTNER_ID,
              status: "active",
              started_at: new Date().toISOString(),
            }
          : {
              category,
              commitment_type: selectedCommitment.id,
              target_label: commitmentLabel,
              created_by: u.user.id,
              status: "pending_partner",
            };

      const { data, error } = await supabase
        .from("commitments")
        .insert(payload)
        .select("invite_token, id")
        .single();
      if (error) throw error;
      return data;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create commitment");
      throw e;
    } finally {
      setLoading(false);
    }
  }

  async function startAiPath() {
    try {
      await createCommitment("ai");
      navigate({ to: "/home", replace: true });
    } catch {}
  }

  async function startPartnerPath() {
    // The transition moment
    setTransition(true);
    try {
      const data = await createCommitment("partner");
      const link = `${window.location.origin}/invite/${data.invite_token}`;
      // Hold the message for 2s, then reveal share sheet
      setTimeout(() => {
        setTransition(false);
        setInviteLink(link);
      }, 2000);
    } catch {
      setTransition(false);
    }
  }

  async function share() {
    if (!inviteLink) return;
    const message = `${name || "Someone"} has made a commitment to ${commitmentLabel} and wants you to hold them accountable. Join them on Commit: ${inviteLink}`;
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: "Commit with me", text: message, url: inviteLink });
        return;
      } catch { /* user canceled */ }
    }
    copyLink(message);
  }

  function whatsapp() {
    const msg = `${name || "Someone"} has made a commitment to ${commitmentLabel} and wants you to hold them accountable. Join them on Commit: ${inviteLink}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  }

  function copyLink(text?: string) {
    const t = text ?? inviteLink ?? "";
    navigator.clipboard.writeText(t);
    setCopied(true);
    toast.success("Copied");
    setTimeout(() => setCopied(false), 1500);
  }

  // Full-screen transition moment overlay
  if (transition) {
    return (
      <main className="min-h-dvh bg-background grid place-items-center px-6">
        <p className="text-2xl md:text-3xl font-medium tracking-tight text-foreground text-center animate-in fade-in zoom-in-95 duration-500">
          This is where it gets real.
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-background px-6 py-10 pb-24">
      <div className="max-w-md mx-auto">
        {/* Progress dots */}
        <div className="flex items-center justify-center gap-2 mb-10">
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className={`h-2 rounded-full transition-all ${
                n === step ? "w-6 bg-accent" : n < step ? "w-2 bg-accent" : "w-2 bg-border"
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <section className="animate-in fade-in slide-in-from-bottom-2 duration-300">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">What do you want to commit to?</h1>
            <p className="mt-2 text-muted-foreground">Choose one area to focus on.</p>

            <div className="mt-8 space-y-3">
              {CATEGORIES.map(({ id, label, examples, Icon }) => {
                const active = category === id;
                return (
                  <button
                    key={id}
                    onClick={() => setCategory(id)}
                    className={`w-full text-left rounded-[16px] border-2 p-5 transition-all ${
                      active
                        ? "border-accent bg-accent/5"
                        : "border-border bg-card hover:border-foreground/20"
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      <div className={`shrink-0 size-11 rounded-[12px] grid place-items-center ${
                        active ? "bg-accent text-accent-foreground" : "bg-secondary text-foreground"
                      }`}>
                        <Icon size={22} />
                      </div>
                      <div className="flex-1">
                        <div className="text-base font-semibold">{label}</div>
                        <div className="mt-1 text-sm text-muted-foreground">{examples}</div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => category && setStep(2)}
              disabled={!category}
              className="mt-8 w-full rounded-[12px] bg-primary px-6 py-4 text-base font-semibold text-primary-foreground disabled:opacity-40 transition"
            >
              Continue
            </button>
          </section>
        )}

        {step === 2 && category && (
          <section className="animate-in fade-in slide-in-from-bottom-2 duration-300">
            <BackBtn onClick={() => setStep(1)} />
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-foreground">What specifically will you do?</h1>
            <p className="mt-2 text-muted-foreground">Pick a daily practice and a target.</p>

            <div className="mt-8 space-y-3">
              {COMMITMENTS[category].map((c) => {
                const active = commitmentId === c.id;
                return (
                  <div key={c.id}>
                    <button
                      onClick={() => { setCommitmentId(c.id); setTarget(c.targets[0]); }}
                      className={`w-full text-left rounded-[16px] border-2 p-4 transition-all ${
                        active ? "border-accent bg-accent/5" : "border-border bg-card hover:border-foreground/20"
                      }`}
                    >
                      <div className="text-base font-semibold">{c.label}</div>
                    </button>
                    {active && (
                      <div className="mt-3 ml-1 flex flex-wrap gap-2 animate-in fade-in duration-200">
                        {c.targets.map((t) => (
                          <button
                            key={t}
                            onClick={() => setTarget(t)}
                            className={`rounded-full px-4 py-2 text-sm border transition ${
                              target === t
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-card text-foreground border-border hover:border-foreground/30"
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              onClick={() => commitmentId && target && setStep(3)}
              disabled={!commitmentId || !target}
              className="mt-8 w-full rounded-[12px] bg-primary px-6 py-4 text-base font-semibold text-primary-foreground disabled:opacity-40 transition"
            >
              Continue
            </button>
          </section>
        )}

        {step === 3 && !inviteLink && (
          <section className="animate-in fade-in slide-in-from-bottom-2 duration-300">
            <BackBtn onClick={() => setStep(2)} />
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-foreground">Who's doing this with you?</h1>
            <p className="mt-2 text-muted-foreground">
              Accountability works better together. Invite someone you trust.
            </p>

            <button
              onClick={startPartnerPath}
              disabled={loading}
              className="mt-8 w-full text-left rounded-[16px] border-2 border-accent bg-accent/5 p-6 transition hover:bg-accent/10 disabled:opacity-50"
            >
              <div className="flex items-start gap-4">
                <div className="shrink-0 size-12 rounded-[12px] grid place-items-center bg-accent text-accent-foreground">
                  <Users size={22} />
                </div>
                <div className="flex-1">
                  <div className="text-lg font-semibold text-foreground">Invite a Partner</div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Someone you care about holds you accountable.
                  </p>
                </div>
              </div>
            </button>

            <button
              onClick={startAiPath}
              disabled={loading}
              className="mt-3 w-full text-left rounded-[16px] border border-border bg-card p-5 transition hover:border-foreground/20 disabled:opacity-50"
            >
              <div className="flex items-start gap-4">
                <div className="shrink-0 size-11 rounded-[12px] grid place-items-center bg-secondary text-foreground">
                  <Bot size={20} />
                </div>
                <div className="flex-1">
                  <div className="text-base font-semibold text-foreground">Start with AI Partner</div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Start alone. An AI partner checks in with you daily.
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground/80">
                    You can add a human partner later.
                  </p>
                </div>
              </div>
            </button>
          </section>
        )}

        {step === 3 && inviteLink && (
          <section className="animate-in fade-in slide-in-from-bottom-2 duration-300">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Share your invite</h1>
            <p className="mt-2 text-muted-foreground">
              Send this to the person you want to commit with.
            </p>

            <div className="mt-6 rounded-[16px] border border-border bg-card p-5">
              <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Your commitment</p>
              <p className="mt-2 text-base font-medium">{commitmentLabel}</p>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-[12px] bg-secondary px-3 py-3">
              <code className="truncate text-xs text-foreground flex-1">{inviteLink}</code>
              <button
                onClick={() => copyLink()}
                className="rounded-[10px] bg-primary text-primary-foreground p-2.5"
                aria-label="Copy link"
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
              </button>
            </div>

            <div className="mt-6 space-y-3">
              <button
                onClick={whatsapp}
                className="w-full rounded-[12px] bg-accent text-accent-foreground px-5 py-4 text-base font-semibold flex items-center justify-center gap-2"
              >
                <Share2 size={18} /> Share on WhatsApp
              </button>
              <button
                onClick={share}
                className="w-full rounded-[12px] border border-border bg-card text-foreground px-5 py-4 text-base font-medium"
              >
                More sharing options
              </button>
              <button
                onClick={() => navigate({ to: "/home", replace: true })}
                className="w-full rounded-[12px] px-5 py-3 text-sm text-muted-foreground hover:text-foreground"
              >
                I'll share later — continue
              </button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function BackBtn({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="-ml-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition"
    >
      <ArrowLeft size={16} /> Back
    </button>
  );
}
