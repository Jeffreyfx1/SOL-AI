import assert from "node:assert/strict";
import test from "node:test";
import { authFailureText, explainAuthError } from "./auth-message.ts";

const liveBody = {
  t: 10,
  i: 0,
  p: {
    k: ["error"],
    v: [
      {
        t: 25,
        i: 1,
        s: {
          message: { t: 1, s: "Server function info not found for auth" },
        },
        c: "$TSR/Error",
      },
    ],
  },
  o: 0,
};

test("a server-function body is not hidden behind the generic fallback", () => {
  assert.equal(
    authFailureText(liveBody, "Registration failed"),
    "The account request never reached the sign-in service. It was handled as an app function instead.",
  );
});

test("Better Auth messages still map", () => {
  assert.match(explainAuthError("User already exists. Use another email.", "Registration failed"), /Log in instead/);
  assert.match(explainAuthError("Invalid email or password", "Sign-in failed"), /do not match/);
  assert.equal(authFailureText({ message: "Invalid origin" }, "Registration failed").includes("not allowed"), true);
});
