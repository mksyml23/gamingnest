"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAccountPointsGate } = require("./account-points-config");

class TestHttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const gate = env => createAccountPointsGate({ HttpsError: TestHttpsError, env });

test("Functions Emulator permits isolated account-point tests", () => {
  assert.equal(gate({ FUNCTIONS_EMULATOR: "true" })(), true);
});

test("production account points remain disabled without explicit enablement", () => {
  assert.throws(() => gate({})(), error => error.code === "failed-precondition" && /disabled/.test(error.message));
});

test("production account points fail closed without App Check", () => {
  assert.throws(
    () => gate({ GN_ENABLE_ACCOUNT_POINT_ACTIONS: "true" })(),
    error => error.code === "failed-precondition" && /App Check/.test(error.message)
  );
});

test("production account points require explicit enablement and App Check", () => {
  assert.equal(gate({ GN_ENABLE_ACCOUNT_POINT_ACTIONS: "true", GN_REQUIRE_APP_CHECK: "true" })(), true);
});
