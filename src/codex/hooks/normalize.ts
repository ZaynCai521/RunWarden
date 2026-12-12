import { isAbsolute, relative, resolve, sep } from "node:path";
import type { ActionType, PolicyAction } from "../../policy/types.js";
import { isRecord, type CodexHookEvent } from "./types.js";

export type ToolActionResolution =
  | { readonly kind: "known"; readonly actions: readonly PolicyAction[] }
  | { readonly kind: "unknown"; readonly reason: string };

interface PatchFile {
  readonly operation: "add" | "update" | "delete";
  readonly path: string;
  moveTo?: string;
}

const MCP_READ_TOOLS = new Set([
  "read_file",
  "read_text_file",
  "read_media_file",
  "read_multiple_files",
  "get_file_info",
  "list_directory",
  "list_directory_with_sizes",
  "directory_tree",
  "search_files",
]);

const MCP_WRITE_TOOLS = new Set([
  "write_file",
  "edit_file",
  "append_file",
  "create_file",
  "create_directory",
]);

function toPosixPath(value: string): string {
  return value.replaceAll("\\", "/");
}

export function normalizePolicyTarget(target: string, cwd: string, workspaceRoot: string): string {
  const absoluteTarget = resolve(cwd, target);
  const relativeTarget = relative(workspaceRoot, absoluteTarget);

  if (relativeTarget === "") {
    return ".";
  }

  if (
    relativeTarget === ".." ||
    relativeTarget.startsWith(`..${sep}`) ||
    isAbsolute(relativeTarget)
  ) {
    return toPosixPath(absoluteTarget);
  }

  return toPosixPath(relativeTarget);
}

function fileAction(
  actionType: Extract<ActionType, "file_read" | "file_write" | "file_delete">,
  target: string,
  cwd: string,
  workspaceRoot: string,
): PolicyAction {
  return { actionType, target: normalizePolicyTarget(target, cwd, workspaceRoot) };
}

function getString(record: Record<string, unknown>, ...fields: string[]): string | undefined {
  for (const field of fields) {
    const value = record[field];
    if (typeof value === "string" && value.length > 0) {
      return value;
    }
  }
  return undefined;
}

function resolveBash(event: CodexHookEvent): ToolActionResolution {
  if (!isRecord(event.tool_input) || typeof event.tool_input.command !== "string") {
    return { kind: "unknown", reason: "Bash input did not contain a command string." };
  }

  return {
    kind: "known",
    actions: [{ actionType: "command_run", target: event.tool_input.command }],
  };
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

function resolveApplyPatch(event: CodexHookEvent, workspaceRoot: string): ToolActionResolution {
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
      actions.push(fileAction("file_write", file.path, event.cwd, workspaceRoot));
    } else if (file.operation === "delete") {
      actions.push(fileAction("file_delete", file.path, event.cwd, workspaceRoot));
    } else if (file.moveTo !== undefined) {
      actions.push(fileAction("file_delete", file.path, event.cwd, workspaceRoot));
      actions.push(fileAction("file_write", file.moveTo, event.cwd, workspaceRoot));
    } else {
      actions.push(fileAction("file_write", file.path, event.cwd, workspaceRoot));
    }
  }

  return { kind: "known", actions };
}

function resolveMcpFileTool(event: CodexHookEvent, workspaceRoot: string): ToolActionResolution {
  const separator = event.tool_name.lastIndexOf("__");
  const toolSuffix = separator < 0 ? "" : event.tool_name.slice(separator + 2);

  if (!isRecord(event.tool_input)) {
    return { kind: "unknown", reason: "MCP tool input must be an object." };
  }

  if (toolSuffix === "read_multiple_files") {
    const paths = event.tool_input.paths;
    if (!Array.isArray(paths) || paths.length === 0 || !paths.every((value) => typeof value === "string")) {
      return { kind: "unknown", reason: "read_multiple_files requires a paths string array." };
    }
    return {
      kind: "known",
      actions: paths.map((path) => fileAction("file_read", path as string, event.cwd, workspaceRoot)),
    };
  }

  if (toolSuffix === "move_file") {
    const source = getString(event.tool_input, "source", "source_path");
    const destination = getString(event.tool_input, "destination", "destination_path");
    if (source === undefined || destination === undefined) {
      return { kind: "unknown", reason: "move_file requires source and destination paths." };
    }
    return {
      kind: "known",
      actions: [
        fileAction("file_delete", source, event.cwd, workspaceRoot),
        fileAction("file_write", destination, event.cwd, workspaceRoot),
      ],
    };
  }

  if (toolSuffix === "copy_file") {
    const source = getString(event.tool_input, "source", "source_path");
    const destination = getString(event.tool_input, "destination", "destination_path");
    if (source === undefined || destination === undefined) {
      return { kind: "unknown", reason: "copy_file requires source and destination paths." };
    }
    return {
      kind: "known",
      actions: [
        fileAction("file_read", source, event.cwd, workspaceRoot),
        fileAction("file_write", destination, event.cwd, workspaceRoot),
      ],
    };
  }

  const target = getString(event.tool_input, "path", "file_path");
  if (target === undefined) {
    return { kind: "unknown", reason: `MCP tool ${toolSuffix || event.tool_name} has no recognized path field.` };
  }

  if (MCP_READ_TOOLS.has(toolSuffix)) {
    return {
      kind: "known",
      actions: [fileAction("file_read", target, event.cwd, workspaceRoot)],
    };
  }
  if (MCP_WRITE_TOOLS.has(toolSuffix)) {
    return {
      kind: "known",
      actions: [fileAction("file_write", target, event.cwd, workspaceRoot)],
    };
  }
  if (toolSuffix === "delete_file") {
    return {
      kind: "known",
      actions: [fileAction("file_delete", target, event.cwd, workspaceRoot)],
    };
  }

  return { kind: "unknown", reason: `MCP tool ${toolSuffix || event.tool_name} is not in the file-tool map.` };
}

export function resolveToolActions(
  event: CodexHookEvent,
  workspaceRoot: string,
): ToolActionResolution {
  try {
    if (event.tool_name === "Bash") {
      return resolveBash(event);
    }
    if (event.tool_name === "apply_patch") {
      return resolveApplyPatch(event, workspaceRoot);
    }
    if (event.tool_name.startsWith("mcp__")) {
      return resolveMcpFileTool(event, workspaceRoot);
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { kind: "unknown", reason: `Unable to normalize tool input: ${detail}` };
  }

  return { kind: "unknown", reason: "Tool is outside the RunWarden adapter map." };
}
