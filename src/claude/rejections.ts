import { open } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { appendAuditRecord, auditFilePath } from "../audit/log.js";
import { isRecord } from "../hooks/types.js";

async function* records(path: string) {
  const file = await open(path, "r").catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  if (!file) return;
  try {
    for await (const line of file.readLines()) {
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        // A concurrent append can leave a partial final line until the next hook.
        continue;
      }
      if (isRecord(value)) yield value;
    }
  } finally {
    await file.close();
  }
}

// A rejected permission dialog has no PostToolUse event. Only trust an explicit
// denial on a matching Claude tool result, never free text or a missing result.
export async function reconcileRejections(raw: Record<string, unknown>, hookEventName: string) {
  const { session_id: sessionId, cwd, transcript_path: transcript } = raw;
  if (typeof sessionId !== "string" || !sessionId || typeof cwd !== "string" ||
      typeof transcript !== "string" || !isAbsolute(transcript)) return;

  const pending = new Map<string, string>();
  for await (const row of records(auditFilePath(cwd, sessionId))) {
    if (row.agent !== "claude" || row.sessionId !== sessionId || typeof row.toolUseId !== "string") continue;
    if (row.event === "policy_decision" && row.disposition === "approval_requested" &&
        typeof row.toolName === "string") {
      pending.set(row.toolUseId, row.toolName);
    } else {
      pending.delete(row.toolUseId);
    }
  }
  if (!pending.size) return;

  for await (const row of records(transcript)) {
    if ((row.sessionId ?? row.session_id) !== sessionId || row.type !== "user" ||
        row.toolDenialKind !== "user-rejected" || row.toolDenialBeforeRun !== true ||
        !isRecord(row.message) || !Array.isArray(row.message.content)) continue;
    for (const block of row.message.content) {
      if (!isRecord(block) || block.type !== "tool_result" || block.is_error !== true ||
          typeof block.tool_use_id !== "string") continue;
      const toolUseId = block.tool_use_id;
      const toolName = pending.get(toolUseId);
      if (!toolName) continue;
      await appendAuditRecord(cwd, {
        agent: "claude", event: "approval_rejected", disposition: "user_rejected",
        sessionId, toolUseId, toolName, hookEventName,
      });
      pending.delete(toolUseId);
    }
    if (!pending.size) break;
  }
}
