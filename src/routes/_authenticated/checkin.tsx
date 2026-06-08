import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CheckinFlow } from "@/components/CheckinFlow";
import { BottomNav } from "@/components/BottomNav";

export const Route = createFileRoute("/_authenticated/checkin")({
  component: CheckinPage,
});

function CheckinPage() {
  const navigate = useNavigate();
  return (
    <main className="min-h-dvh bg-background pb-28 flex flex-col">
      <div className="flex-1 flex items-center justify-center">
        <CheckinFlow onClose={() => navigate({ to: "/home" })} />
      </div>
      <BottomNav />
    </main>
  );
}
