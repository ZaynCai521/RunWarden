import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { isRecord } from "../hooks/types.js";

type Row = Record<string, unknown>;
const events = new Set([
  "policy_decision",
  "policy_error",
  "unknown_tool",
  "tool_result",
  "tool_failure",
  "approval_rejected",
]);
const text = (value: unknown) => (typeof value === "string" ? value : "");
const rows = (value: unknown) => (Array.isArray(value) ? value.filter(isRecord) : []);

function summarize(id: string, project: string, records: Row[]) {
  records.sort((a, b) => Date.parse(text(a.timestamp)) - Date.parse(text(b.timestamp)));
  const pre = records.find((r) =>
    ["policy_decision", "policy_error", "unknown_tool"].includes(text(r.event)),
  );
  const post = records
    .slice()
    .reverse()
    .find((r) => ["tool_failure", "tool_result", "approval_rejected"].includes(text(r.event)));
  const first = pre ?? records[0];
  const resolution = isRecord(first.resolution) ? first.resolution : {};
  const response = isRecord(post?.response) ? post.response : {};
  const blocked = pre?.disposition === "blocked";
  const decision =
    pre?.event === "policy_error"
      ? "error"
      : pre?.event === "unknown_tool"
        ? "unknown"
        : text(pre?.effect) || "unconfirmed";
  const result = blocked
    ? "blocked"
    : post?.event === "approval_rejected"
      ? "rejected"
      : post?.event === "tool_failure"
        ? "failed"
        : post
          ? "returned"
          : "unconfirmed";
  const agent = text(first.agent) || "unspecified";
  return {
    id,
    project,
    agent,
    session: JSON.stringify([project, agent, first.sessionId]),
    sessionId: text(first.sessionId),
    turnId: text(first.turnId),
    toolUseId: text(first.toolUseId),
    tool: text(first.toolName),
    time: Date.parse(text(first.timestamp)),
    last: Date.parse(text(records[records.length - 1].timestamp)),
    decision,
    result,
    approval: pre?.disposition === "approval_requested",
    actions: rows(first.actions ?? resolution.actions),
    rules: rows(first.matchedRules),
    reason: text(first.error ?? resolution.reason),
    usedDefault: first.usedDefault,
    response,
    records,
  };
}

export function parseAudit(project: string, content: string) {
  const groups = new Map<string, Row[]>();
  let skipped = 0;
  for (const line of content.split("\n")) {
    if (!line.trim()) continue;
    let row: unknown;
    try {
      row = JSON.parse(line);
    } catch {
      skipped++;
      continue;
    }
    if (
      !isRecord(row) ||
      row.schemaVersion !== 1 ||
      !events.has(text(row.event)) ||
      !text(row.sessionId) ||
      !text(row.toolUseId) ||
      !text(row.toolName) ||
      !Number.isFinite(Date.parse(text(row.timestamp)))
    ) {
      skipped++;
      continue;
    }
    const id = JSON.stringify([project, text(row.agent), row.sessionId, row.toolUseId]);
    const records = groups.get(id) ?? [];
    records.push(row);
    groups.set(id, records);
  }
  return { skipped, calls: Array.from(groups, ([id, records]) => summarize(id, project, records)) };
}

// Each writer file belongs to one workspace/session. Reparse changed files so a
// partial final line or a late rejection is reconciled on the next refresh.
export function auditReader(root: string) {
  const cache = new Map<string, { stamp: string; data: ReturnType<typeof parseAudit> }>();
  let revision = 0;
  return async () => {
    const seen = new Set<string>();
    const calls: ReturnType<typeof summarize>[] = [];
    let skipped = 0;
    const projects = await readdir(root, { withFileTypes: true }).catch((error) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    for (const project of projects) {
      if (!project.isDirectory() || !/^[a-f0-9]{24}$/.test(project.name)) continue;
      const dir = join(root, project.name);
      for (const file of await readdir(dir, { withFileTypes: true })) {
        if (!file.isFile() || !file.name.endsWith(".jsonl")) continue;
        const path = join(dir, file.name);
        seen.add(path);
        const info = await stat(path);
        const stamp = `${info.size}:${info.mtimeMs}:${info.ctimeMs}`;
        let entry = cache.get(path);
        if (entry?.stamp !== stamp) {
          entry = { stamp, data: parseAudit(project.name, await readFile(path, "utf8")) };
          cache.set(path, entry);
          revision++;
        }
        skipped += entry.data.skipped;
        for (const call of entry.data.calls) calls.push(call);
      }
    }
    for (const path of cache.keys()) {
      if (!seen.has(path)) {
        cache.delete(path);
        revision++;
      }
    }
    return { revision, skipped, calls: calls.sort((a, b) => b.time - a.time) };
  };
}
