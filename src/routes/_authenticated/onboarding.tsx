import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/onboarding")({
  component: Onboarding,
});

const CATEGORIES = [
  { id: "health", label: "Health", desc: "Move your body, eat well, rest." },
  { id: "faith", label: "Faith", desc: "Prayer, scripture, reflection." },
  { id: "personal_growth", label: "Personal Growth", desc: "Read, journal, learn." },
] as const;

const TYPES: Record<string, { id: string; label: string }[]> = {
  health: [
    { id: "walk_daily", label: "Walk daily" },
    { id: "workout", label: "Workout" },
    { id: "sleep_early", label: "Sleep early" },
  ],
  faith: [
    { id: "pray_daily", label: "Pray daily" },
    { id: "scripture", label: "Read scripture" },
    { id: "meditate", label: "Meditate" },
  ],
  personal_growth: [
    { id: "read", label: "Read" },
    { id: "journal", label: "Journal" },
    { id: "learn", label: "Learn something new" },
  ],
};

function Onboarding() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [category, setCategory] = useState<string>("");
  const [type, setType] = useState<string>("");
  const [target, setTarget] = useState("");
  const [loading, setLoading] = useState(false);

  // If already has a commitment, skip onboarding
  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data } = await supabase
        .from("commitments")
        .select("id")
        .or(`created_by.eq.${u.user.id},partner_id.eq.${u.user.id}`)
        .limit(1);
      if (data && data.length > 0) navigate({ to: "/home", replace: true });
    })();
  }, [navigate]);

  async function create() {
    setLoading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const { data, error } = await supabase
        .from("commitments")
        .insert({
          category, commitment_type: type, target_label: target,
          created_by: u.user.id, status: "pending_partner",
        })
        .select("invite_token")
        .single();
      if (error) throw error;
      navigate({ to: "/home", search: { invite: data.invite_token } as never });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create commitment");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-dvh bg-background px-6 py-10 pb-32">
      <div className="max-w-md mx-auto">
        <div className="flex gap-1.5 mb-8">
          {[1, 2, 3].map((n) => (
            <div key={n} className={`h-1 flex-1 rounded-full ${n <= step ? "bg-accent" : "bg-border"}`} />
          ))}
        </div>

        {step === 1 && (
          <>
            <h1 className="text-3xl font-medium tracking-tight">What matters most?</h1>
            <p className="mt-2 text-muted-foreground">Pick one area to commit to.</p>
            <div className="mt-8 space-y-3">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  onClick={() => { setCategory(c.id); setStep(2); }}
                  className={`w-full text-left rounded-[16px] border p-5 transition ${
                    category === c.id ? "border-accent bg-card" : "border-border bg-card hover:border-foreground/20"
                  }`}
                >
                  <div className="text-base font-medium">{c.label}</div>
                  <div className="mt-1 text-sm text-muted-foreground">{c.desc}</div>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="text-3xl font-medium tracking-tight">What will you do?</h1>
            <p className="mt-2 text-muted-foreground">Choose a daily practice.</p>
            <div className="mt-8 space-y-3">
              {TYPES[category]?.map((t) => (
                <button
                  key={t.id}
                  onClick={() => { setType(t.id); setStep(3); }}
                  className={`w-full text-left rounded-[16px] border p-5 transition ${
                    type === t.id ? "border-accent bg-card" : "border-border bg-card hover:border-foreground/20"
                  }`}
                >
                  <div className="text-base font-medium">{t.label}</div>
                </button>
              ))}
            </div>
            <button onClick={() => setStep(1)} className="mt-6 text-sm text-muted-foreground">← back</button>
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="text-3xl font-medium tracking-tight">Define your target.</h1>
            <p className="mt-2 text-muted-foreground">A specific, measurable daily goal.</p>
            <input
              type="text"
              placeholder="e.g. 8,000 steps, 30 minutes"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="mt-8 w-full rounded-[12px] border border-input bg-card px-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              onClick={create} disabled={!target || loading}
              className="mt-6 w-full rounded-[12px] bg-primary px-5 py-3.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {loading ? "…" : "Create commitment"}
            </button>
            <button onClick={() => setStep(2)} className="mt-6 text-sm text-muted-foreground">← back</button>
          </>
        )}
      </div>
    </main>
  );
}
