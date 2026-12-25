/** Role checks with no database and no client-supplied trust. */

export type Role = "user" | "administrator";
export type AccountStatus = "active" | "suspended";

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isPublicKey(value: string): boolean {
  return MINT.test(value);
}

export function parseRole(value: unknown): Role {
  return value === "administrator" ? "administrator" : "user";
}

export function parseStatus(value: unknown): AccountStatus {
  return value === "suspended" ? "suspended" : "active";
}

export function isAdministrator(role: unknown): boolean {
  return role === "administrator";
}

/** A caller cannot grant a role the server did not already prove they hold. */
export function canChangeRole(actorRole: unknown, nextRole: unknown): boolean {
  if (!isAdministrator(actorRole)) return false;
  return nextRole === "user" || nextRole === "administrator";
}

export function canSuspend(actorRole: unknown, actorId: string, targetId: string): boolean {
  if (!isAdministrator(actorRole)) return false;
  return actorId !== targetId;
}

export const OPERATOR_EMAIL = "jeffreyudenze@gmail.com";

export function adminEmails(envValue: string | undefined): Set<string> {
  return new Set(
    (envValue ?? "")
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function roleForNewProfile(email: string | null, envValue: string | undefined): Role {
  if (!email) return "user";
  const normalized = email.trim().toLowerCase();
  if (normalized === OPERATOR_EMAIL) return "administrator";
  if (adminEmails(envValue).has(normalized)) return "administrator";
  return "user";
}
