import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient, signIn } from "@/lib/auth/client";
import { GROK_PROVIDERS } from "@/lib/auth/providers";
import { rememberSession } from "@/lib/auth/session-token";
import { explainAuthError } from "@/lib/solai/auth-message";

export const Route = createFileRoute("/login")({
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) {
        setError(explainAuthError(result.error.message, "Sign-in failed"));
        return;
      }
      if (!result.data?.token) {
        setError("Signed in, but this browser did not keep the session. Try again.");
        return;
      }
      rememberSession(result.data.token);
      try {
        await authClient.getSession();
      } catch {
        // The token is stored. The desk will read it.
      }
      await navigate({ to: "/app" });
    } catch (err) {
      setError(explainAuthError(err instanceof Error ? err.message : null, "Sign-in failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <h1 className="text-2xl font-semibold">Log in</h1>
      <p className="mt-2 text-sm text-muted">Email and password stay on this app. Google uses the connected broker when it is configured.</p>
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-3">
        <input className="min-h-11 w-full rounded-xl border border-line bg-surface px-3" type="email" required autoComplete="email" placeholder="Email" value={email} onChange={(event) => setEmail(event.target.value)} />
        <input className="min-h-11 w-full rounded-xl border border-line bg-surface px-3" type="password" required minLength={8} autoComplete="current-password" placeholder="Password" value={password} onChange={(event) => setPassword(event.target.value)} />
        {error ? <p className="text-sm text-bad">{error}</p> : null}
        <button type="submit" disabled={busy} className="min-h-11 w-full rounded-xl bg-cyan font-semibold text-bg">{busy ? "Checking…" : "Log in"}</button>
      </form>
      <div className="mt-4 space-y-2">
        {GROK_PROVIDERS.map((provider) => (
          <button key={provider.providerId} type="button" className="min-h-11 w-full rounded-xl border border-line text-sm" onClick={() => void signIn(provider.providerId, { callbackURL: "/app" })}>
            Continue with {provider.label}
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted">No account? <Link to="/register" className="text-cyan">Register</Link></p>
      <p className="mt-2 text-xs text-muted">Password-reset email is not sent until a mail server is configured. Verification mail is the same.</p>
    </main>
  );
}
