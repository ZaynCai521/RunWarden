import { normalizePolicyTarget } from "../../../src/hooks/normalize.js";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import {
  resolveToolActions,
} from "../../../src/codex/hooks/normalize.js";
import type { HookEvent } from "../../../src/hooks/types.js";
import { hookEvent } from "./fixtures.js";

const workspaceRoot = resolve("/tmp/runwarden-workspace");
const sessionCwd = resolve(workspaceRoot, "nested");

function resolveEvent(toolName: string, toolInput: unknown): ReturnType<typeof resolveToolActions> {
  return resolveToolActions(
    hookEvent({ cwd: sessionCwd, tool_name: toolName, tool_input: toolInput }),
    sessionCwd,
  );
}

test("normalizes targets against the session cwd", () => {
  assert.equal(normalizePolicyTarget("src/file.ts", sessionCwd, sessionCwd), "src/file.ts");
  assert.equal(
    normalizePolicyTarget("../README.md", sessionCwd, sessionCwd),
    resolve(sessionCwd, "../README.md").replaceAll("\\", "/"),
  );
  assert.equal(
    normalizePolicyTarget(workspaceRoot, sessionCwd, sessionCwd),
    workspaceRoot.replaceAll("\\", "/"),
  );
});

test("extracts the Bash command as a command_run action", () => {
  assert.deepEqual(resolveEvent("Bash", { command: "sudo apt update" }), {
    kind: "known",
    actions: [{ actionType: "command_run", target: "sudo apt update" }],
  });
});

test("marks Bash input without a command string as unknown", () => {
  assert.deepEqual(resolveEvent("Bash", { command: 42 }), {
    kind: "unknown",
    reason: "Bash input did not contain a command string.",
  });
});

test("maps apply_patch add, update, and delete operations to file actions", () => {
  const command = [
    "*** Begin Patch",
    "*** Add File: src/new.ts",
    "+export const added = true;",
    "*** Update File: src/existing.ts",
    "@@",
    "-old",
    "+new",
    "*** Delete File: src/removed.ts",
    "*** End Patch",
  ].join("\n");

  assert.deepEqual(resolveEvent("apply_patch", { command }), {
    kind: "known",
    actions: [
      { actionType: "file_write", target: "src/new.ts" },
      { actionType: "file_write", target: "src/existing.ts" },
      { actionType: "file_delete", target: "src/removed.ts" },
    ],
  });
});

test("maps an apply_patch move to deleting the old path and writing the new path", () => {
  const command = [
    "*** Begin Patch",
    "*** Update File: src/old.ts",
    "*** Move to: src/new.ts",
    "*** End Patch",
  ].join("\n");

  assert.deepEqual(resolveEvent("apply_patch", { command }), {
    kind: "known",
    actions: [
      { actionType: "file_delete", target: "src/old.ts" },
      { actionType: "file_write", target: "src/new.ts" },
    ],
  });
});

test("marks malformed or unrecognized apply_patch input as unknown", () => {
  assert.equal(resolveEvent("apply_patch", { command: "not a patch" }).kind, "unknown");
  assert.equal(resolveEvent("apply_patch", {}).kind, "unknown");
});

test("maps every documented MCP read and write tool suffix", () => {
  const readTools = [
    "read_file",
    "read_text_file",
    "read_media_file",
    "get_file_info",
    "list_directory",
    "list_directory_with_sizes",
    "directory_tree",
    "search_files",
  ];
  const writeTools = ["write_file", "edit_file", "append_file", "create_file", "create_directory"];

  for (const suffix of readTools) {
    assert.deepEqual(resolveEvent(`mcp__filesystem__${suffix}`, { path: "docs/file.txt" }), {
      kind: "known",
      actions: [{ actionType: "file_read", target: "docs/file.txt" }],
    }, suffix);
  }
  for (const suffix of writeTools) {
    assert.deepEqual(resolveEvent(`mcp__filesystem__${suffix}`, { path: "docs/file.txt" }), {
      kind: "known",
      actions: [{ actionType: "file_write", target: "docs/file.txt" }],
    }, suffix);
  }
  assert.deepEqual(resolveEvent("mcp__filesystem__delete_file", { file_path: "docs/file.txt" }), {
    kind: "known",
    actions: [{ actionType: "file_delete", target: "docs/file.txt" }],
  });
});

test("maps multiple-file reads, copies, and moves to their constituent actions", () => {
  assert.deepEqual(resolveEvent("mcp__filesystem__read_multiple_files", { paths: ["a.txt", "b.txt"] }), {
    kind: "known",
    actions: [
      { actionType: "file_read", target: "a.txt" },
      { actionType: "file_read", target: "b.txt" },
    ],
  });
  assert.deepEqual(resolveEvent("mcp__filesystem__copy_file", {
    source_path: "source.txt",
    destination_path: "copy.txt",
  }), {
    kind: "known",
    actions: [
      { actionType: "file_read", target: "source.txt" },
      { actionType: "file_write", target: "copy.txt" },
    ],
  });
  assert.deepEqual(resolveEvent("mcp__filesystem__move_file", {
    source: "source.txt",
    destination: "moved.txt",
  }), {
    kind: "known",
    actions: [
      { actionType: "file_delete", target: "source.txt" },
      { actionType: "file_write", target: "moved.txt" },
    ],
  });
});

test("marks malformed and unsupported MCP tools as unknown", () => {
  assert.equal(resolveEvent("mcp__filesystem__read_multiple_files", { paths: [] }).kind, "unknown");
  assert.equal(resolveEvent("mcp__filesystem__move_file", { source: "a" }).kind, "unknown");
  assert.equal(resolveEvent("mcp__filesystem__write_file", {}).kind, "unknown");
  assert.equal(resolveEvent("mcp__filesystem__run_command", { path: "a" }).kind, "unknown");
  assert.equal(resolveEvent("WebSearch", {}).kind, "unknown");
});

test("handles non-object MCP input as unknown", () => {
  const event: HookEvent = hookEvent({
    cwd: workspaceRoot,
    tool_name: "mcp__filesystem__read_file",
    tool_input: null,
  });
  assert.equal(resolveToolActions(event, workspaceRoot).kind, "unknown");
});
