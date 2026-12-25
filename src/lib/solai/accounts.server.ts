import { getSql } from "@/lib/db";
import {
  canChangeRole,
  canSuspend,
  isAdministrator,
  isPublicKey,
  parseRole,
  parseStatus,
  roleForNewProfile,
  type AccountStatus,
  type Role,
} from "./access.ts";

type Sql = Awaited<ReturnType<typeof getSql>>;

export type Profile = {
  userId: string;
  email: string | null;
  displayName: string | null;
  role: Role;
  status: AccountStatus;
  notifyApprovals: boolean;
  notifyRejections: boolean;
  notifyRisk: boolean;
  notifyMarket: boolean;
};

const hits = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

async function audit(db: Sql, actorId: string, action: string, target: string | null, detail: string) {
  await db.query(
    `insert into admin_audit_logs (actor_id, action, target, detail) values ($1,$2,$3,$4)`,
    [actorId, action, target, detail.slice(0, 400)],
  );
}

export async function ensureProfile(userId: string, email: string | null, name: string | null): Promise<Profile> {
  const db = await getSql();
  const adminList = [process.env.SOLAI_ADMIN_EMAILS, process.env.SOLAI_ADMIN_EMAIL].filter(Boolean).join(",");
  const existing = await db.query<{
    user_id: string;
    email: string | null;
    display_name: string | null;
    role: string;
    status: string;
    notify_approvals: boolean;
    notify_rejections: boolean;
    notify_risk: boolean;
    notify_market: boolean;
  }>(`select * from user_profiles where user_id = $1`, [userId]);
  const role = roleForNewProfile(email, adminList);
  if (!existing[0]) {
    await db.query(
      `insert into user_profiles (user_id, email, display_name, role) values ($1,$2,$3,$4)`,
      [userId, email, name, role],
    );
    if (role === "administrator") await audit(db, userId, "bootstrap-admin", userId, email ?? "");
  } else {
    if (email && existing[0].email !== email) {
      await db.query(`update user_profiles set email = $2, updated_at = now() where user_id = $1`, [userId, email]);
    }
    if (role === "administrator" && existing[0].role !== "administrator") {
      await db.query(
        `update user_profiles set role = 'administrator', status = 'active', updated_at = now() where user_id = $1`,
        [userId],
      );
      await audit(db, userId, "bootstrap-admin", userId, email ?? "");
    }
  }
  return readProfile(userId);
}

export async function readProfile(userId: string): Promise<Profile> {
  const db = await getSql();
  const rows = await db.query<{
    user_id: string;
    email: string | null;
    display_name: string | null;
    role: string;
    status: string;
    notify_approvals: boolean;
    notify_rejections: boolean;
    notify_risk: boolean;
    notify_market: boolean;
  }>(`select * from user_profiles where user_id = $1`, [userId]);
  const row = rows[0];
  if (!row) {
    return {
      userId,
      email: null,
      displayName: null,
      role: "user",
      status: "active",
      notifyApprovals: true,
      notifyRejections: true,
      notifyRisk: true,
      notifyMarket: false,
    };
  }
  return {
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
    role: parseRole(row.role),
    status: parseStatus(row.status),
    notifyApprovals: row.notify_approvals,
    notifyRejections: row.notify_rejections,
    notifyRisk: row.notify_risk,
    notifyMarket: row.notify_market,
  };
}

export async function userDesk(userId: string) {
  const db = await getSql();
  const profile = await readProfile(userId);
  if (profile.status === "suspended") {
    return { ok: false as const, error: "This account is suspended.", profile };
  }
  const wallet = await db.query<{ address: string }>(`select address from user_wallets where user_id = $1`, [userId]);
  const watch = await db.query<{ mint: string }>(
    `select mint from user_watchlist where user_id = $1 order by created_at desc limit 40`,
    [userId],
  );
  const notes = await db.query<{ id: number; kind: string; message: string; created_at: string; read_at: string | null }>(
    `select id, kind, message, created_at, read_at from user_notifications where user_id = $1 order by created_at desc limit 30`,
    [userId],
  );
  const notice = await platformNotice(db);
  return {
    ok: true as const,
    profile,
    wallet: wallet[0]?.address ?? null,
    watchlist: watch.map((row) => row.mint),
    notifications: notes,
    announcement: notice.announcement,
    maintenance: notice.maintenance,
  };
}

export async function saveWallet(userId: string, address: string) {
  if (!rateLimit(`wallet:${userId}`, 20, 60_000)) return { ok: false as const, error: "Too many wallet updates. Wait a minute." };
  if (!isPublicKey(address)) return { ok: false as const, error: "That is not a Solana address." };
  const profile = await ensureProfile(userId, null, null);
  if (profile.status === "suspended") return { ok: false as const, error: "This account is suspended." };
  const db = await getSql();
  await db.query(
    `insert into user_wallets (user_id, address, updated_at) values ($1,$2,now())
     on conflict (user_id) do update set address = excluded.address, updated_at = now()`,
    [userId, address],
  );
  return { ok: true as const, address };
}

