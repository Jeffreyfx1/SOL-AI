/**
 * One discovery loop per Node process. `npm start` sets SOLAI_MONITOR=1.
 * Vercel isolates and `vite build` do not, so they do not start a worker.
 * A second call is a no-op. The loop does not keep the process alive after
 * the HTTP server closes.
 */
export default function solaiMonitorPlugin(nitroApp: {
  hooks: { hook: (name: string, fn: () => void) => void };
}) {
  if (process.env.SOLAI_MONITOR !== "1") return;
  void import("../../src/lib/solai/engine.server.ts")
    .then(({ ensureMonitor, stopMonitor }) => {
      ensureMonitor();
      const rss = Math.round(process.memoryUsage().rss / (1024 * 1024));
      console.log(`[monitor] rss ${rss}MB with one discovery loop`);
      nitroApp.hooks.hook("close", () => {
        stopMonitor();
      });
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[monitor] failed to arm discovery loop:", message);
    });
}
