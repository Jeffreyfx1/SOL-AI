import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { ensureMonitor, stopMonitor } from "./loop.ts";

describe("background monitor", () => {
  after(() => {
    stopMonitor();
  });

  it("does not start a second timer", () => {
    let calls = 0;
    ensureMonitor(() => {
      calls += 1;
    });
    const first = (globalThis as { __solaiTimer?: unknown }).__solaiTimer;
    ensureMonitor(() => {
      calls += 10;
    });
    const second = (globalThis as { __solaiTimer?: unknown }).__solaiTimer;
    assert.ok(first);
    assert.equal(second, first);
    assert.equal(calls, 0);
    stopMonitor();
    assert.equal((globalThis as { __solaiTimer?: unknown }).__solaiTimer, undefined);
  });
});