export async function clearWallet(userId: string) {
  const db = await getSql();
  await db.query(`delete from user_wallets where user_id = $1`, [userId]);
  return { ok: true as const };
}

export async function setWatch(userId: string, mint: string, on: boolean) {
  if (!isPublicKey(mint)) return { ok: false as const, error: "That is not a Solana mint." };
  await ensureProfile(userId, null, null);
  const db = await getSql();
  if (on) {
    await db.query(
      `insert into user_watchlist (user_id, mint) values ($1,$2) on conflict do nothing`,
      [userId, mint],
    );
  } else {
    await db.query(`delete from user_watchlist where user_id = $1 and mint = $2`, [userId, mint]);
  }
  return { ok: true as const };
}

export async function savePrefs(
  userId: string,
  prefs: { displayName?: string; notifyApprovals?: boolean; notifyRejections?: boolean; notifyRisk?: boolean; notifyMarket?: boolean },
) {
  const db = await getSql();
  await db.query(
    `update user_profiles set
       display_name = coalesce($2, display_name),
       notify_approvals = coalesce($3, notify_approvals),
       notify_rejections = coalesce($4, notify_rejections),
       notify_risk = coalesce($5, notify_risk),
       notify_market = coalesce($6, notify_market),
       updated_at = now()
     where user_id = $1`,
    [
      userId,
      prefs.displayName?.slice(0, 80) ?? null,
      prefs.notifyApprovals ?? null,
      prefs.notifyRejections ?? null,
      prefs.notifyRisk ?? null,
      prefs.notifyMarket ?? null,
    ],
  );
  return { ok: true as const };
}

export async function listFills(userId: string) {
  const db = await getSql();
  return db.query<{
    id: number;
    mint: string;
    symbol: string;
    side: string;
    amount_usd: number;
    price: number;
    pnl_usd: number | null;
    reason: string | null;
    created_at: string;
  }>(
    `select id, mint, symbol, side, amount_usd, price, pnl_usd, reason, created_at
     from paper_trades
     where user_id = $1 and simulated = false
     order by created_at desc
     limit 40`,
    [userId],
  );
}

async function platformNotice(db: Sql): Promise<{ announcement: string; maintenance: boolean }> {
  const rows = await db.query<{ id: string; value: { text?: string; on?: boolean } }>(
    `select id, value from platform_settings where id in ('announcement', 'maintenance')`,
  );
  const announcement = rows.find((row) => row.id === "announcement")?.value?.text ?? "";
  const maintenance = rows.find((row) => row.id === "maintenance")?.value?.on === true;
  return { announcement: announcement.slice(0, 280), maintenance };
}

export async function publicNotice() {
  const db = await getSql();
  return platformNotice(db);
}

export async function markNotifications(userId: string) {
  const db = await getSql();
  await db.query(`update user_notifications set read_at = now() where user_id = $1 and read_at is null`, [userId]);
  return { ok: true as const };
}

export async function deleteOwnAccount(userId: string) {
  const db = await getSql();
  await db.query(`delete from user_notifications where user_id = $1`, [userId]);
  await db.query(`delete from user_watchlist where user_id = $1`, [userId]);
  await db.query(`delete from user_wallets where user_id = $1`, [userId]);
  await db.query(`delete from user_profiles where user_id = $1`, [userId]);
  await db.query(`delete from "session" where "userId" = $1`, [userId]);
  await db.query(`delete from "account" where "userId" = $1`, [userId]);
  await db.query(`delete from "user" where id = $1`, [userId]);
  return { ok: true as const };
}

async function requireAdmin(actorId: string): Promise<Profile> {
  const profile = await readProfile(actorId);
  if (!isAdministrator(profile.role) || profile.status !== "active") {
    throw new Error("Administrator only.");
  }
  return profile;
}

