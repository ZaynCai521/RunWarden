import assert from "node:assert/strict";
import test from "node:test";
import { parseCodexHookEvent } from "../../../src/codex/hooks/types.js";

const validEvent = {
  hook_event_name: "PreToolUse",
  cwd: "/workspace",
  session_id: "session-1",
  turn_id: "turn-1",
  tool_name: "Bash",
  tool_use_id: "tool-use-1",
  tool_input: { command: "echo hello" },
};

test("parses a valid Codex hook event without changing its fields", () => {
  assert.deepEqual(parseCodexHookEvent(validEvent), validEvent);
});

test("rejects non-object hook input", () => {
  for (const value of [null, [], "event"]) {
    assert.throws(() => parseCodexHookEvent(value), /must be a JSON object/);
  }
});

test("rejects each missing required string field", () => {
  for (const field of ["hook_event_name", "cwd", "session_id", "tool_name", "tool_use_id"]) {
    const event: Record<string, unknown> = { ...validEvent };
    delete event[field];
    assert.throws(() => parseCodexHookEvent(event), new RegExp(`field ${field} must be a non-empty string`));
  }
});

test("rejects empty and non-string required fields", () => {
  for (const field of ["hook_event_name", "cwd", "session_id", "tool_name", "tool_use_id"]) {
    for (const invalidValue of ["", 42, null]) {
      assert.throws(
        () => parseCodexHookEvent({ ...validEvent, [field]: invalidValue }),
        new RegExp(`field ${field} must be a non-empty string`),
      );
    }
  }
});

test("allows turn_id to be absent but rejects a non-string turn_id", () => {
  const { turn_id: _turnId, ...withoutTurnId } = validEvent;
  assert.deepEqual(parseCodexHookEvent(withoutTurnId), withoutTurnId);
  assert.throws(
    () => parseCodexHookEvent({ ...validEvent, turn_id: 17 }),
    /field turn_id must be a string when present/,
  );
});
