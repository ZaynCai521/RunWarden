import { appendFile, chmod, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";

const MAX_LOGGED_TARGET_LENGTH = 500;

export interface AuditRecord {
  readonly event: string;
  readonly sessionId: string;
  readonly turnId?: string;
  readonly toolUseId: string;
  readonly hookEventName: string;
  readonly toolName: string;
  readonly [key: string]: unknown;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function stateDirectory(): string {
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA;
    return localAppData !== undefined && isAbsolute(localAppData)
      ? localAppData
      : join(homedir(), "AppData", "Local");
  }
  const xdgStateHome = process.env.XDG_STATE_HOME;
  return xdgStateHome !== undefined && isAbsolute(xdgStateHome)
    ? xdgStateHome
    : join(homedir(), ".local", "state");
}

export function workspaceIdFor(workspaceRoot: string): string {
  const normalizedRoot = resolve(workspaceRoot).replaceAll("\\", "/");
  return sha256(normalizedRoot).slice(0, 24);
}

export function auditDirectory(): string {
  return process.platform === "win32"
    ? join(stateDirectory(), "RunWarden", "audit")
    : join(stateDirectory(), "runwarden", "audit");
}

export function auditFilePath(workspaceRoot: string, sessionId: string): string {
  const sessionLabel = sessionId.replace(/[^A-Za-z0-9._-]/gu, "_").slice(0, 64) || "session";
  const sessionIdHash = sha256(sessionId).slice(0, 12);
  return join(auditDirectory(), workspaceIdFor(workspaceRoot), `${sessionLabel}-${sessionIdHash}.jsonl`);
}

export function redactSensitiveText(value: string): string {
  return value
    .replace(/(\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|password|passwd|secret|token)\b\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,;]+)/giu, "$1[REDACTED]")
    .replace(/(\bBearer\s+)[A-Za-z0-9._~+/-]+=*/giu, "$1[REDACTED]")
    .replace(/(https?:\/\/)[^/@\s:]+:[^/@\s]+@/giu, "$1[REDACTED]@");
}

export function safeAuditTarget(value: string): string {
  const redacted = redactSensitiveText(value);
  return redacted.length > MAX_LOGGED_TARGET_LENGTH
    ? `${redacted.slice(0, MAX_LOGGED_TARGET_LENGTH)}…[truncated]`
    : redacted;
}

export function summarizeToolResponse(value: unknown): Record<string, unknown> {
  if (value === undefined) {
    return { present: false };
  }

  let serialized: string;
  try {
    serialized = typeof value === "string" ? value : JSON.stringify(value) ?? String(value);
  } catch {
    serialized = String(value);
  }

  const summary: Record<string, unknown> = {
    present: true,
    type: value === null ? "null" : Array.isArray(value) ? "array" : typeof value,
    byteLength: Buffer.byteLength(serialized, "utf8"),
    sha256: sha256(serialized),
  };

  if (typeof value === "string") {
    const exitCode = /(?:^|\n)(?:Exit code|Process exited with code):\s*(-?\d+)(?:\s|$)/u.exec(value);
    if (exitCode !== null) {
      summary.exitCode = Number(exitCode[1]);
    }
  } else if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    const exitCode = record.exitCode ?? record.exit_code;
    if (typeof exitCode === "number") {
      summary.exitCode = exitCode;
    }
    const status = record.status;
    if (typeof status === "string" || typeof status === "number" || typeof status === "boolean") {
      summary.status = status;
    }
  }

  return summary;
}

export async function appendAuditRecord(
  workspaceRoot: string,
  record: AuditRecord,
): Promise<void> {
  const filePath = auditFilePath(workspaceRoot, record.sessionId);
  await mkdir(dirname(filePath), { recursive: true, mode: 0o700 });
  const line = `${JSON.stringify({ schemaVersion: 1, timestamp: new Date().toISOString(), ...record })}\n`;
  await appendFile(filePath, line, { encoding: "utf8", mode: 0o600 });
  if (process.platform !== "win32") {
    await chmod(filePath, 0o600);
  }
}
