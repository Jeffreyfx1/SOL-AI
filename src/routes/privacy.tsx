import { Link, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/privacy")({
  component: Privacy,
});

function Privacy() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-sm leading-6">
      <h1 className="text-2xl font-semibold">Privacy</h1>
      <p className="mt-4 text-muted">SOL-AI stores your account email, a hashed password, the public wallet address you choose to link, your watchlist, and your notifications. It does not store a seed phrase or a private key. Market data is shared across accounts. Another user cannot read your wallet row by changing an id.</p>
      <p className="mt-3 text-muted">Chain balances are read from public Solana data when you connect. Disconnecting removes the stored public address from your account.</p>
      <Link to="/" className="mt-6 inline-block text-cyan">Back</Link>
    </main>
  );
}
