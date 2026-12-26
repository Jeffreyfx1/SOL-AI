import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { AuthCard, SecretField } from "@/components/solai/auth-fields";
import { postAuth } from "@/lib/solai/auth-flow";
import { explainAuthError } from "@/lib/solai/auth-message";

export const Route = createFileRoute("/reset")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === "string" ? search.token : "",
  }),
  component: Reset,
});

function Reset() {
  const { token } = Route.useSearch();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!token) {
      setError("This page needs the token from a reset email.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const result = await postAuth("/api/auth/reset-password", { newPassword: password, token });
      if (!result.ok) {
        setError(explainAuthError(result.message, "The reset link is not valid."));
        return;
      }
      await navigate({ to: "/login" });
    } catch (err) {
      setError(explainAuthError(err instanceof Error ? err.message : null, "The reset link is not valid."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Choose a new password"
      lede={token ? "This replaces the password for the account in the reset link." : "Open the link from the reset email. There is no token in this address."}
    >
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-3">
        <SecretField value={password} onChange={setPassword} autoComplete="new-password" placeholder="New password" />
        <SecretField value={confirm} onChange={setConfirm} autoComplete="new-password" placeholder="Confirm new password" />
        {error ? <p className="text-sm text-bad">{error}</p> : null}
        <button type="submit" disabled={busy || !token} className="min-h-11 w-full rounded-xl bg-cyan font-semibold text-bg disabled:opacity-50">
          {busy ? "Saving…" : "Update password"}
        </button>
      </form>
      <p className="mt-4 text-sm text-muted">
        <Link to="/login" className="text-cyan">
          Back to sign-in
        </Link>
      </p>
    </AuthCard>
  );
}
