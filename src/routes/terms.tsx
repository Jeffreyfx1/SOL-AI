import { Link, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/terms")({
  component: Terms,
});

function Terms() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-sm leading-6">
      <h1 className="text-2xl font-semibold">Terms</h1>
      <p className="mt-4 text-muted">SOL-AI is an intelligence terminal. Agent labels are not a promise of profit and not an instruction to trade. A Buy or Sell button builds a swap only after you press it, and Phantom must approve the signature. You can lose the SOL you choose to spend. Do not share a recovery phrase with this site or with support.</p>
      <Link to="/" className="mt-6 inline-block text-cyan">Back</Link>
    </main>
  );
}
