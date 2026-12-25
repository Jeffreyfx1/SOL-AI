import { Link, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/support")({
  component: Support,
});

function Support() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-sm leading-6">
      <h1 className="text-2xl font-semibold">Support</h1>
      <p className="mt-4 text-muted">Write to support@sol-ai.local. Include your account email and, if a wallet is involved, the public address only. Never send a seed phrase, a private key, or a screenshot of a recovery phrase.</p>
      <p className="mt-3 text-muted">Password reset mail is not delivered until an SMTP server is configured on the backend. An administrator listed in SOLAI_ADMIN_EMAILS can suspend an account.</p>
      <Link to="/" className="mt-6 inline-block text-cyan">Back</Link>
    </main>
  );
}
