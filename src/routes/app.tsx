import { createFileRoute } from "@tanstack/react-router";
import { Terminal } from "@/components/solai/terminal";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/app")({
  component: Desk,
});

function Desk() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) return <main className="p-6 text-sm text-muted">Checking session…</main>;
  if (!user) return <RedirectToSignIn />;
  return <Terminal />;
}
