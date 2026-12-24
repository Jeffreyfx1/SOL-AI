/**
 * One discovery timer per process. The callback is supplied by the engine so
 * this file does not open a database on import.
 * The timer is unref'd: it runs while the server is up and does not block
 * shutdown after the HTTP server closes.
 */
type LoopState = {
  __solaiTimer?: ReturnType<typeof setInterval>;
  __solaiKick?: ReturnType<typeof setTimeout>;
  __solaiSignals?: boolean;
};

function loopState(): LoopState {
  return globalThis as typeof globalThis & LoopState;
}

export function ensureMonitor(tick: () => void): void {
  const g = loopState();
  if (g.__solaiTimer) return;
  const timer = setInterval(tick, 15_000);
  (timer as { unref?: () => void }).unref?.();
  g.__solaiTimer = timer;
  const kick = setTimeout(tick, 1_200);
  (kick as { unref?: () => void }).unref?.();
  g.__solaiKick = kick;
  if (!g.__solaiSignals) {
    g.__solaiSignals = true;
    process.once("SIGTERM", () => stopMonitor());
    process.once("SIGINT", () => stopMonitor());
  }
  console.log("[monitor] discovery loop armed");
}

export function stopMonitor(): void {
  const g = loopState();
  if (g.__solaiTimer) clearInterval(g.__solaiTimer);
  if (g.__solaiKick) clearTimeout(g.__solaiKick);
  g.__solaiTimer = undefined;
  g.__solaiKick = undefined;
}
