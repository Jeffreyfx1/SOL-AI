import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { rememberSession } from "@/lib/auth/session-token";
import { explainAuthError } from "@/lib/solai/auth-message";

export const Route = createFileRoute("/register")({
  component: Register,
});

function Register() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await authClient.signUp.email({
        email: email.trim(),
        password,
        name: name.trim() || email.trim(),
      });
      if (result.error) {
        setError(explainAuthError(result.error.message, "Registration failed"));
        return;
      }
      if (!result.data?.token) {
        setError("Account created, but this browser did not keep the session. Log in.");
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
      setError(explainAuthError(err instanceof Error ? err.message : null, "Registration failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <h1 className="text-2xl font-semibold">Create an account</h1>
      <p className="mt-2 text-sm text-muted">Passwords are hashed by the auth server. This form never stores a wallet key.</p>
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-3">
        <input className="min-h-11 w-full rounded-xl border border-line bg-surface px-3" placeholder="Name" value={name} onChange={(event) => setName(event.target.value)} />
        <input className="min-h-11 w-full rounded-xl border border-line bg-surface px-3" type="email" required autoComplete="email" placeholder="Email" value={email} onChange={(event) => setEmail(event.target.value)} />
        <input className="min-h-11 w-full rounded-xl border border-line bg-surface px-3" type="password" required minLength={8} autoComplete="new-password" placeholder="Password, 8 or more characters" value={password} onChange={(event) => setPassword(event.target.value)} />
        {error ? <p className="text-sm text-bad">{error}</p> : null}
        <button type="submit" disabled={busy} className="min-h-11 w-full rounded-xl bg-cyan font-semibold text-bg">{busy ? "Creating…" : "Register"}</button>
      </form>
      <p className="mt-4 text-sm text-muted">Already registered? <Link to="/login" className="text-cyan">Log in</Link></p>
    </main>
  );
}
