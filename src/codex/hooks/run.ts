import { denyResponse, handleHook, type HookAdapter } from "../../hooks/run.js";
import type { HookEvent } from "../../hooks/types.js";
import { resolveToolActions } from "./normalize.js";

const adapter: HookAdapter = {
  agent: "codex",
  resolveToolActions,
  requestsApproval: false,
  deny: denyResponse,
  warn: (systemMessage) => ({ systemMessage }),
  review(pattern) {
    return {
      systemMessage: pattern === undefined
        ? "RunWarden policy requests review. This hook cannot open a Codex approval prompt; Codex's normal permissions remain in effect."
        : `RunWarden policy requests review for rule ${pattern}. This hook cannot open a Codex approval prompt; Codex's normal permissions remain in effect.`,
    };
  },
};

export function handleCodexHook(event: HookEvent) {
  return handleHook(event, adapter);
}
