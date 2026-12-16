import type { PolicyAction } from "../../policy/types.js";
import { isRecord, type HookEvent } from "../../hooks/types.js";
import { fileAction, resolveBash, resolveMcpFileTool, type ToolActionResolution } from "../../hooks/normalize.js";

interface PatchFile {
  readonly operation: "add" | "update" | "delete";
  readonly path: string;
  moveTo?: string;
}

function parseApplyPatch(command: string): PatchFile[] | undefined {
  if (!command.startsWith("*** Begin Patch") || !command.trimEnd().endsWith("*** End Patch")) {
    return undefined;
  }

  const files: PatchFile[] = [];
  let current: PatchFile | undefined;

  for (const line of command.split(/\r?\n/u)) {
    const fileHeader = /^\*\*\* (Add|Update|Delete) File: (.+)$/u.exec(line);
    if (fileHeader !== null) {
      const operation = fileHeader[1]!.toLowerCase() as PatchFile["operation"];
      current = { operation, path: fileHeader[2]! };
      files.push(current);
      continue;
    }

    const moveHeader = /^\*\*\* Move to: (.+)$/u.exec(line);
    if (moveHeader !== null && current?.operation === "update") {
      current.moveTo = moveHeader[1]!;
    }
  }

  return files.length === 0 ? undefined : files;
}

function resolveApplyPatch(event: HookEvent, pathBase: string): ToolActionResolution {
  if (!isRecord(event.tool_input) || typeof event.tool_input.command !== "string") {
    return { kind: "unknown", reason: "apply_patch input did not contain a patch command." };
  }

  const files = parseApplyPatch(event.tool_input.command);
  if (files === undefined) {
    return { kind: "unknown", reason: "apply_patch input did not contain recognized file headers." };
  }

  const actions: PolicyAction[] = [];
  for (const file of files) {
    if (file.operation === "add") {
      actions.push(fileAction("file_write", file.path, event.cwd, pathBase));
    } else if (file.operation === "delete") {
      actions.push(fileAction("file_delete", file.path, event.cwd, pathBase));
    } else if (file.moveTo !== undefined) {
      actions.push(fileAction("file_delete", file.path, event.cwd, pathBase));
      actions.push(fileAction("file_write", file.moveTo, event.cwd, pathBase));
    } else {
      actions.push(fileAction("file_write", file.path, event.cwd, pathBase));
    }
  }

  return { kind: "known", actions };
}

export function resolveToolActions(
  event: HookEvent,
  pathBase: string,
): ToolActionResolution {
  try {
    if (event.tool_name === "Bash") {
      return resolveBash(event);
    }
    if (event.tool_name === "apply_patch") {
      return resolveApplyPatch(event, pathBase);
    }
    if (event.tool_name.startsWith("mcp__")) {
      return resolveMcpFileTool(event, pathBase);
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { kind: "unknown", reason: `Unable to normalize tool input: ${detail}` };
  }

  return { kind: "unknown", reason: "Tool is outside the RunWarden adapter map." };
}
