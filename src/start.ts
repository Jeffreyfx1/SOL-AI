import { createCsrfMiddleware, createStart } from "@tanstack/react-start";

/**
 * Server functions stay same-origin when the browser talks to the web service
 * directly. The static site is a different host. Render's rewrite forwards
 * that browser request, so Sec-Fetch-Site can be cross-site while Origin is
 * still the static site. Only origins listed in SOLAI_WEB_ORIGINS are trusted.
 */
function allowedOrigins(): Set<string> {
  return new Set(
    (process.env.SOLAI_WEB_ORIGINS ?? "")
      .split(",")
      .map((item) => item.trim().replace(/\/$/, ""))
      .filter(Boolean),
  );
}

function originAllowed(origin: string | null, requestUrl: string): boolean {
  if (!origin) return false;
  const clean = origin.replace(/\/$/, "");
  try {
    if (clean === new URL(requestUrl).origin) return true;
  } catch {
    // The request URL is not absolute. Fall through to the allowlist.
  }
  return allowedOrigins().has(clean);
}

const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
  secFetchSite: (value, ctx) => {
    if (value === "same-origin" || value === "none") return true;
    if (value === "same-site" || value === "cross-site") {
      return originAllowed(ctx.request.headers.get("origin"), ctx.request.url);
    }
    return false;
  },
  origin: (origin, ctx) => originAllowed(origin, ctx.request.url),
});

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware],
}));
