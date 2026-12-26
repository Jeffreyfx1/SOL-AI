import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { adminConfig, adminDeleteUser, adminDesk, adminRole, adminStatus } from "@/lib/solai/account-api";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/admin")({
  component: AdminPage,
});

type Desk = Awaited<ReturnType<typeof adminDesk>>;

function AdminPage() {
  const { user, isPending } = useCurrentUserState();
  const [desk, setDesk] = useState<Desk | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all");
  const [announcement, setAnnouncement] = useState("");
  const [interval, setIntervalSeconds] = useState("90");

  function reload() {
    return adminDesk().then((next) => {
      setDesk(next);
      if (next.ok) {
        setAnnouncement(next.announcement);
      }
    });
  }

  useEffect(() => {
    if (!user) return;
    void reload().catch((err: unknown) => setError(err instanceof Error ? err.message : "Admin request failed"));
  }, [user]);

  if (isPending) return <main className="p-6 text-sm text-muted">Checking session…</main>;
  if (!user) return <RedirectToSignIn />;
  const people = desk?.ok
    ? desk.people.filter((person) => {
        if (statusFilter !== "all" && person.status !== statusFilter) return false;
        const hay = `${person.email ?? ""} ${person.display_name ?? ""} ${person.user_id}`.toLowerCase();
        return hay.includes(query.trim().toLowerCase());
      })
    : [];

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Administrator</h1>
        <Link to="/app" className="text-sm text-cyan">User terminal</Link>
      </div>
      <p className="mt-2 text-sm text-muted">Roles are checked on the server. Wallet keys are not stored, so they cannot be shown here.</p>
      {error ? <p className="mt-4 text-sm text-bad">{error}</p> : null}
      {!desk ? <p className="mt-4 text-sm text-muted">Loading the operator desk…</p> : null}
      {desk && !desk.ok ? (
        <p className="mt-4 text-sm text-bad">
          Administrator only. <Link to="/admin/login" className="text-cyan">Use the administrator sign-in</Link>
        </p>
      ) : null}
      {desk?.ok ? (
        <div className="mt-4 space-y-4">
          <section className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Stat label="Accounts" value={String(desk.users)} />
            <Stat label="Active" value={String(desk.active)} />
            <Stat label="New, 7 days" value={String(desk.recent)} />
            <Stat label="Database" value={desk.database} />
          </section>
          <section className="rounded-2xl border border-line bg-surface p-3 text-sm">
            <h2 className="font-semibold">Services</h2>
            <p className="mt-2 text-muted">{desk.services.map((row) => `${row.label} ${row.status}`).join(" · ") || "No service report."}</p>
            <p className="mt-2 text-muted">Decisions {desk.tokens.map((row) => `${row.decision ?? "unscored"} ${row.n}`).join(" · ") || "none"}</p>
            <p className="mt-1 text-muted">Jobs {desk.jobs.map((row) => `${row.status} ${row.n}`).join(" · ") || "idle"}</p>
          </section>
          <section className="rounded-2xl border border-line bg-surface p-3 text-sm">
            <h2 className="font-semibold">Platform</h2>
            <textarea value={announcement} onChange={(event) => setAnnouncement(event.target.value)} className="mt-2 min-h-20 w-full rounded-xl border border-line bg-bg px-3 py-2" placeholder="Announcement" />
            <label className="mt-2 block text-xs text-muted">
              Scanner interval (seconds)
              <input value={interval} onChange={(event) => setIntervalSeconds(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm text-fg" />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="min-h-11 rounded-full bg-cyan px-3 text-xs font-semibold text-bg" onClick={() => void adminConfig({ data: { announcement, monitorSeconds: Number(interval) } }).then(reload)}>
                Save
              </button>
              <button type="button" className="min-h-11 rounded-full border border-line px-3 text-xs" onClick={() => void adminConfig({ data: { maintenance: !desk.maintenance } }).then(reload)}>
                {desk.maintenance ? "End maintenance" : "Maintenance mode"}
              </button>
            </div>
          </section>
          <section className="space-y-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search email or name" className="min-h-11 flex-1 rounded-xl border border-line bg-surface px-3 text-sm" />
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm">
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            {people.map((person) => (
              <article key={person.user_id} className="rounded-2xl border border-line bg-surface px-3 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{person.display_name || person.email || person.user_id}</div>
                    <div className="font-mono text-[11px] text-muted">{person.role} · {person.status} · {person.email} · {when(person.created_at)}</div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" className="min-h-11 rounded-full border border-line px-3 text-xs" onClick={() => void adminStatus({ data: { userId: person.user_id, status: person.status === "suspended" ? "active" : "suspended" } }).then((result) => { if (!result.ok) setError(result.error); return reload(); })}>
                      {person.status === "suspended" ? "Reactivate" : "Suspend"}
                    </button>
                    <button type="button" className="min-h-11 rounded-full border border-line px-3 text-xs" onClick={() => void adminRole({ data: { userId: person.user_id, role: person.role === "administrator" ? "user" : "administrator" } }).then((result) => { if (!result.ok) setError(result.error); return reload(); })}>
                      {person.role === "administrator" ? "Make user" : "Make admin"}
                    </button>
                    <button type="button" className="min-h-11 rounded-full border border-bad/40 px-3 text-xs text-bad" onClick={() => { if (!window.confirm("Delete this account? The wallet itself is not touched.")) void adminDeleteUser({ data: { userId: person.user_id } }).then((result) => { if (!result.ok) setError(result.error); return reload(); }); }}>
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </section>
          <section>
            <h2 className="text-sm font-semibold">Failed jobs</h2>
            <ul className="mt-2 space-y-1 text-xs text-muted">
              {desk.failedJobs.map((job) => (
                <li key={job.id}>{job.kind} · {job.status} · {job.last_error}</li>
              ))}
              {!desk.failedJobs.length ? <li>No failed jobs.</li> : null}
            </ul>
          </section>
          <section>
            <h2 className="text-sm font-semibold">Errors</h2>
            <ul className="mt-2 space-y-1 text-xs text-muted">
              {desk.errors.map((row) => (
                <li key={row.id}>{row.kind} · {row.message}</li>
              ))}
              {!desk.errors.length ? <li>No recent errors.</li> : null}
            </ul>
          </section>
          <section>
            <h2 className="text-sm font-semibold">Audit</h2>
            <ul className="mt-2 space-y-1 text-xs text-muted">
              {desk.logs.map((log) => (
                <li key={log.id}>{log.action} · {log.target} · {log.detail}</li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}
    </main>
  );
}

function when(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 16).replace("T", " ");
  if (typeof value === "string" || typeof value === "number") return String(value);
  return "";
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <div className="font-mono text-[10px] uppercase text-muted">{label}</div>
      <div className="text-xl font-semibold">{value}</div>
    </div>
  );
}
