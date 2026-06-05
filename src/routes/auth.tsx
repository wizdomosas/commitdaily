import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type Search = { next?: string };

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    next: typeof s.next === "string" ? s.next : undefined,
  }),
  component: AuthPage,
});

type Screen = "welcome" | "email" | "otp" | "name";

function AuthPage() {
  const navigate = useNavigate();
  const { next } = useSearch({ from: "/auth" });
  const [screen, setScreen] = useState<Screen>("welcome");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState<string[]>(["", "", "", "", "", ""]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  const target = (next as "/home") ?? "/home";

  // If already signed in, skip the flow.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: target, replace: true });
    });
  }, [navigate, target]);

  // Resend countdown
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  async function sendCode() {
    if (!email) return;
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
      toast.success("Code sent. Check your inbox.");
      setOtp(["", "", "", "", "", ""]);
      setResendIn(60);
      setScreen("otp");
      setTimeout(() => otpRefs.current[0]?.focus(), 50);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't send code");
    } finally {
      setLoading(false);
    }
  }

  async function verifyCode(code: string) {
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email, token: code, type: "email",
      });
      if (error) throw error;
      const userId = data.user?.id;
      if (!userId) throw new Error("No user returned");

      // Decide: name step or straight to home
      const { data: profile } = await supabase
        .from("profiles")
        .select("name")
        .eq("id", userId)
        .maybeSingle();

      const defaultName = email.split("@")[0];
      const needsName = !profile?.name || profile.name === defaultName;
      if (needsName) {
        setName("");
        setScreen("name");
      } else {
        navigate({ to: target, replace: true });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid code");
      setOtp(["", "", "", "", "", ""]);
      otpRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  }

  function handleOtpChange(i: number, value: string) {
    const v = value.replace(/\D/g, "").slice(-1);
    const nextOtp = [...otp];
    nextOtp[i] = v;
    setOtp(nextOtp);
    if (v && i < 5) otpRefs.current[i + 1]?.focus();
    if (nextOtp.every((c) => c) && nextOtp.join("").length === 6) {
      verifyCode(nextOtp.join(""));
    }
  }

  function handleOtpKey(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !otp[i] && i > 0) otpRefs.current[i - 1]?.focus();
  }

  function handleOtpPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!text) return;
    e.preventDefault();
    const next = text.split("").concat(Array(6).fill("")).slice(0, 6);
    setOtp(next);
    const last = Math.min(text.length, 6) - 1;
    otpRefs.current[last]?.focus();
    if (text.length === 6) verifyCode(text);
  }

  async function saveName() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setLoading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const userId = u.user?.id;
      if (!userId) throw new Error("Not signed in");
      const { error } = await supabase
        .from("profiles")
        .update({ name: trimmed })
        .eq("id", userId);
      if (error) throw error;
      navigate({ to: target, replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save name");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-dvh bg-background relative overflow-hidden">
      {/* Faint geometric backdrop on welcome */}
      {screen === "welcome" && <WelcomePattern />}

      <div className="relative min-h-dvh flex flex-col px-6 py-10 max-w-md w-full mx-auto">
        {screen === "welcome" && (
          <section className="flex-1 flex flex-col justify-between animate-in fade-in duration-500">
            <div />
            <div className="text-center">
              <h1 className="text-6xl font-extrabold tracking-tight text-primary" style={{ fontWeight: 800 }}>
                Commit
              </h1>
              <p className="mt-4 text-base text-muted-foreground">Follow through. Together.</p>
            </div>
            <div>
              <button
                onClick={() => setScreen("email")}
                className="w-full rounded-full bg-accent px-6 py-4 text-base font-semibold text-accent-foreground hover:opacity-95 active:scale-[0.99] transition"
              >
                Get Started
              </button>
              <button
                onClick={() => setScreen("email")}
                className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-foreground transition"
              >
                Already have an account? <span className="underline underline-offset-4">Sign in</span>
              </button>
            </div>
          </section>
        )}

        {screen === "email" && (
          <section className="flex-1 flex flex-col animate-in slide-in-from-right-4 fade-in duration-300">
            <BackButton onClick={() => setScreen("welcome")} />
            <div className="mt-10">
              <h2 className="text-3xl font-bold tracking-tight text-foreground">What's your email?</h2>
              <p className="mt-2 text-sm text-muted-foreground">We'll send you a one-time code.</p>
            </div>
            <form
              onSubmit={(e) => { e.preventDefault(); sendCode(); }}
              className="mt-8 space-y-4"
            >
              <input
                type="email" required autoFocus inputMode="email" autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value.trim())}
                className="w-full rounded-[12px] border border-input bg-card px-4 py-4 text-base focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                type="submit"
                disabled={loading || !email}
                className="w-full rounded-[12px] bg-primary px-6 py-4 text-base font-semibold text-primary-foreground hover:opacity-95 transition disabled:opacity-50"
              >
                {loading ? "Sending…" : "Send Code"}
              </button>
            </form>
          </section>
        )}

        {screen === "otp" && (
          <section className="flex-1 flex flex-col animate-in slide-in-from-right-4 fade-in duration-300">
            <BackButton onClick={() => setScreen("email")} />
            <div className="mt-10">
              <h2 className="text-3xl font-bold tracking-tight text-foreground">Enter your code</h2>
              <p className="mt-2 text-sm text-muted-foreground">Sent to {email}</p>
            </div>

            <div className="mt-8 flex gap-2 justify-between" onPaste={handleOtpPaste}>
              {otp.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => { otpRefs.current[i] = el; }}
                  type="text" inputMode="numeric" maxLength={1}
                  value={digit}
                  onChange={(e) => handleOtpChange(i, e.target.value)}
                  onKeyDown={(e) => handleOtpKey(i, e)}
                  disabled={loading}
                  className="w-12 h-14 text-center text-xl font-semibold rounded-[12px] border border-input bg-card focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
                />
              ))}
            </div>

            <div className="mt-6 text-center">
              {resendIn > 0 ? (
                <p className="text-sm text-muted-foreground">Resend code in {resendIn}s</p>
              ) : (
                <button
                  onClick={sendCode}
                  disabled={loading}
                  className="text-sm font-medium text-accent hover:opacity-80 transition"
                >
                  Resend code
                </button>
              )}
            </div>
          </section>
        )}

        {screen === "name" && (
          <section className="flex-1 flex flex-col animate-in slide-in-from-right-4 fade-in duration-300">
            <div className="mt-10">
              <h2 className="text-3xl font-bold tracking-tight text-foreground">What should we call you?</h2>
              <p className="mt-2 text-sm text-muted-foreground">Just your first name is fine.</p>
            </div>
            <form
              onSubmit={(e) => { e.preventDefault(); saveName(); }}
              className="mt-8 space-y-4"
            >
              <input
                type="text" required autoFocus
                placeholder="First name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
                className="w-full rounded-[12px] border border-input bg-card px-4 py-4 text-base focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                type="submit"
                disabled={loading || !name.trim()}
                className="w-full rounded-[12px] bg-primary px-6 py-4 text-base font-semibold text-primary-foreground hover:opacity-95 transition disabled:opacity-50"
              >
                {loading ? "…" : "Let's go"}
              </button>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="w-10 h-10 -ml-2 flex items-center justify-center rounded-full text-foreground hover:bg-secondary transition"
      aria-label="Back"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </button>
  );
}

function WelcomePattern() {
  // Faint geometric lines at 3% opacity
  return (
    <svg
      aria-hidden
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ opacity: 0.03 }}
    >
      <defs>
        <pattern id="commit-grid" width="48" height="48" patternUnits="userSpaceOnUse">
          <path d="M48 0H0V48" fill="none" stroke="#1A1A2E" strokeWidth="1" />
          <path d="M0 0L48 48" fill="none" stroke="#1A1A2E" strokeWidth="0.5" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#commit-grid)" />
    </svg>
  );
}
