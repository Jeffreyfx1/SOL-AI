import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AuthCard } from "@/components/solai/auth-fields";
import { postAuth } from "@/lib/solai/auth-flow";
import { explainAuthError } from "@/lib/solai/auth-message";

export const Route = createFileRoute("/forgot")({
  component: Forgot,
});

function Forgot() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await postAuth("/api/auth/request-password-reset", {
        email: email.trim(),
        redirectTo: "/reset",
      });
      if (!result.ok) {
        setError(explainAuthError(result.message, "Password reset is unavailable."));
        return;
      }
      setNotice("If that email is registered, a reset link is on its way.");
    } catch (err) {
      setError(explainAuthError(err instanceof Error ? err.message : null, "Password reset is unavailable."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Reset password"
      lede="This sends a reset link only when the server has an email service. No mail server is connected yet, so the form will say so instead of pretending a message was sent."
    >
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-3">
        <input
          className="min-h-11 w-full rounded-xl border border-line bg-surface px-3"
          type="email"
          required
          autoComplete="email"
          placeholder="Email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        {error ? <p className="text-sm text-bad">{error}</p> : null}
        {notice ? <p className="text-sm text-cyan">{notice}</p> : null}
        <button type="submit" disabled={busy} className="min-h-11 w-full rounded-xl bg-cyan font-semibold text-bg">
          {busy ? "Sending…" : "Send reset link"}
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
