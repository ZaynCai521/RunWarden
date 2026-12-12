import assert from "node:assert/strict";
import test from "node:test";
import { handleCodexHook } from "../../../src/codex/hooks/run.js";
import { hookEvent, readAuditRecords, withWorkspace } from "./fixtures.js";

function commandPolicy(effect: "allow" | "warn" | "ask" | "deny"): string {
  return `default_effect: allow\ncommands:\n  ${effect}:\n    - 'sudo *'\n`;
}

test("allows a PreToolUse action without a RunWarden response", async () => {
  await withWorkspace("default_effect: allow\nfiles: {}\ncommands: {}\n", async ({ root }) => {
    const response = await handleCodexHook(hookEvent({ cwd: root }));
    assert.equal(response, undefined);

    const [record] = await readAuditRecords(root);
    assert.equal(record?.event, "policy_decision");
    assert.equal(record?.effect, "allow");
    assert.equal(record?.disposition, "passed_to_codex");
  });
});

test("warn and ask return informational messages without denying the tool", async (t) => {
  for (const effect of ["warn", "ask"] as const) {
    await t.test(`${effect} remains non-blocking`, async () => {
      await withWorkspace(commandPolicy(effect), async ({ root }) => {
        const response = await handleCodexHook(hookEvent({
          cwd: root,
          tool_input: { command: "sudo apt update" },
        }));

        assert.equal(typeof response?.systemMessage, "string");
        assert.equal(response?.hookSpecificOutput, undefined);
        if (effect === "ask") {
          assert.match(response?.systemMessage ?? "", /cannot open a Codex approval prompt/u);
        }
        const [record] = await readAuditRecords(root);
        assert.equal(record?.effect, effect);
        assert.equal(record?.disposition, "passed_to_codex");
      });
    });
  }
});

test("deny returns a Codex permission-deny response", async () => {
  await withWorkspace(commandPolicy("deny"), async ({ root }) => {
    const response = await handleCodexHook(hookEvent({
      cwd: root,
      tool_input: { command: "sudo apt update" },
    }));

    assert.equal(response?.hookSpecificOutput?.hookEventName, "PreToolUse");
    assert.equal(response?.hookSpecificOutput?.permissionDecision, "deny");
    assert.match(response?.hookSpecificOutput?.permissionDecisionReason ?? "", /sudo \*/u);
    const [record] = await readAuditRecords(root);
    assert.equal(record?.effect, "deny");
    assert.equal(record?.disposition, "blocked");
  });
});

test("denies a multi-action tool call when any one action is denied", async () => {
  const policy = "default_effect: allow\nfiles:\n  deny_write:\n    - secret.txt\n";
  await withWorkspace(policy, async ({ root }) => {
    const response = await handleCodexHook(hookEvent({
      cwd: root,
      tool_name: "apply_patch",
      tool_input: {
        command: [
          "*** Begin Patch",
          "*** Add File: secret.txt",
          "+secret",
          "*** Add File: safe.txt",
          "+safe",
          "*** End Patch",
        ].join("\n"),
      },
    }));

    assert.equal(response?.hookSpecificOutput?.permissionDecision, "deny");
    const [record] = await readAuditRecords(root);
    assert.equal(record?.effect, "deny");
    const actions = record?.actions as Array<{ effect: string; target: string }>;
    assert.deepEqual(actions.map((action) => [action.target, action.effect]), [
      ["secret.txt", "deny"],
      ["safe.txt", "allow"],
    ]);
  });
});

test("blocks and audits a policy loading error", async () => {
  await withWorkspace("files: [\n", async ({ root }) => {
    const response = await handleCodexHook(hookEvent({ cwd: root }));
    assert.equal(response?.hookSpecificOutput?.permissionDecision, "deny");
    assert.match(response?.systemMessage ?? "", /could not load or evaluate/u);

    const [record] = await readAuditRecords(root);
    assert.equal(record?.event, "policy_error");
    assert.equal(record?.disposition, "blocked");
  });
});

test("blocks and audits when the workspace policy file is missing", async () => {
  await withWorkspace(undefined, async ({ root }) => {
    const response = await handleCodexHook(hookEvent({ cwd: root }));
    assert.equal(response?.hookSpecificOutput?.permissionDecision, "deny");

    const [record] = await readAuditRecords(root);
    assert.equal(record?.event, "policy_error");
    assert.equal(record?.disposition, "blocked");
  });
});

test("records unknown tools and leaves Codex permissions unchanged", async () => {
  await withWorkspace(undefined, async ({ root }) => {
    const response = await handleCodexHook(hookEvent({
      cwd: root,
      tool_name: "WebSearch",
      tool_input: { query: "hello" },
    }));
    assert.equal(response, undefined);

    const [record] = await readAuditRecords(root);
    assert.equal(record?.event, "unknown_tool");
    assert.equal(record?.disposition, "codex_permissions_unchanged");
  });
});

test("redacts command credentials in audit records", async () => {
  await withWorkspace("default_effect: allow\nfiles: {}\ncommands: {}\n", async ({ root }) => {
    await handleCodexHook(hookEvent({
      cwd: root,
      tool_input: { command: "deploy api_key=top-secret-value" },
    }));

    const [record] = await readAuditRecords(root);
    const serialized = JSON.stringify(record);
    assert.match(serialized, /api_key=\[REDACTED\]/u);
    assert.doesNotMatch(serialized, /top-secret-value/u);
  });
});

test("PostToolUse stores a response summary rather than raw output", async () => {
  await withWorkspace(undefined, async ({ root }) => {
    const response = "private output\nExit code: 5";
    const result = await handleCodexHook(hookEvent({
      cwd: root,
      hook_event_name: "PostToolUse",
      tool_response: response,
    }));
    assert.equal(result, undefined);

    const [record] = await readAuditRecords(root);
    assert.equal(record?.event, "tool_result");
    assert.equal(record?.sessionId, "test-session");
    assert.equal(record?.turnId, "test-turn");
    assert.equal(record?.toolUseId, "test-tool-use");
    assert.equal(record?.hookEventName, "PostToolUse");
    assert.equal(record?.toolName, "Bash");
    const summary = record?.response as Record<string, unknown>;
    assert.equal(summary.present, true);
    assert.equal(summary.exitCode, 5);
    assert.equal("private output" in summary, false);
    assert.equal(JSON.stringify(record).includes("private output"), false);
  });
});

test("PostToolUse marks a missing response as absent", async () => {
  await withWorkspace(undefined, async ({ root }) => {
    await handleCodexHook(hookEvent({
      cwd: root,
      hook_event_name: "PostToolUse",
    }));

    const [record] = await readAuditRecords(root);
    assert.equal(record?.event, "tool_result");
    assert.deepEqual(record?.response, { present: false });
  });
});
