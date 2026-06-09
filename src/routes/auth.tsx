import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { toast } from "sonner";

type Search = { next?: string };

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    next: typeof s.next === "string" ? s.next : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Sign in — Commit" },
      {
        name: "description",
        content:
          "Sign in or create your Commit account to start a daily habit with one accountability partner.",
      },
      { property: "og:title", content: "Sign in — Commit" },
      {
        property: "og:description",
        content: "Start a daily habit with one accountability partner.",
      },
      { property: "og:url", content: "https://commitdaily.lovable.app/auth" },
    ],
    links: [{ rel: "canonical", href: "https://commitdaily.lovable.app/auth" }],
  }),
  component: AuthPage,
});

type Screen = "welcome" | "auth" | "name";
type Mode = "signup" | "signin";

function AuthPage() {
  const navigate = useNavigate();
  const { next } = useSearch({ from: "/auth" });
  const [screen, setScreen] = useState<Screen>("welcome");
  const [mode, setMode] = useState<Mode>("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  const target = (next as "/home") ?? "/home";

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: target, replace: true });
    });
  }, [navigate, target]);

  async function submitAuth() {
    if (!email || !password) return;
    setLoading(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) {
          // If email confirmation is on, sign them in immediately
          const { error: e2 } = await supabase.auth.signInWithPassword({ email, password });
          if (e2) throw e2;
        }
        setScreen("name");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: target, replace: true });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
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



  async function signInWithGoogle() {
    setLoading(true);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin,
      });
      if (result.error) {
        toast.error(result.error instanceof Error ? result.error.message : "Couldn't sign in with Google");
        setLoading(false);
        return;
      }
      if (result.redirected) return;
      navigate({ to: target, replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't sign in with Google");
      setLoading(false);
    }
  }

  return (
    <main className="min-h-dvh bg-background relative overflow-hidden">
      {screen === "welcome" && <WelcomePattern />}

      <div className="relative min-h-dvh flex flex-col px-6 py-10 max-w-md w-full mx-auto">
        {screen === "welcome" && (
          <section className="flex-1 flex flex-col justify-between animate-in fade-in duration-500">
            <div />
            <div className="text-center">
              <h1 className="text-6xl tracking-tight text-primary" style={{ fontWeight: 800 }}>
                Commit
                <span className="sr-only"> — shared accountability for daily habits</span>
              </h1>
              <p className="mt-4 text-base text-muted-foreground">Follow through. Together.</p>
            </div>
            <div>
              <button
                onClick={() => { setMode("signup"); setScreen("auth"); }}
                className="w-full rounded-full bg-accent px-6 py-4 text-base font-semibold text-accent-foreground hover:opacity-95 active:scale-[0.99] transition"
              >
                Get Started
              </button>
              <button
                onClick={() => { setMode("signin"); setScreen("auth"); }}
                className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-foreground transition"
              >
                Already have an account? <span className="underline underline-offset-4">Sign in</span>
              </button>
            </div>
          </section>
        )}

        {screen === "auth" && (
          <section className="flex-1 flex flex-col animate-in slide-in-from-right-4 fade-in duration-300">
            <BackButton onClick={() => setScreen("welcome")} />
            <div className="mt-10">
              <h2 className="text-3xl font-bold tracking-tight text-foreground">
                {mode === "signup" ? "Create your account" : "Welcome back"}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {mode === "signup" ? "Email and a password. That's it." : "Sign in to continue."}
              </p>
            </div>
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={loading}
              className="mt-8 w-full rounded-[12px] border border-input bg-card px-6 py-4 text-base font-semibold text-foreground hover:bg-secondary transition disabled:opacity-50 inline-flex items-center justify-center gap-3"
            >
              <GoogleIcon />
              {mode === "signup" ? "Sign up with Google" : "Sign in with Google"}
            </button>

            <div className="mt-6 flex items-center gap-3" aria-hidden>
              <div className="h-px flex-1 bg-border" />
              <span className="text-xs uppercase tracking-[0.16em] text-muted-foreground">or</span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <form
              onSubmit={(e) => { e.preventDefault(); submitAuth(); }}
              className="mt-6 space-y-3"
            >
              <label htmlFor="auth-email" className="sr-only">Email address</label>
              <input
                id="auth-email"
                type="email" required inputMode="email" autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value.trim())}
                className="w-full rounded-[12px] border border-input bg-card px-4 py-4 text-base focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <label htmlFor="auth-password" className="sr-only">Password</label>
              <input
                id="auth-password"
                type="password" required minLength={8}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                placeholder={mode === "signup" ? "Create a password (8+ chars)" : "Password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-[12px] border border-input bg-card px-4 py-4 text-base focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                type="submit"
                disabled={loading || !email || !password}
                className="w-full rounded-[12px] bg-primary px-6 py-4 text-base font-semibold text-primary-foreground hover:opacity-95 transition disabled:opacity-50"
              >
                {loading ? "…" : mode === "signup" ? "Create account" : "Sign in"}
              </button>
              <button
                type="button"
                onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
                className="w-full text-center text-sm text-muted-foreground hover:text-foreground transition pt-2"
              >
                {mode === "signup"
                  ? "Already have an account? Sign in"
                  : "New here? Create an account"}
              </button>
            </form>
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
              <label htmlFor="auth-name" className="sr-only">First name</label>
              <input
                id="auth-name"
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
      aria-label="Go back"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </button>
  );
}

function WelcomePattern() {
  return (
    <svg aria-hidden className="absolute inset-0 w-full h-full pointer-events-none" style={{ opacity: 0.03 }}>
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

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.17-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/>
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.32A9 9 0 0 0 9 18z"/>
      <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.28-1.72V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.04l3.01-2.32z"/>
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 9 0 9 9 0 0 0 .96 4.96l3.01 2.32C4.68 5.16 6.66 3.58 9 3.58z"/>
    </svg>
  );
}

