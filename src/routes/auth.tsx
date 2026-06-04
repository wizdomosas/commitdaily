import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { toast } from "sonner";

type Search = { next?: string };

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): Search => ({
    next: typeof s.next === "string" ? s.next : undefined,
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { next } = useSearch({ from: "/auth" });
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: (next as "/home") ?? "/home", replace: true });
    });
  }, [navigate, next]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email, password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { name },
          },
        });
        if (error) throw error;
        toast.success("Check your email to confirm your account.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: (next as "/home") ?? "/home", replace: true });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    setLoading(true);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin + (next ?? "/home"),
    });
    if (result.error) {
      toast.error("Could not sign in with Google");
      setLoading(false);
      return;
    }
    if (result.redirected) return;
    navigate({ to: (next as "/home") ?? "/home", replace: true });
  }

  return (
    <main className="min-h-dvh bg-background flex flex-col px-6 py-10">
      <div className="flex-1 flex flex-col justify-center max-w-md w-full mx-auto">
        <div className="mb-10">
          <h1 className="text-4xl font-medium tracking-tight text-foreground">Commit.</h1>
          <p className="mt-3 text-base text-muted-foreground leading-relaxed">
            A daily habit, kept together. One partner. One shared streak.
          </p>
        </div>

        <button
          onClick={handleGoogle}
          disabled={loading}
          className="w-full rounded-[12px] border border-border bg-card px-5 py-3.5 text-sm font-medium text-foreground hover:bg-secondary transition disabled:opacity-50"
        >
          Continue with Google
        </button>

        <div className="flex items-center gap-3 my-6">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">or</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "signup" && (
            <input
              type="text" required placeholder="Your name"
              value={name} onChange={(e) => setName(e.target.value)}
              className="w-full rounded-[12px] border border-input bg-card px-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          )}
          <input
            type="email" required placeholder="Email"
            value={email} onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-[12px] border border-input bg-card px-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <input
            type="password" required minLength={6} placeholder="Password"
            value={password} onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-[12px] border border-input bg-card px-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <button
            type="submit" disabled={loading}
            className="w-full rounded-[12px] bg-primary px-5 py-3.5 text-sm font-medium text-primary-foreground hover:opacity-95 transition disabled:opacity-50"
          >
            {loading ? "…" : mode === "signin" ? "Sign in" : "Create account"}
          </button>
        </form>

        <button
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
          className="mt-6 text-sm text-muted-foreground hover:text-foreground transition self-center"
        >
          {mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}
        </button>
      </div>
    </main>
  );
}
