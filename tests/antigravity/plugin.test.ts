import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { readAuditRecords, withWorkspace } from "../codex/hooks/fixtures.js";

const plugin = resolve("dist/antigravity-plugin");
const hooks = JSON.parse(readFileSync(resolve(plugin, "hooks.json"), "utf8")).runwarden;

function invoke(cwd: string, name: string, args: unknown, post?: { result: string; error: string }) {
  const hookEventName = post ? "PostToolUse" : "PreToolUse";
  const [{ matcher, hooks: handlers }] = hooks[hookEventName];
  const [{ command }] = handlers;
  assert.match(name, new RegExp(matcher));
  const result = spawnSync(process.execPath, [command.slice("node ".length)], {
    cwd: plugin,
    encoding: "utf8",
    input: JSON.stringify({
      cwd, conversationId: "test-session", hookEventName,
      toolCall: { id: "call-1", name, args }, ...post,
    }),
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test("packaged hooks apply all four decisions and preserve host permissions", async () => {
  await withWorkspace("files:\n  ask_write: [build]\n  deny_read: [.env]\ncommands:\n  warn: ['echo *']", async ({ root }) => {
    assert.deepEqual(invoke(root, "read_file", { Path: "public" }), {});
    assert.equal(invoke(root, "read_file", { Path: resolve(root, ".env") }).decision, "deny");
    for (const name of ["write_file", "edit_file"]) {
      assert.equal(invoke(root, name, { Path: "build" }).decision, "force_ask");
    }
    const warning = invoke(root, "run_command", { CommandLine: "echo hello" });
    assert.equal(warning.decision, "allow");
    assert.match(warning.reason, /warning/u);
    assert.deepEqual(invoke(root, "search_web", {}), {});
    const records = await readAuditRecords(root);
    assert.ok(records.every((r) => r.agent === "antigravity"));
    assert.deepEqual(records.map((r) => r.disposition), [
      "passed_to_antigravity", "blocked", "approval_requested", "approval_requested",
      "passed_to_antigravity", "antigravity_permissions_unchanged",
    ]);
  });
});

test("checks lazy and eager MCP tools including multi-path operations", async () => {
  await withWorkspace("files:\n  deny_read: [.env]", async ({ root }) => {
    assert.equal(invoke(root, "call_mcp_tool", {
      ServerName: "local_fs", ToolName: "read_multiple_files", Arguments: { paths: ["ok", ".env"] },
    }).decision, "deny");
    assert.equal(invoke(root, "mcp_local_fs_copy_file", { source: ".env", destination: "out" }).decision, "deny");
  });
});

test("blocks malformed calls and policy errors, summarizes results and errors", async () => {
  await withWorkspace("default_effect: invalid", async ({ root }) => {
    assert.equal(invoke(root, "run_command", {}).decision, "deny");
    const args = { Path: "public" };
    assert.equal(invoke(root, "read_file", args).decision, "deny");
    for (const error of ["", "private failure"]) {
      assert.deepEqual(invoke(root, "read_file", args, { result: "private text", error }), {});
    }
    const records = await readAuditRecords(root);
    assert.deepEqual(records.map((r) => r.event), ["policy_error", "tool_result", "tool_failure"]);
    assert.equal(records.at(-1)?.hookEventName, "PostToolUse");
    assert.ok(records.every((r) => r.toolUseId === "call-1"));
    assert.doesNotMatch(JSON.stringify(records), /private/u);
  });
});
