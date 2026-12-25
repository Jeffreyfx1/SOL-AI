import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canChangeRole, canSuspend, isPublicKey, roleForNewProfile } from "./access.ts";

describe("account access", () => {
  it("refuses a role change from a normal user", () => {
    assert.equal(canChangeRole("user", "administrator"), false);
    assert.equal(canChangeRole("administrator", "owner"), false);
    assert.equal(canChangeRole("administrator", "administrator"), true);
  });

  it("does not let an administrator suspend themselves", () => {
    assert.equal(canSuspend("administrator", "a", "a"), false);
    assert.equal(canSuspend("administrator", "a", "b"), true);
    assert.equal(canSuspend("user", "a", "b"), false);
  });

  it("grants administrator only from the server email list or the built-in operator", () => {
    assert.equal(roleForNewProfile("Ada@Example.com", "ada@example.com,other@sol.ai"), "administrator");
    assert.equal(roleForNewProfile("ada@example.com", ""), "user");
    assert.equal(roleForNewProfile(null, "ada@example.com"), "user");
    assert.equal(roleForNewProfile("Jeffreyudenze@gmail.com", ""), "administrator");
  });

  it("rejects a seed-length string as a wallet address", () => {
    assert.equal(isPublicKey("abandon abandon abandon abandon abandon abandon"), false);
    assert.equal(isPublicKey("So11111111111111111111111111111111111111112"), true);
  });
});
