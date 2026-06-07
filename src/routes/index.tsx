import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Commit — daily habits, kept together" },
      {
        name: "description",
        content:
          "Commit pairs you with one accountability partner around a single daily habit. Both check in, your streak grows. One misses, it breaks.",
      },
      { property: "og:title", content: "Commit — daily habits, kept together" },
      {
        property: "og:description",
        content:
          "Pair up with one person and keep one shared streak alive. A premium accountability app for daily habits.",
      },
      { property: "og:url", content: "https://commitdaily.lovable.app/" },
    ],
    links: [{ rel: "canonical", href: "https://commitdaily.lovable.app/" }],
  }),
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
