import { readFileSync } from "node:fs";
import { handleHook, type HookAdapter } from "../hooks/run.js";
import { isRecord } from "../hooks/types.js";
import { parseAntigravityEvent, resolveToolActions } from "./normalize.js";

interface Response {
  decision: "allow" | "deny" | "force_ask";
  reason: string;
}

const adapter: HookAdapter<Response> = {
  agent: "antigravity",
  isFailure: ({ error }) => typeof error === "string" && error.length > 0,
  requestsApproval: true,
  resolveToolActions,
  deny: (reason) => ({ decision: "deny", reason }),
  warn: (reason) => ({ decision: "allow", reason }),
  review: (pattern) => ({
    decision: "force_ask",
    reason: pattern ? `RunWarden requests review for rule: ${pattern}` : "RunWarden policy requests review.",
  }),
};

// Antigravity requires valid JSON and exit 0 even when blocking on a processing error.
let raw: unknown;
try {
  raw = JSON.parse(readFileSync(0, "utf8"));
  const response = await handleHook(parseAntigravityEvent(raw), adapter);
  console.log(JSON.stringify(response ?? {}));
} catch {
  const reason = "RunWarden could not process the tool event.";
  console.error(reason);
  const post = isRecord(raw) && raw.hookEventName === "PostToolUse";
  console.log(JSON.stringify(post ? {} : adapter.deny(reason)));
}
