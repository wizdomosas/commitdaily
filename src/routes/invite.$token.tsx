import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { categoryLabel } from "@/lib/commit-helpers";
import { toast } from "sonner";
import { Heart, Sparkles, User as UserIcon } from "lucide-react";

export const Route = createFileRoute("/invite/$token")({
  ssr: false,
  component: InvitePage,
});

const PENDING_KEY = "commit_pending_invite";

const categoryIcon: Record<string, typeof Heart> = {
  health: Heart,
  faith: Sparkles,
  personal_growth: Sparkles,
};

function formatDate(iso?: string | null) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function InvitePage() {
  const { token } = useParams({ from: "/invite/$token" });
  const navigate = useNavigate();
  const [commitment, setCommitment] = useState<any>(null);
  const [creator, setCreator] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      setUser(u.user);
      const { data: c } = await supabase
        .from("commitments")
        .select("*")
        .eq("invite_token", token)
        .maybeSingle();
      if (!c) {
        setExpired(true);
        setLoading(false);
        return;
      }
      // If already has a partner that isn't this user, treat as used
      if (c.partner_id && u.user && c.partner_id !== u.user.id) {
        setExpired(true);
        setLoading(false);
        return;
      }
      setCommitment(c);
      const { data: p } = await supabase
        .from("profiles")
        .select("name, avatar_url")
        .eq("id", c.created_by)
        .maybeSingle();
      setCreator(p);
      setLoading(false);
    })();
  }, [token]);

  async function doAccept(c: any, userId: string) {
    const { error } = await supabase
      .from("commitments")
      .update({
        partner_id: userId,
        status: "active",
        started_at: new Date().toISOString(),
      })
      .eq("id", c.id);
    if (error) throw error;
    await supabase.from("activity_feed").insert({
      commitment_id: c.id,
      event_type: "partner_joined",
      user_id: userId,
      message: "joined the commitment",
    });
  }

  async function accept() {
    if (!commitment) return;
    if (!user) {
      try {
        localStorage.setItem(PENDING_KEY, token);
      } catch {}
      navigate({ to: "/auth", search: { next: `/invite/${token}` } as never });
      return;
    }
    if (commitment.created_by === user.id) {
      toast.error("That's your own invite link.");
      return;
    }
    setAccepting(true);
    try {
      await doAccept(commitment, user.id);
      try {
        localStorage.removeItem(PENDING_KEY);
      } catch {}
      navigate({ to: "/home", replace: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not accept");
    } finally {
      setAccepting(false);
    }
  }

  // Auto-accept if returning from auth with pending invite
  useEffect(() => {
    if (loading || !user || !commitment || accepting) return;
    let pending: string | null = null;
    try {
      pending = localStorage.getItem(PENDING_KEY);
    } catch {}
    if (pending === token && commitment.created_by !== user.id) {
      (async () => {
        setAccepting(true);
        try {
          await doAccept(commitment, user.id);
          localStorage.removeItem(PENDING_KEY);
          navigate({ to: "/home", replace: true });
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Could not accept");
          setAccepting(false);
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, commitment]);

  if (loading) {
    return (
      <main className="min-h-dvh grid place-items-center text-muted-foreground bg-background">
        <div className="text-sm">Loading…</div>
      </main>
    );
  }

  if (expired) {
    return (
      <main
        className="min-h-dvh grid place-items-center px-6"
        style={{
          background:
            "linear-gradient(180deg, #1A1A2E 0%, #1A1A2E 20%, #FAFAF8 90%)",
        }}
      >
        <div className="max-w-sm text-center">
          <h1 className="text-3xl font-semibold text-background">
            This invitation has expired
          </h1>
          <p className="mt-3 text-sm text-background/70">
            Invites are one-time. But you can start your own commitment today.
          </p>
          <button
            onClick={() => navigate({ to: "/auth", search: {} as never })}
            className="mt-10 inline-flex items-center justify-center rounded-[12px] bg-accent px-6 py-4 text-base font-semibold text-accent-foreground"
          >
            Start your own commitment
          </button>
        </div>
      </main>
    );
  }

  const Icon = categoryIcon[commitment.category] ?? Sparkles;
  const inviterName = creator?.name?.trim() || "Someone";

  return (
    <main
      className="min-h-dvh px-6 py-12 flex flex-col"
      style={{
        background:
          "linear-gradient(180deg, #1A1A2E 0%, #1A1A2E 25%, #2a2a44 45%, #FAFAF8 100%)",
      }}
    >
      <div className="flex-1 flex flex-col justify-center max-w-md w-full mx-auto">
        {/* Section 1 — Invitation Header */}
        <section className="text-center animate-in fade-in duration-700">
          <div className="flex justify-center">
            {creator?.avatar_url ? (
              <img
                src={creator.avatar_url}
                alt={inviterName}
                className="size-20 rounded-full object-cover ring-2 ring-background/20"
              />
            ) : (
              <div className="size-20 rounded-full bg-background/10 ring-2 ring-background/20 grid place-items-center text-background/70">
                <UserIcon size={32} />
              </div>
            )}
          </div>
          <h1 className="mt-6 text-3xl sm:text-4xl font-semibold tracking-tight text-background leading-tight">
            <span className="block text-background">{inviterName}</span>
            <span className="block text-background/80 font-normal mt-1">
              has made a commitment.
            </span>
          </h1>

          {/* Commitment card */}
          <div className="mt-10 rounded-[16px] bg-background/95 backdrop-blur p-6 text-left shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-full bg-accent/15 text-accent grid place-items-center">
                <Icon size={20} />
              </div>
              <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
                {categoryLabel[commitment.category] ?? commitment.category}
              </p>
            </div>
            <p className="mt-5 text-2xl font-semibold text-foreground tracking-tight">
              {commitment.target_label}
            </p>
            {commitment.commitment_type &&
              commitment.commitment_type !== commitment.target_label && (
                <p className="mt-1 text-sm text-muted-foreground">
                  {commitment.commitment_type}
                </p>
              )}
            <p className="mt-5 text-xs text-muted-foreground">
              {inviterName} started this commitment on{" "}
              {formatDate(commitment.started_at ?? commitment.created_at)}
            </p>
          </div>
        </section>

        {/* Section 2 — The Ask */}
        <section className="mt-12 text-center animate-in fade-in duration-700">
          <p className="text-lg font-medium text-foreground">
            They want you to do this with them.
          </p>
          <p className="mt-3 text-sm text-muted-foreground leading-relaxed max-w-sm mx-auto">
            When both of you check in daily, your streak grows. When one of you
            misses, it breaks. You're in this together.
          </p>
        </section>

        {/* Section 3 — Action */}
        <section className="mt-10">
          <button
            onClick={accept}
            disabled={accepting}
            className="w-full rounded-[12px] bg-accent px-6 py-4 text-base font-semibold text-accent-foreground hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60"
          >
            {accepting ? "…" : `Accept and Join ${inviterName}`}
          </button>
        </section>

        {/* Section 4 — Footer */}
        <p className="mt-10 text-center text-xs text-muted-foreground">
          Not ready to commit? That's okay.
        </p>
      </div>
    </main>
  );
}
