import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { AuthCard, SecretField } from "@/components/solai/auth-fields";
import { establishSession } from "@/lib/solai/auth-flow";
import { explainAuthError } from "@/lib/solai/auth-message";

export const Route = createFileRoute("/register")({
  component: Register,
});

function Register() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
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
      const role = await establishSession(result.data?.token);
      if (!role) {
        setError("Account created, but this browser did not keep the session. Log in.");
        return;
      }
      await navigate({ to: role === "administrator" ? "/admin" : "/app" });
    } catch (err) {
      setError(explainAuthError(err instanceof Error ? err.message : null, "Registration failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Create an account"
      lede="Passwords are hashed by the auth server. This form never stores a wallet key."
    >
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-3">
        <input
          className="min-h-11 w-full rounded-xl border border-line bg-surface px-3"
          placeholder="Name"
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <input
          className="min-h-11 w-full rounded-xl border border-line bg-surface px-3"
          type="email"
          required
          autoComplete="email"
          placeholder="Email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <SecretField value={password} onChange={setPassword} autoComplete="new-password" placeholder="Password, 8 or more characters" />
        <SecretField value={confirm} onChange={setConfirm} autoComplete="new-password" placeholder="Confirm password" />
        {error ? <p className="text-sm text-bad">{error}</p> : null}
        <button type="submit" disabled={busy} className="min-h-11 w-full rounded-xl bg-cyan font-semibold text-bg">
          {busy ? "Creating…" : "Register"}
        </button>
      </form>
      <p className="mt-4 text-sm text-muted">
        Already registered?{" "}
        <Link to="/login" className="text-cyan">
          Log in
        </Link>
      </p>
    </AuthCard>
  );
}
