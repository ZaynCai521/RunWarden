import assert from "node:assert/strict";
import test from "node:test";
import { resolveCodexHome, resolveRunWardenPolicyPath } from "../../../src/codex/paths.js";

test("uses the default current-user Codex home when CODEX_HOME is unset", () => {
  assert.equal(resolveCodexHome({}, "/home/test-user"), "/home/test-user/.codex");
  assert.equal(
    resolveRunWardenPolicyPath({}, "/home/test-user"),
    "/home/test-user/.codex/runwarden/policy.yaml",
  );
});

test("uses CODEX_HOME for policy configuration", () => {
  const environment = { CODEX_HOME: "/tmp/codex-profile" };
  assert.equal(resolveCodexHome(environment), "/tmp/codex-profile");
  assert.equal(
    resolveRunWardenPolicyPath(environment),
    "/tmp/codex-profile/runwarden/policy.yaml",
  );
});

test("falls back to the default Codex home when CODEX_HOME is blank", () => {
  assert.equal(resolveCodexHome({ CODEX_HOME: "  " }, "/home/test-user"), "/home/test-user/.codex");
});
