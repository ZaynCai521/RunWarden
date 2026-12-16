export interface HookEvent {
  readonly hook_event_name: string;
  readonly cwd: string;
  readonly session_id: string;
  readonly turn_id?: string;
  readonly tool_name: string;
  readonly tool_use_id: string;
  readonly tool_input?: unknown;
  readonly tool_response?: unknown;
  readonly error?: unknown;
}

export function parseHookEvent(value: unknown): HookEvent {
  if (!isRecord(value)) {
    throw new Error("Hook input must be a JSON object.");
  }

  const requiredStrings = [
    "hook_event_name",
    "cwd",
    "session_id",
    "tool_name",
    "tool_use_id",
  ] as const;

  for (const field of requiredStrings) {
    if (typeof value[field] !== "string" || value[field].length === 0) {
      throw new Error(`Hook input field ${field} must be a non-empty string.`);
    }
  }

  if (value.turn_id !== undefined && typeof value.turn_id !== "string") {
    throw new Error("Hook input field turn_id must be a string when present.");
  }

  return value as unknown as HookEvent;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