export async function adminOverview(actorId: string) {
  const actor = await requireAdmin(actorId);
  const db = await getSql();
  const users = await db.query<{ n: number }>(`select count(*)::int as n from user_profiles`);
  const active = await db.query<{ n: number }>(`select count(*)::int as n from user_profiles where status = 'active'`);
  const recent = await db.query<{ n: number }>(
    `select count(*)::int as n from user_profiles where created_at > now() - interval '7 days'`,
  );
  const tokens = await db.query<{ decision: string | null; n: number }>(
    `select last_decision as decision, count(*)::int as n from tokens group by last_decision`,
  );
  const jobs = await db.query<{ status: string; n: number }>(`select status, count(*)::int as n from jobs group by status`);
  const people = await db.query<{
    user_id: string;
    email: string | null;
    display_name: string | null;
    role: string;
    status: string;
    created_at: string;
  }>(`select user_id, email, display_name, role, status, created_at from user_profiles order by created_at desc limit 80`);
  const logs = await db.query<{ id: number; actor_id: string; action: string; target: string | null; detail: string | null; created_at: string }>(
    `select id, actor_id, action, target, detail, created_at from admin_audit_logs order by created_at desc limit 40`,
  );
  const errors = await db.query<{ id: number; kind: string; message: string; created_at: string }>(
    `select id, kind, message, created_at from activities where level = 'error' order by created_at desc limit 12`,
  );
  const failedJobs = await db.query<{ id: number; kind: string; status: string; last_error: string | null }>(
    `select id, kind, status, last_error from jobs where status = 'failed' or (last_error is not null and last_error <> '') order by updated_at desc limit 12`,
  );
  const notice = await platformNotice(db);
  const { credentialState } = await import("./providers.ts");
  const { aiPublicStatus } = await import("./ai/client.ts");
  const ai = aiPublicStatus();
  const services = [
    ...credentialState().map((item) => ({ id: item.id, label: item.label, configured: item.configured, status: item.configured ? "ready" : "not-set" })),
    ...ai.providers.map((provider) => ({
      id: provider.id,
      label: provider.label,
      configured: provider.configured,
      status: provider.status,
    })),
  ];
  return {
    ok: true as const,
    actor,
    users: users[0]?.n ?? 0,
    active: active[0]?.n ?? 0,
    recent: recent[0]?.n ?? 0,
    tokens,
    jobs,
    people,
    logs,
    errors,
    failedJobs,
    services,
    announcement: notice.announcement,
    maintenance: notice.maintenance,
    database: "connected",
  };
}

export async function adminSetStatus(actorId: string, targetId: string, status: AccountStatus) {
  const actor = await requireAdmin(actorId);
  if (!canSuspend(actor.role, actorId, targetId)) return { ok: false as const, error: "You cannot change your own status." };
  if (!rateLimit(`admin:${actorId}`, 30, 60_000)) return { ok: false as const, error: "Too many admin changes." };
  const db = await getSql();
  await db.query(`update user_profiles set status = $2, updated_at = now() where user_id = $1`, [targetId, status]);
  await audit(db, actorId, status === "suspended" ? "suspend" : "reactivate", targetId, status);
  return { ok: true as const };
}

export async function adminSetRole(actorId: string, targetId: string, role: Role) {
  const actor = await requireAdmin(actorId);
  if (!canChangeRole(actor.role, role)) return { ok: false as const, error: "Role change refused." };
  if (actorId === targetId && role !== "administrator") return { ok: false as const, error: "You cannot remove your own administrator role." };
  const db = await getSql();
  await db.query(`update user_profiles set role = $2, updated_at = now() where user_id = $1`, [targetId, role]);
  await audit(db, actorId, "role", targetId, role);
  return { ok: true as const };
}

export async function adminSetConfig(
  actorId: string,
  patch: { announcement?: string; maintenance?: boolean; monitorSeconds?: number },
) {
  await requireAdmin(actorId);
  if (!rateLimit(`admin:${actorId}`, 30, 60_000)) return { ok: false as const, error: "Too many admin changes." };
  const db = await getSql();
  if (typeof patch.announcement === "string") {
    const text = patch.announcement.slice(0, 280);
    await db.query(
      `insert into platform_settings (id, value, updated_at) values ('announcement', $1::jsonb, now())
       on conflict (id) do update set value = excluded.value, updated_at = now()`,
      [JSON.stringify({ text })],
    );
    await audit(db, actorId, "announcement", "announcement", text);
  }
  if (typeof patch.maintenance === "boolean") {
    await db.query(
      `insert into platform_settings (id, value, updated_at) values ('maintenance', $1::jsonb, now())
       on conflict (id) do update set value = excluded.value, updated_at = now()`,
      [JSON.stringify({ on: patch.maintenance })],
    );
    await audit(db, actorId, "maintenance", "maintenance", patch.maintenance ? "on" : "off");
  }
  if (patch.monitorSeconds != null && Number.isFinite(patch.monitorSeconds)) {
    const { updateSettings } = await import("./engine.server.ts");
    await updateSettings({ monitorSeconds: patch.monitorSeconds });
    await audit(db, actorId, "scanner-interval", "settings", String(patch.monitorSeconds));
  }
  return { ok: true as const };
}

export async function adminDelete(actorId: string, targetId: string) {
  const actor = await requireAdmin(actorId);
  if (actor.userId === targetId) return { ok: false as const, error: "Delete your own account from the terminal, not this desk." };
  if (!rateLimit(`admin:${actorId}`, 30, 60_000)) return { ok: false as const, error: "Too many admin changes." };
  const db = await getSql();
  await audit(db, actorId, "delete-account", targetId, "administrator deleted the account");
  await db.query(`delete from user_notifications where user_id = $1`, [targetId]);
  await db.query(`delete from user_watchlist where user_id = $1`, [targetId]);
  await db.query(`delete from user_wallets where user_id = $1`, [targetId]);
  await db.query(`delete from user_profiles where user_id = $1`, [targetId]);
  await db.query(`delete from "session" where "userId" = $1`, [targetId]);
  await db.query(`delete from "account" where "userId" = $1`, [targetId]);
  await db.query(`delete from "user" where id = $1`, [targetId]);
  return { ok: true as const };
}
