import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import test from "node:test";
import { hookEvent, withWorkspace } from "./fixtures.js";

const entryPoint = resolve("dist/src/codex/hooks/entry.js");

function runEntry(input: string, stateDirectory: string) {
  return spawnSync(process.execPath, [entryPoint], {
    input,
    encoding: "utf8",
    env: {
      ...process.env,
      XDG_STATE_HOME: stateDirectory,
      LOCALAPPDATA: stateDirectory,
    },
  });
}

test("writes a JSON permission-deny response for a denied PreToolUse event", async () => {
  await withWorkspace("commands:\n  deny:\n    - 'sudo *'\n", async ({ root, stateDirectory }) => {
      const event = hookEvent({ cwd: root, tool_input: { command: "sudo apt update" } });
      const result = runEntry(JSON.stringify(event), stateDirectory);

      assert.equal(result.error, undefined);
      assert.equal(result.status, 0);
      const response = JSON.parse(result.stdout) as {
        hookSpecificOutput: { permissionDecision: string };
      };
      assert.equal(response.hookSpecificOutput.permissionDecision, "deny");
      assert.equal(result.stderr, "");
  });
});

test("writes no response for an allowed event", async () => {
  await withWorkspace("default_effect: allow\nfiles: {}\ncommands: {}\n", async ({ root, stateDirectory }) => {
    const result = runEntry(JSON.stringify(hookEvent({ cwd: root })), stateDirectory);
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
  });
});

test("reports invalid JSON on stderr and exits with status 2", async () => {
  await withWorkspace(undefined, async ({ stateDirectory }) => {
    const result = runEntry("{invalid", stateDirectory);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /received invalid hook JSON/u);
  });
});

test("fails closed when a PreToolUse handler error occurs", async () => {
  await withWorkspace(undefined, async ({ root, stateDirectory }) => {
    const event = hookEvent({ cwd: resolve(root, "missing-workspace") });
    const result = runEntry(JSON.stringify(event), stateDirectory);

    assert.equal(result.error, undefined);
    assert.equal(result.status, 0);
    const response = JSON.parse(result.stdout) as {
      systemMessage: string;
      hookSpecificOutput: { permissionDecision: string };
    };
    assert.equal(response.hookSpecificOutput.permissionDecision, "deny");
    assert.match(response.systemMessage, /could not process this tool call/u);
    assert.match(result.stderr, /RunWarden hook error/u);
  });
});
