import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { categoryLabel } from "@/lib/commit-helpers";
import { toast } from "sonner";

export const Route = createFileRoute("/invite/$token")({
  ssr: false,
  component: InvitePage,
});

function InvitePage() {
  const { token } = useParams({ from: "/invite/$token" });
  const navigate = useNavigate();
  const [commitment, setCommitment] = useState<any>(null);
  const [creator, setCreator] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      setUser(u.user);
      const { data: c } = await supabase.from("commitments").select("*").eq("invite_token", token).maybeSingle();
      if (!c) { setLoading(false); return; }
      setCommitment(c);
      const { data: p } = await supabase.from("profiles").select("name").eq("id", c.created_by).maybeSingle();
      setCreator(p);
      setLoading(false);
    })();
  }, [token]);

  async function accept() {
    if (!user) {
      navigate({ to: "/auth", search: { next: `/invite/${token}` } as never });
      return;
    }
    if (!commitment) return;
    if (commitment.created_by === user.id) { toast.error("That's your own invite link."); return; }
    if (commitment.partner_id && commitment.partner_id !== user.id) {
      toast.error("This commitment already has a partner.");
      return;
    }
    setAccepting(true);
    try {
      const { error } = await supabase
        .from("commitments")
        .update({ partner_id: user.id, status: "active", started_at: new Date().toISOString() })
        .eq("id", commitment.id);
      if (error) throw error;
      await supabase.from("activity_feed").insert({
        commitment_id: commitment.id,
        event_type: "partner_joined",
        user_id: user.id,
        message: "joined the commitment",
      });
      navigate({ to: "/home", replace: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not accept");
    } finally { setAccepting(false); }
  }

  if (loading) return <main className="min-h-dvh grid place-items-center text-muted-foreground">Loading…</main>;

  if (!commitment) {
    return (
      <main className="min-h-dvh bg-background grid place-items-center px-6">
        <div className="max-w-sm text-center">
          <h1 className="text-2xl font-medium">Invite not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">This link may have expired or been mistyped.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-background px-6 py-10 flex flex-col">
      <div className="flex-1 flex flex-col justify-center max-w-md w-full mx-auto">
        <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">You've been invited</p>
        <h1 className="mt-3 text-3xl font-medium tracking-tight">
          {creator?.name ?? "Someone"} wants to commit with you.
        </h1>

        <div className="mt-10 rounded-[16px] border border-border bg-card p-6">
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
            {categoryLabel[commitment.category] ?? commitment.category}
          </p>
          <p className="mt-2 text-xl font-medium">{commitment.target_label}</p>
          <p className="mt-3 text-sm text-muted-foreground">
            Both of you check in every day. Your shared streak grows together — or pauses together.
          </p>
        </div>

        <button
          onClick={accept} disabled={accepting}
          className="mt-8 w-full rounded-[12px] bg-accent text-accent-foreground px-5 py-4 text-sm font-medium disabled:opacity-50"
        >
          {accepting ? "…" : user ? "Accept & start" : "Sign in to accept"}
        </button>
      </div>
    </main>
  );
}
