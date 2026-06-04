import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BottomNav } from "@/components/BottomNav";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/profile")({
  component: ProfilePage,
});

function ProfilePage() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<any>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      setEmail(u.user.email ?? "");
      const { data } = await supabase.from("profiles").select("*").eq("id", u.user.id).maybeSingle();
      setProfile(data);
      setName(data?.name ?? "");
      setPhone(data?.phone ?? "");
    })();
  }, []);

  async function save() {
    setSaving(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const { error } = await supabase.from("profiles").upsert({
        id: u.user.id, name, phone,
      });
      if (error) throw error;
      toast.success("Saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally { setSaving(false); }
  }

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <main className="min-h-dvh bg-background pb-28">
      <div className="max-w-md mx-auto px-6 pt-12">
        <h1 className="text-3xl font-medium tracking-tight">You</h1>
        <p className="mt-2 text-sm text-muted-foreground">{email}</p>

        <div className="mt-10 space-y-4">
          <Field label="Name" value={name} onChange={setName} placeholder="Your name" />
          <Field label="Phone" value={phone} onChange={setPhone} placeholder="(optional)" type="tel" />
        </div>

        <button
          onClick={save} disabled={saving}
          className="mt-8 w-full rounded-[12px] bg-primary px-5 py-3.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {saving ? "…" : "Save"}
        </button>

        <button
          onClick={signOut}
          className="mt-3 w-full rounded-[12px] border border-border bg-card px-5 py-3.5 text-sm font-medium text-foreground"
        >
          Sign out
        </button>
      </div>
      <BottomNav />
    </main>
  );
}

function Field({ label, value, onChange, placeholder, type = "text" }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string;
}) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{label}</span>
      <input
        type={type} value={value} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2 w-full rounded-[12px] border border-input bg-card px-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
      />
    </label>
  );
}
