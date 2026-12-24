export type LiveEvent = {
  type: string;
  message: string;
  mint?: string;
  at: string;
};

type Listener = (event: LiveEvent) => void;

type LiveState = {
  listeners: Set<Listener>;
  recent: LiveEvent[];
  busy: boolean;
  activeAgents: string[];
  lastCycleAt: string | null;
  lastError: string | null;
};

function state(): LiveState {
  const g = globalThis as typeof globalThis & { __solaiLive?: LiveState };
  g.__solaiLive ??= {
    listeners: new Set(),
    recent: [],
    busy: false,
    activeAgents: [],
    lastCycleAt: null,
    lastError: null,
  };
  return g.__solaiLive;
}

export function publish(event: Omit<LiveEvent, "at"> & { at?: string }): void {
  const live = state();
  const full: LiveEvent = { ...event, at: event.at ?? new Date().toISOString() };
  live.recent.unshift(full);
  live.recent = live.recent.slice(0, 40);
  for (const listener of live.listeners) listener(full);
}

export function subscribe(listener: Listener): () => void {
  const live = state();
  live.listeners.add(listener);
  return () => live.listeners.delete(listener);
}

export function setLive(patch: Partial<Pick<LiveState, "busy" | "activeAgents" | "lastCycleAt" | "lastError">>): void {
  Object.assign(state(), patch);
}

export function liveSnapshot(): Pick<LiveState, "busy" | "activeAgents" | "lastCycleAt" | "lastError" | "recent"> {
  const live = state();
  return {
    busy: live.busy,
    activeAgents: [...live.activeAgents],
    lastCycleAt: live.lastCycleAt,
    lastError: live.lastError,
    recent: [...live.recent],
  };
}
