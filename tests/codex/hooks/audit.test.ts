import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import {
  appendAuditRecord,
  auditFilePath,
  redactSensitiveText,
  safeAuditTarget,
  summarizeToolResponse,
} from "../../../src/codex/hooks/audit.js";
import { withWorkspace } from "./fixtures.js";

test("redacts common credential forms", () => {
  const result = redactSensitiveText(
    "api_key=key-value Bearer abc.def https://user:password@example.com/path",
  );

  assert.match(result, /api_key=\[REDACTED\]/u);
  assert.match(result, /Bearer \[REDACTED\]/u);
  assert.match(result, /https:\/\/\[REDACTED\]@example\.com/u);
  assert.doesNotMatch(result, /key-value|abc\.def|user:password/u);
});

test("truncates long audit targets after redacting", () => {
  const result = safeAuditTarget(`token=${"x".repeat(600)}`);
  assert.match(result, /token=\[REDACTED\]/u);

  const longTarget = safeAuditTarget("x".repeat(700));
  assert.ok(longTarget.endsWith("…[truncated]"));
  assert.equal(longTarget.length, 500 + "…[truncated]".length);
});

test("summarizes absent and present tool responses without storing their content", () => {
  assert.deepEqual(summarizeToolResponse(undefined), { present: false });

  const response = "private output\nExit code: 7";
  const summary = summarizeToolResponse(response);
  assert.deepEqual(summary, {
    present: true,
    type: "string",
    byteLength: Buffer.byteLength(response, "utf8"),
    sha256: createHash("sha256").update(response).digest("hex"),
    exitCode: 7,
  });
  assert.equal("private output" in summary, false);
});

test("extracts structured response status and exit-code aliases", () => {
  const response = { exit_code: 3, status: "failed", output: "private" };
  const serializedResponse = JSON.stringify(response);
  assert.deepEqual(summarizeToolResponse(response), {
    present: true,
    type: "object",
    byteLength: Buffer.byteLength(serializedResponse, "utf8"),
    sha256: createHash("sha256").update(serializedResponse).digest("hex"),
    exitCode: 3,
    status: "failed",
  });

  assert.equal(summarizeToolResponse({ exitCode: 8 }).exitCode, 8);
});

test("appends JSONL audit records with schema and restrictive file permissions", async () => {
  await withWorkspace(undefined, async ({ root }) => {
    const record = {
      event: "tool_result",
      sessionId: "test-session",
      toolUseId: "tool-use-1",
      hookEventName: "PostToolUse",
      toolName: "Bash",
    };
    await appendAuditRecord(root, record);
    await appendAuditRecord(root, { ...record, toolUseId: "tool-use-2" });

    const path = auditFilePath(root, record.sessionId);
    const lines = (await readFile(path, "utf8")).trimEnd().split("\n");
    assert.equal(lines.length, 2);
    const parsed = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    assert.equal(parsed[0]?.schemaVersion, 1);
    assert.equal(typeof parsed[0]?.timestamp, "string");
    assert.equal(parsed[1]?.toolUseId, "tool-use-2");
    if (process.platform !== "win32") {
      assert.equal((await stat(path)).mode & 0o777, 0o600);
    }
  });
});
