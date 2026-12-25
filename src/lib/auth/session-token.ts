const BEARER_KEY = "grok-auth.bearer-token";

/** Keep a Better Auth session token for the preview iframe, where the cookie is partitioned. */
export function rememberSession(token: string | null | undefined): void {
  if (!token || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(BEARER_KEY, token);
  } catch {
    /* A normal cookie session still works when storage is blocked. */
  }
}
