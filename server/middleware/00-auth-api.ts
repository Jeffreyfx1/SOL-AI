import { auth } from "../../src/lib/auth/server";

/**
 * Better Auth owns `/api/auth/*`. Some production builds also use `/api` as the
 * TanStack server-function prefix, which answers first with
 * "Server function info not found for auth" and the account route never runs.
 * This middleware is registered before route handlers and returns the auth
 * response itself for that path only.
 */
interface AuthEvent {
  url: URL;
  req: Request;
}

export function isAuthApiPath(pathname: string): boolean {
  return pathname === "/api/auth" || pathname.startsWith("/api/auth/");
}

export default async function authApiMiddleware(
  event: AuthEvent,
  next: () => unknown,
): Promise<unknown> {
  if (!isAuthApiPath(event.url.pathname)) return next();
  try {
    return await auth.handler(event.req);
  } catch (error) {
    const raw = error instanceof Error ? error.message : "Account service failed";
    const message = raw.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://redacted");
    return Response.json({ message }, { status: 500 });
  }
}
