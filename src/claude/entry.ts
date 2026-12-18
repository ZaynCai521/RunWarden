import { runEntry } from "../hooks/entry.js";
import { fileAction, resolveBash, resolveMcpFileTool } from "../hooks/normalize.js";
import { denyResponse, handleHook, type HookAdapter } from "../hooks/run.js";
import { isRecord, parseHookEvent } from "../hooks/types.js";
import { reconcileRejections } from "./rejections.js";

const adapter: HookAdapter = {
  agent: "claude",
  supportsFailureEvent: true,
  resolveToolActions(event, cwd) {
    const { tool_name: name, tool_input: input } = event;
    if (name === "Bash") return resolveBash(event);
    if (name.startsWith("mcp__")) return resolveMcpFileTool(event, cwd);
    if (["Read", "Write", "Edit", "NotebookEdit"].includes(name)) {
      const field = name === "NotebookEdit" ? "notebook_path" : "file_path";
      const path = isRecord(input) ? input[field] : undefined;
      if (typeof path !== "string" || !path) throw new Error(`${name} requires ${field}.`);
      return {
        kind: "known",
        actions: [fileAction(name === "Read" ? "file_read" : "file_write", path, event.cwd, cwd)],
      };
    }
    return { kind: "unknown", reason: "Tool is outside the RunWarden adapter map." };
  },
  requestsApproval: true,
  deny: denyResponse,
  warn: (systemMessage) => ({ systemMessage }),
  review(pattern) {
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: pattern
          ? `RunWarden requests review for rule: ${pattern}`
          : "RunWarden policy requests review.",
      },
    };
  },
};

void runEntry(async (raw) => {
  if (isRecord(raw) && (raw.hook_event_name === "UserPromptSubmit" ||
      raw.hook_event_name === "Stop" || raw.hook_event_name === "SessionEnd")) {
    await reconcileRejections(raw, raw.hook_event_name);
    return undefined;
  }
  return handleHook(parseHookEvent(raw), adapter);
});
