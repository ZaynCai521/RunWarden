import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditFilePath } from "../../../src/codex/hooks/audit.js";
import type { CodexHookEvent } from "../../../src/codex/hooks/types.js";

export interface WorkspaceFixture {
  readonly root: string;
  readonly stateDirectory: string;
  readonly codexHome: string;
}

export async function withWorkspace<T>(
  policySource: string | undefined,
  run: (fixture: WorkspaceFixture) => Promise<T>,
): Promise<T> {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "runwarden-codex-test-"));
  const root = join(temporaryDirectory, "workspace");
  const stateDirectory = join(temporaryDirectory, "state");
  const codexHome = join(temporaryDirectory, "codex-home");
  const previousXdgStateHome = process.env.XDG_STATE_HOME;
  const previousLocalAppData = process.env.LOCALAPPDATA;
  const previousCodexHome = process.env.CODEX_HOME;
  process.env.XDG_STATE_HOME = stateDirectory;
  process.env.LOCALAPPDATA = stateDirectory;
  process.env.CODEX_HOME = codexHome;

  try {
    await mkdir(root, { recursive: true });

    if (policySource !== undefined) {
      const policyDirectory = join(codexHome, "runwarden");
      await mkdir(policyDirectory, { recursive: true });
      await writeFile(join(policyDirectory, "policy.yaml"), policySource, "utf8");
    }

    return await run({ root, stateDirectory, codexHome });
  } finally {
    if (previousXdgStateHome === undefined) {
      delete process.env.XDG_STATE_HOME;
    } else {
      process.env.XDG_STATE_HOME = previousXdgStateHome;
    }
    if (previousLocalAppData === undefined) {
      delete process.env.LOCALAPPDATA;
    } else {
      process.env.LOCALAPPDATA = previousLocalAppData;
    }
    if (previousCodexHome === undefined) {
      delete process.env.CODEX_HOME;
    } else {
      process.env.CODEX_HOME = previousCodexHome;
    }
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

export function hookEvent(overrides: Partial<CodexHookEvent> = {}): CodexHookEvent {
  return {
    hook_event_name: "PreToolUse",
    cwd: "/workspace",
    session_id: "test-session",
    turn_id: "test-turn",
    tool_name: "Bash",
    tool_use_id: "test-tool-use",
    tool_input: { command: "echo hello" },
    ...overrides,
  };
}

export async function readAuditRecords(
  workspaceRoot: string,
  sessionId = "test-session",
): Promise<Record<string, unknown>[]> {
  const source = await readFile(auditFilePath(workspaceRoot, sessionId), "utf8");
  return source
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}
