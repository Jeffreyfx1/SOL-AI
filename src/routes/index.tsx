import { Link, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: Landing,
});

const AGENTS = [
  ["Scanner", "Finds new Solana mints and records which fields actually arrived."],
  ["Developer", "Reads deployer, migrations, and balance share. Missing history stays missing."],
  ["Liquidity", "Compares pool size, volume, and buy versus sell counts."],
  ["Scam", "Checks mint authority, freeze authority, and danger-level risk names."],
  ["Psychology", "Uses profile links and trade counts only. It does not invent sentiment."],
  ["History", "Compares stored snapshots. Similarity is not a forecast."],
  ["Risk", "Names the downside and can block an approval."],
  ["Portfolio", "Keeps your wallet view separate from everyone else's."],
  ["Decision", "Approves, watchlists, or rejects. One opposing critical agent blocks approval."],
];

function Landing() {
  return (
    <main className="min-h-screen bg-bg text-fg">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <div>
          <div className="text-sm font-semibold tracking-[0.18em] text-cyan">SOL-AI</div>
          <div className="font-mono text-[10px] text-muted">MEME-COIN INTELLIGENCE</div>
        </div>
        <nav className="flex gap-2 text-sm">
          <Link to="/login" className="min-h-11 rounded-full border border-line px-3 py-2">Log in</Link>
          <Link to="/register" className="min-h-11 rounded-full bg-cyan px-3 py-2 font-semibold text-bg">Register</Link>
        </nav>
      </header>
      <section className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-2">
        <div>
          <h1 className="text-4xl font-semibold leading-tight">Nine agents. One live Solana tape.</h1>
          <p className="mt-4 text-muted">
            SOL-AI discovers Solana meme coins, reads liquidity and security data, and keeps a separate dashboard for every account. Phantom shows your public address and SOL balance. The tentacles walk the agent queue on their own. They do not sign transactions.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to="/app" className="min-h-11 rounded-full bg-violet px-4 py-2 text-sm font-semibold text-bg">Open terminal</Link>
            <Link to="/support" className="min-h-11 rounded-full border border-line px-4 py-2 text-sm">Support</Link>
          </div>
        </div>
        <TentacleMark />
      </section>
      <section className="mx-auto max-w-6xl px-4 pb-12">
        <h2 className="text-lg font-semibold">The nine agents</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {AGENTS.map(([title, copy]) => (
            <article key={title} className="rounded-2xl border border-line bg-surface p-4">
              <h3 className="font-semibold text-cyan">{title}</h3>
              <p className="mt-2 text-sm text-muted">{copy}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-12 md:grid-cols-3">
        <article className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-semibold">How it works</h2>
          <p className="mt-2 text-sm text-muted">The scanner finds mints. Each agent reports findings, evidence, missing fields, and a stance. The final engine approves, watchlists, or rejects. The first approval opens the live chart.</p>
        </article>
        <article className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-semibold">Your Phantom</h2>
          <p className="mt-2 text-sm text-muted">Each account connects its own wallet. The site stores the public address only. Balances are read from the chain. A seed phrase is never requested.</p>
        </article>
        <article className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-semibold">Separate desks</h2>
          <p className="mt-2 text-sm text-muted">Watchlists, notifications, and wallet links belong to the signed-in user. Market discovery is shared. Administrators cannot see recovery phrases.</p>
        </article>
      </section>
      <footer className="mx-auto flex max-w-6xl flex-wrap gap-4 px-4 pb-10 text-sm text-muted">
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        <Link to="/support">support@sol-ai.local</Link>
      </footer>
    </main>
  );
}

function TentacleMark() {
  return (
    <svg viewBox="0 0 360 260" className="w-full" role="img" aria-label="Animated intelligence tentacles">
      <ellipse cx="180" cy="130" rx="26" ry="16" fill="#101826" stroke="#3ee0ff" />
      {[-80, -40, 0, 40, 80, 120, 160, 200].map((deg, i) => {
        const rad = (deg * Math.PI) / 180;
        const x = 180 + Math.cos(rad) * 110;
        const y = 130 + Math.sin(rad) * 80;
        return (
          <path
            key={deg}
            d={`M180 130 Q ${150 + i * 8} ${70 + (i % 3) * 20} ${x} ${y}`}
            fill="none"
            stroke={i % 2 ? "#9b6dff" : "#3ee0ff"}
            strokeWidth="2"
          >
            <animate attributeName="d" dur={`${3 + (i % 3)}s`} repeatCount="indefinite" values={`M180 130 Q ${150 + i * 8} ${70 + (i % 3) * 20} ${x} ${y};M180 130 Q ${190 - i * 6} ${150 - (i % 3) * 18} ${x} ${y};M180 130 Q ${150 + i * 8} ${70 + (i % 3) * 20} ${x} ${y}`} />
          </path>
        );
      })}
    </svg>
  );
}
