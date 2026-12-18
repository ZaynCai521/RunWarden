import { eagerMcpToolName, fileAction, resolveMcpFileTool, type ToolActionResolution } from "../hooks/normalize.js";
import { isRecord, parseHookEvent, type HookEvent } from "../hooks/types.js";

export function parseAntigravityEvent(raw: unknown): HookEvent {
  if (!isRecord(raw) || !isRecord(raw.toolCall)) throw new Error("Missing toolCall.");
  return parseHookEvent({
    hook_event_name: raw.hookEventName,
    session_id: raw.conversationId,
    cwd: raw.cwd,
    tool_name: raw.toolCall.name,
    tool_use_id: raw.toolCall.id,
    tool_input: raw.toolCall.args,
    tool_response: raw.result,
    error: raw.error,
  });
}

export function resolveToolActions(event: HookEvent, cwd: string): ToolActionResolution {
  const { tool_name: name, tool_input: args } = event;
  if (name === "run_command") {
    if (!isRecord(args) || typeof args.CommandLine !== "string" || !args.CommandLine) {
      throw new Error("run_command requires CommandLine.");
    }
    return { kind: "known", actions: [{ actionType: "command_run", target: args.CommandLine }] };
  }
  if (["read_file", "write_file", "edit_file"].includes(name)) {
    if (!isRecord(args) || typeof args.Path !== "string" || !args.Path) {
      throw new Error(`${name} requires Path.`);
    }
    return {
      kind: "known",
      actions: [fileAction(name === "read_file" ? "file_read" : "file_write", args.Path, event.cwd, cwd)],
    };
  }
  if (name === "call_mcp_tool" && isRecord(args) && typeof args.ToolName === "string") {
    return resolveMcpFileTool({ ...event, tool_input: args.Arguments }, cwd, args.ToolName);
  }
  if (name.startsWith("mcp_")) {
    return resolveMcpFileTool(event, cwd, eagerMcpToolName(name));
  }
  return { kind: "unknown", reason: "Tool is outside the RunWarden adapter map." };
}
