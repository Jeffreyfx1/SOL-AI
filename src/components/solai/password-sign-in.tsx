import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient, signIn } from "@/lib/auth/client";
import { GROK_PROVIDERS } from "@/lib/auth/providers";
import { establishSession } from "@/lib/solai/auth-flow";
import { explainAuthError } from "@/lib/solai/auth-message";
import { AuthCard, SecretField } from "./auth-fields";

export function PasswordSignIn({ adminOnly = false }: { adminOnly?: boolean }) {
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
      const role = await establishSession(result.data?.token);
      if (!role) {
        setError("Signed in, but this browser did not keep the session. Try again.");
        return;
      }
      if (adminOnly && role !== "administrator") {
        setError("This account is not an administrator. Use the trading-desk sign-in.");
        return;
      }
      await navigate({ to: role === "administrator" ? "/admin" : "/app" });
    } catch (err) {
      setError(explainAuthError(err instanceof Error ? err.message : null, "Sign-in failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={adminOnly ? "Administrator sign-in" : "Log in"}
      lede={
        adminOnly
          ? "The administrator account is created on the server. This page does not accept a new password."
          : "Email and password stay on this app. Google uses the connected broker when it is configured."
      }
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
        <SecretField value={password} onChange={setPassword} autoComplete="current-password" placeholder="Password" />
        {error ? <p className="text-sm text-bad">{error}</p> : null}
        <button type="submit" disabled={busy} className="min-h-11 w-full rounded-xl bg-cyan font-semibold text-bg">
          {busy ? "Checking…" : adminOnly ? "Enter admin desk" : "Log in"}
        </button>
      </form>
      {adminOnly ? null : (
        <div className="mt-4 space-y-2">
          {GROK_PROVIDERS.map((provider) => (
            <button
              key={provider.providerId}
              type="button"
              className="min-h-11 w-full rounded-xl border border-line text-sm"
              onClick={() => void signIn(provider.providerId, { callbackURL: "/app" })}
            >
              Continue with {provider.label}
            </button>
          ))}
        </div>
      )}
      <p className="mt-4 text-sm text-muted">
        {adminOnly ? (
          <Link to="/login" className="text-cyan">
            User sign-in
          </Link>
        ) : (
          <>
            No account?{" "}
            <Link to="/register" className="text-cyan">
              Register
            </Link>
          </>
        )}
      </p>
      <p className="mt-2 text-sm text-muted">
        <Link to="/forgot" className="text-cyan">
          Forgot password
        </Link>
        {adminOnly ? null : (
          <>
            {" · "}
            <Link to="/admin/login" className="text-cyan">
              Administrator
            </Link>
          </>
        )}
      </p>
    </AuthCard>
  );
}
