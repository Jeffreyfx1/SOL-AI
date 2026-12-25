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

export default function authApiMiddleware(
  event: AuthEvent,
  next: () => unknown,
): unknown {
  if (!isAuthApiPath(event.url.pathname)) return next();
  return auth.handler(event.req);
}
