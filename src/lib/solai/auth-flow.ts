import { authClient } from "@/lib/auth/client";
import { rememberSession } from "@/lib/auth/session-token";
import { myDesk } from "@/lib/solai/account-api";

export type DeskRole = "administrator" | "user";

/** Store the session token, then read the server-side role. */
export async function establishSession(token: string | null | undefined): Promise<DeskRole | null> {
  if (!token) return null;
  rememberSession(token);
  try {
    await authClient.getSession();
  } catch {
    // The token is stored. The desk reads it on the next request.
  }
  try {
    const desk = await myDesk();
    if (desk.ok && desk.profile.role === "administrator") return "administrator";
  } catch {
    // A failed profile read still leaves a signed-in user on the trading desk.
  }
  return "user";
}

export async function postAuth(path: string, body: Record<string, unknown>) {
  const response = await fetch(path, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  let payload: { message?: string; code?: string; status?: boolean } | null = null;
  try {
    payload = (await response.json()) as { message?: string; code?: string; status?: boolean };
  } catch {
    payload = null;
  }
  const message =
    response.status === 429
      ? "Too many requests. Please try again later."
      : (payload?.message ?? null);
  return { ok: response.ok, status: response.status, message };
}
