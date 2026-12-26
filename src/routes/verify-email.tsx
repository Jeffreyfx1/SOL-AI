import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthCard } from "@/components/solai/auth-fields";
import { explainAuthError } from "@/lib/solai/auth-message";

export const Route = createFileRoute("/verify-email")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === "string" ? search.token : "",
  }),
  component: VerifyEmail,
});

function VerifyEmail() {
  const { token } = Route.useSearch();
  const [message, setMessage] = useState(token ? "Checking the verification link…" : "");
  const [bad, setBad] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`, {
          credentials: "include",
        });
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        if (cancelled) return;
        if (!response.ok) {
          setBad(true);
          setMessage(explainAuthError(payload?.message, "This verification link is not valid."));
          return;
        }
        setBad(false);
        setMessage("Email verified. You can sign in.");
      } catch (err) {
        if (cancelled) return;
        setBad(true);
        setMessage(explainAuthError(err instanceof Error ? err.message : null, "This verification link is not valid."));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <AuthCard
      title="Email verification"
      lede="A new account can sign in before the email is verified. Verification mail is not sent until a mail server is connected."
    >
      {token ? <p className={`mt-6 text-sm ${bad ? "text-bad" : "text-muted"}`}>{message}</p> : null}
      {!token ? <p className="mt-6 text-sm text-muted">There is no verification token in this address.</p> : null}
      <p className="mt-4 text-sm text-muted">
        <Link to="/login" className="text-cyan">
          Back to sign-in
        </Link>
      </p>
    </AuthCard>
  );
}
