/** Turn Better Auth and deploy failures into a sentence the form can show. */
export function explainAuthError(message: string | null | undefined, fallback: string): string {
  const text = message?.trim() || fallback;
  if (/already exists/i.test(text)) return "That email is already registered. Log in instead.";
  if (/invalid origin/i.test(text)) return "This page address is not allowed to create an account. Refresh and try again.";
  if (/server function info not found/i.test(text)) {
    return "The account request never reached the sign-in service. It was handled as an app function instead.";
  }
  if (/too many requests/i.test(text)) return "Too many attempts. Wait a minute and try again.";
  if (/too short/i.test(text)) return "Use a password of at least 8 characters.";
  if (/invalid email or password|invalid password/i.test(text)) return "That email and password do not match.";
  if (/invalid email/i.test(text)) return "Enter a valid email address.";
  if (/reset password isn't enabled/i.test(text)) {
    return "Password reset email is not connected on this server. Sign in with the password you created.";
  }
  if (/do not match/i.test(text)) return "The two passwords do not match.";
  return text;
}

/**
 * Better Auth's client only reads `error.message`. A TanStack server-function
 * failure is SuperJSON and has no top-level message, so the form used to show
 * the fallback for every status 500.
 */
export function authFailureText(error: unknown, fallback: string): string {
  return explainAuthError(readAuthMessage(error) ?? (error instanceof Error ? error.message : null), fallback);
}

function readAuthMessage(value: unknown, depth = 0): string | null {
  if (depth > 10 || value == null) return null;
  if (typeof value === "string") {
    const text = value.trim();
    return text && text.length <= 400 ? text : null;
  }
  if (typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.message === "string" && record.message.trim()) return record.message.trim();
  if (record.message && typeof record.message === "object") {
    const inner = record.message as Record<string, unknown>;
    if (typeof inner.s === "string" && inner.s.trim()) return inner.s.trim();
    const nested = readAuthMessage(record.message, depth + 1);
    if (nested) return nested;
  }
  if (Array.isArray(record.k) && Array.isArray(record.v)) {
    const keys = record.k as unknown[];
    const vals = record.v as unknown[];
    for (let i = 0; i < keys.length; i += 1) {
      if (keys[i] !== "message" && keys[i] !== "error") continue;
      const found = readAuthMessage(vals[i], depth + 1);
      if (found) return found;
    }
    for (const item of vals) {
      const found = readAuthMessage(item, depth + 1);
      if (found) return found;
    }
  }
  for (const key of ["error", "p", "s"] as const) {
    if (!(key in record)) continue;
    const found = readAuthMessage(record[key], depth + 1);
    if (found) return found;
  }
  return null;
}