import assert from "node:assert/strict";
import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseAudit } from "../src/dashboard/reader.js";
import { startDashboard } from "../src/dashboard/server.js";

const project = "a".repeat(24);
function row(fields: Record<string, unknown>) {
  return JSON.stringify({
    schemaVersion: 1,
    timestamp: "2026-01-01T00:00:00Z",
    agent: "claude",
    sessionId: "s",
    toolName: "Bash",
    toolUseId: "t",
    event: "policy_decision",
    effect: "ask",
    disposition: "approval_requested",
    ...fields,
  });
}

test("groups calls by workspace, agent, session and tool ID and retains raw evidence", () => {
  const actions = [
    { actionType: "file_read", target: "a" },
    { actionType: "file_write", target: "b" },
  ];
  const { calls, skipped } = parseAudit(
    project,
    [
      row({ event: "tool_result", timestamp: "2026-01-01T00:00:02Z", response: { exitCode: 7 } }),
      row({ actions }),
      row({ actions }),
      row({ agent: "codex" }),
      row({ sessionId: "other" }),
      row({ toolUseId: "other" }),
      row({ schemaVersion: 2 }),
      "{",
    ].join("\n"),
  );
  assert.equal(skipped, 2);
  assert.equal(calls.length, 4);
  assert.equal(calls[0].records.length, 3);
  assert.deepEqual(calls[0].actions, actions);
  assert.equal(calls[0].result, "returned");
  assert.equal(calls[0].response.exitCode, 7);
  assert.equal(calls[0].last - calls[0].time, 2000);
  assert.equal(calls[1].result, "unconfirmed");
  assert.notEqual(calls[0].id, parseAudit("other", row({})).calls[0].id);
});

test("distinguishes policy errors, unknown tools, denials and failures", () => {
  const { calls } = parseAudit(
    project,
    [
      row({ event: "policy_error", disposition: "blocked" }),
      row({ toolUseId: "u", event: "unknown_tool", effectiveEffect: "allow", disposition: "unchanged" }),
      row({ toolUseId: "u", event: "tool_failure" }),
      row({ toolUseId: "d", effect: "deny", disposition: "blocked" }),
      row({ toolUseId: "orphan", event: "tool_result" }),
    ].join("\n"),
  );
  assert.deepEqual(
    calls.map((c) => [c.decision, c.result]),
    [
      ["error", "blocked"],
      ["unknown", "failed"],
      ["deny", "blocked"],
      ["unconfirmed", "returned"],
    ],
  );
});

test("serves only local authenticated audit data and reconciles partial appends", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "rw-audit-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { url, server } = await startDashboard(root);
  t.after(() => {
    server.close();
  });
  const { origin, hash } = new URL(url);
  const api = origin + "/api/audit";
  const headers = { authorization: "Bearer " + hash.slice(1) };
  assert.equal((await fetch(url)).status, 200);
  assert.equal((await fetch(origin + "/app.js")).status, 200);
  assert.equal((await fetch(origin + "/package.json")).status, 404);
  assert.equal((await fetch(api)).status, 403);
  assert.equal((await fetch(api, { headers: { ...headers, origin: "https://example.org" } })).status, 403);
  assert.equal((await fetch(api, { headers, method: "POST" })).status, 403);
  assert.deepEqual((await (await fetch(api, { headers })).json()).calls, []);
  const path = join(root, project, "s.jsonl");
  await mkdir(join(root, project));
  const rejection = row({ event: "approval_rejected", disposition: "user_rejected" });
  await writeFile(path, row({}) + "\n" + rejection.slice(0, 10));
  const response = await fetch(api, { headers });
  const data = await response.json();
  assert.equal(data.skipped, 1);
  assert.equal(data.calls[0].approval, true);
  assert.equal(data.calls[0].result, "unconfirmed");
  const conditional = { headers: { ...headers, "If-None-Match": response.headers.get("etag")! } };
  assert.equal((await fetch(api, conditional)).status, 304);
  await appendFile(path, rejection.slice(10) + "\n");
  const updated = await (await fetch(api, conditional)).json();
  assert.equal(updated.calls[0].result, "rejected");
  assert.equal(updated.skipped, 0);
  await rm(path);
  assert.deepEqual((await (await fetch(api, conditional)).json()).calls, []);
});
