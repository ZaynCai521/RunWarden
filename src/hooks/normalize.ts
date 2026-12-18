import { isAbsolute, relative, resolve, sep } from "node:path";
import type { ActionType, PolicyAction } from "../policy/types.js";
import { isRecord, type HookEvent } from "./types.js";

export type ToolActionResolution =
  | { readonly kind: "known"; readonly actions: readonly PolicyAction[] }
  | { readonly kind: "unknown"; readonly reason: string };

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

export function normalizePolicyTarget(target: string, cwd: string, pathBase: string): string {
  const absoluteTarget = resolve(cwd, target);
  const relativeTarget = relative(pathBase, absoluteTarget);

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

export function fileAction(
  actionType: Extract<ActionType, "file_read" | "file_write" | "file_delete">,
  target: string,
  cwd: string,
  pathBase: string,
): PolicyAction {
  return { actionType, target: normalizePolicyTarget(target, cwd, pathBase) };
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

export function resolveBash(event: HookEvent): ToolActionResolution {
  if (!isRecord(event.tool_input) || typeof event.tool_input.command !== "string") {
    return { kind: "unknown", reason: "Bash input did not contain a command string." };
  }

  return {
    kind: "known",
    actions: [{ actionType: "command_run", target: event.tool_input.command }],
  };
}

export function resolveMcpFileTool(event: HookEvent, pathBase: string, name?: string): ToolActionResolution {
  const separator = event.tool_name.lastIndexOf("__");
  const toolSuffix = name ?? (separator < 0 ? "" : event.tool_name.slice(separator + 2));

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
      actions: paths.map((path) => fileAction("file_read", path as string, event.cwd, pathBase)),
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
        fileAction("file_delete", source, event.cwd, pathBase),
        fileAction("file_write", destination, event.cwd, pathBase),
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
        fileAction("file_read", source, event.cwd, pathBase),
        fileAction("file_write", destination, event.cwd, pathBase),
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
      actions: [fileAction("file_read", target, event.cwd, pathBase)],
    };
  }
  if (MCP_WRITE_TOOLS.has(toolSuffix)) {
    return {
      kind: "known",
      actions: [fileAction("file_write", target, event.cwd, pathBase)],
    };
  }
  if (toolSuffix === "delete_file") {
    return {
      kind: "known",
      actions: [fileAction("file_delete", target, event.cwd, pathBase)],
    };
  }

  return { kind: "unknown", reason: `MCP tool ${toolSuffix || event.tool_name} is not in the file-tool map.` };
}

// Both the server and tool name may contain underscores.
export function eagerMcpToolName(name: string): string {
  const tools = [...MCP_READ_TOOLS, ...MCP_WRITE_TOOLS, "move_file", "copy_file", "delete_file"];
  return tools.find((tool) => name.endsWith(`_${tool}`)) ?? "";
}
