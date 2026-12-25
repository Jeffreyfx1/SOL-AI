import { previewPathPrefix } from "./preview-path-prefix.ts";

const PREFIXED = ["/api/auth", "/_serverFn"];

/**
 * Path-based previews only forward `/{port_id}/…` and then strip that prefix.
 * Better Auth and server functions call origin-absolute `/api/auth` and
 * `/_serverFn`, which miss the prefix and never reach this app.
 */
export function rewritePreviewUrl(raw: string, prefix: string, pageOrigin: string): string {
  let url: URL;
  try {
    url = new URL(raw, pageOrigin);
  } catch {
    return raw;
  }
  if (url.origin !== new URL(pageOrigin).origin) return raw;
  const path = url.pathname;
  const needsPrefix = PREFIXED.some((base) => path === base || path.startsWith(`${base}/`));
  if (!needsPrefix) return raw;
  if (path === prefix || path.startsWith(`${prefix}/`)) return url.toString();
  url.pathname = `${prefix}${path}`;
  return url.toString();
}

export function installPreviewAuthFetch(): void {
  if (typeof window === "undefined") return;
  const flag = "__solaiPreviewFetchInstalled";
  const global = globalThis as Record<string, unknown>;
  if (global[flag]) return;
  global[flag] = true;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const prefix = previewPathPrefix(window.location.hostname, window.location.pathname);
    if (!prefix) return original(input, init);
    if (typeof input === "string" || input instanceof URL) {
      return original(rewritePreviewUrl(String(input), prefix, window.location.origin), init);
    }
    if (input instanceof Request) {
      const nextUrl = rewritePreviewUrl(input.url, prefix, window.location.origin);
      if (nextUrl === input.url) return original(input, init);
      return original(new Request(nextUrl, input), init);
    }
    return original(input, init);
  };
}

installPreviewAuthFetch();
