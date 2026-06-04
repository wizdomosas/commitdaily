import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) throw redirect({ to: "/home" });
    throw redirect({ to: "/auth" });
  },
  component: () => (
    <div className="min-h-dvh bg-background flex items-center justify-center">
      <div className="text-sm text-muted-foreground">Loading…</div>
    </div>
  ),
});
