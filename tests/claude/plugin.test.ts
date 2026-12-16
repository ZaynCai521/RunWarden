import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile, symlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";
import { hookEvent, readAuditRecords, withWorkspace } from "../codex/hooks/fixtures.js";
import type { HookEvent } from "../../src/hooks/types.js";

const plugin = resolve("dist/claude-marketplace/plugins/runwarden");

function invoke(event: HookEvent | Record<string, unknown>, agent = "claude") {
  const entry = agent === "claude"
    ? join(plugin, "runtime/src/claude/entry.js")
    : resolve("dist/codex-marketplace/plugins/runwarden/runtime/src/codex/hooks/entry.js");
  const result = spawnSync(process.execPath, [entry], {
    encoding: "utf8",
    input: JSON.stringify(event),
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout) : undefined;
}

test("both packages prefer the shared policy and handle review differently", async () => {
  await withWorkspace("default_effect: deny", async ({ root }) => {
    const event = hookEvent({ cwd: root, turn_id: undefined });
    assert.equal(invoke(event).hookSpecificOutput.permissionDecision, "deny");
    const directory = join(root, "..", ".runwarden");
    await mkdir(directory);
    await writeFile(join(directory, "policy.yaml"), "commands:\n  ask: ['echo *']");
    assert.deepEqual(invoke(event).hookSpecificOutput, {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: "RunWarden requests review for rule: echo *",
    });
    assert.match(invoke(event, "codex").systemMessage, /cannot open a Codex approval prompt/u);
    const records = await readAuditRecords(root);
    assert.deepEqual(records.map(({ agent, disposition }) => [agent, disposition]), [
      ["claude", "blocked"], ["claude", "approval_requested"], ["codex", "passed_to_codex"],
    ]);
    await writeFile(join(directory, "policy.yaml"), "default_effect: invalid");
    assert.equal(invoke(event).hookSpecificOutput.permissionDecision, "deny");
    assert.equal((await readAuditRecords(root)).at(-1)?.event, "policy_error");
  });
});

test("Claude maps native files and MCP actions while preserving host permissions", async () => {
  await withWorkspace(`files:
  deny_read: [.env]
  ask_write: [config]
  warn_write: [demo.ipynb]`, async ({ root }) => {
    const call = (tool_name: string, tool_input: unknown) => invoke(hookEvent({ cwd: root, tool_name, tool_input }));
    assert.equal(call("Read", { file_path: join(root, ".env") }).hookSpecificOutput.permissionDecision, "deny");
    for (const tool of ["Write", "Edit"]) {
      assert.equal(call(tool, { file_path: "config" }).hookSpecificOutput.permissionDecision, "ask");
    }
    assert.match(call("NotebookEdit", { notebook_path: "demo.ipynb" }).systemMessage, /warning/u);
    assert.equal(call("mcp__fs__copy_file", {
      source: ".env", destination: "config",
    }).hookSpecificOutput.permissionDecision, "deny");
    assert.equal(call("Read", { file_path: "ok" }), undefined);
    assert.equal(call("Unknown", {}), undefined);
    assert.equal((await readAuditRecords(root)).at(-1)?.event, "unknown_tool");
  });
});

test("Claude registers lifecycle hooks and summarizes success and failure without raw results", async () => {
  const { hooks } = JSON.parse(await readFile(join(plugin, "hooks/hooks.json"), "utf8"));
  assert.deepEqual(Object.keys(hooks).sort(), [
    "PostToolUse", "PostToolUseFailure", "PreToolUse", "SessionEnd", "Stop", "UserPromptSubmit",
  ]);
  for (const event of Object.keys(hooks)) {
    assert.equal(hooks[event][0].hooks[0].command, 'node "${CLAUDE_PLUGIN_ROOT}/runtime/src/claude/entry.js"');
  }
  await withWorkspace(undefined, async ({ root }) => {
    assert.equal(invoke(hookEvent({ cwd: root })).hookSpecificOutput.permissionDecision, "deny");
    for (const hook_event_name of ["PostToolUse", "PostToolUseFailure"]) {
      assert.equal(invoke(hookEvent({
        cwd: root, hook_event_name, tool_response: "private output", error: "private failure",
      })), undefined);
    }
    const records = await readAuditRecords(root);
    assert.deepEqual(records.map((record) => record.event), ["policy_error", "tool_result", "tool_failure"]);
    assert.doesNotMatch(JSON.stringify(records), /private (output|failure)/u);
    assert.notDeepEqual(records[1].response, records[2].response);
  });
});

test("records one explicit user rejection without copying transcript content", async () => {
  await withWorkspace("default_effect: ask", async ({ root }) => {
    const transcript = join(root, "session.jsonl");
    const session = { session_id: "test-session", cwd: root, transcript_path: transcript };
    for (const id of ["rejected", "completed", "other", "pending"]) {
      invoke(hookEvent({ cwd: root, tool_use_id: id }));
    }
    invoke(hookEvent({ cwd: root, tool_use_id: "completed", hook_event_name: "PostToolUse" }));
    const denial = (id: string, kind = "user-rejected", sessionId = session.session_id) => ({
      type: "user", sessionId, toolDenialKind: kind, toolDenialBeforeRun: true,
      message: { content: [{ type: "tool_result", tool_use_id: id, is_error: true, content: "private text" }] },
    });
    await writeFile(transcript, [
      denial("unknown"), denial("completed"), denial("other", "policy"), denial("pending", "user-rejected", "elsewhere"),
      denial("rejected"), denial("rejected"),
    ].map((row) => JSON.stringify(row)).join("\n"));
    for (const hook_event_name of ["UserPromptSubmit", "Stop", "SessionEnd"]) {
      assert.equal(invoke({ ...session, hook_event_name }), undefined);
    }
    const records = await readAuditRecords(root);
    assert.equal(records.length, 6);
    assert.equal(records.at(-1)?.event, "approval_rejected");
    assert.equal(records.at(-1)?.toolUseId, "rejected");
    assert.doesNotMatch(JSON.stringify(records), /private text/u);
  });
});

test("cleanup only removes orphaned RunWarden versions and refuses symlinked parents", async () => {
  await withWorkspace(undefined, async ({ root }) => {
    const market = join(root, "plugins/cache/runwarden");
    const pluginCache = join(market, "runwarden");
    const orphan = join(pluginCache, "0.1.0");
    const active = join(pluginCache, "0.2.0");
    const sibling = join(market, "other");
    const cleanup = () => spawnSync(process.execPath, ["scripts/clean-claude-cache.mjs"], {
      env: { ...process.env, CLAUDE_CONFIG_DIR: root }, encoding: "utf8",
    });
    for (const path of [orphan, active, sibling]) await mkdir(path, { recursive: true });
    for (const path of [orphan, sibling]) await writeFile(join(path, ".orphaned_at"), "1");
    await writeFile(join(active, "keep"), "active");
    assert.equal(cleanup().status, 0);
    await assert.rejects(readFile(join(orphan, ".orphaned_at")), { code: "ENOENT" });
    assert.equal(await readFile(join(active, "keep"), "utf8"), "active");
    assert.equal(await readFile(join(sibling, ".orphaned_at"), "utf8"), "1");
    await writeFile(join(active, ".orphaned_at"), "1");
    assert.equal(cleanup().status, 0);
    await symlink(sibling, pluginCache, "junction");
    assert.notEqual(cleanup().status, 0);
    assert.equal(await readFile(join(sibling, ".orphaned_at"), "utf8"), "1");
  });
});
