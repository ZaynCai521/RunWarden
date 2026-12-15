import { resolve } from "node:path";
import { resolveRunWardenPolicyPath } from "../paths.js";
import { loadPolicy } from "../../policy/load-policy.js";
import { evaluateAction } from "../../policy/evaluate.js";
import { POLICY_EFFECTS, type PolicyDecision, type PolicyEffect, type PolicyRule } from "../../policy/types.js";
import { appendAuditRecord, safeAuditTarget, summarizeToolResponse } from "./audit.js";
import { resolveToolActions, type ToolActionResolution } from "./normalize.js";
import type { CodexHookEvent } from "./types.js";

export interface HookResponse {
  readonly systemMessage?: string;
  readonly hookSpecificOutput?: {
    readonly hookEventName: "PreToolUse";
    readonly permissionDecision: "deny";
    readonly permissionDecisionReason: string;
  };
}

function mostRestrictiveEffect(decisions: readonly PolicyDecision[]): PolicyEffect {
  return decisions.reduce((highest, decision) =>
    POLICY_EFFECTS.indexOf(decision.effect) > POLICY_EFFECTS.indexOf(highest)
      ? decision.effect
      : highest,
  decisions[0]!.effect);
}

function uniqueMatchedRules(decisions: readonly PolicyDecision[]): PolicyRule[] {
  const rules = new Map<string, PolicyRule>();
  for (const decision of decisions) {
    for (const rule of decision.matchedRules) {
      rules.set(`${rule.actionType}\0${rule.effect}\0${rule.pattern}`, rule);
    }
  }
  return [...rules.values()];
}

function decisionSummary(decision: PolicyDecision): Record<string, unknown> {
  return {
    actionType: decision.action.actionType,
    target: safeAuditTarget(decision.action.target),
    effect: decision.effect,
    usedDefault: decision.usedDefault,
    matchedRules: decision.matchedRules.map((rule) => ({
      actionType: rule.actionType,
      effect: rule.effect,
      pattern: safeAuditTarget(rule.pattern),
    })),
  };
}

function resolutionSummary(resolution: ToolActionResolution): Record<string, unknown> {
  if (resolution.kind === "unknown") {
    return { status: "unknown_tool", reason: safeAuditTarget(resolution.reason) };
  }
  return {
    status: "recognized",
    actions: resolution.actions.map((action) => ({
      actionType: action.actionType,
      target: safeAuditTarget(action.target),
    })),
  };
}

async function appendSafely(workspace: string, record: Parameters<typeof appendAuditRecord>[1]): Promise<boolean> {
  try {
    await appendAuditRecord(workspace, record);
    return true;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    process.stderr.write(`RunWarden could not write its audit record: ${detail}\n`);
    return false;
  }
}

function denyResponse(reason: string): HookResponse {
  return {
    systemMessage: reason,
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  };
}

async function handlePreToolUse(event: CodexHookEvent, sessionCwd: string): Promise<HookResponse | undefined> {
  const resolution = resolveToolActions(event, sessionCwd);
  if (resolution.kind === "unknown") {
    await appendSafely(sessionCwd, {
      event: "unknown_tool",
      sessionId: event.session_id,
      turnId: event.turn_id,
      toolUseId: event.tool_use_id,
      hookEventName: event.hook_event_name,
      toolName: event.tool_name,
      resolution: resolutionSummary(resolution),
      effectiveEffect: "allow",
      disposition: "codex_permissions_unchanged",
    });
    return undefined;
  }

  let decisions: PolicyDecision[];
  try {
    const policy = await loadPolicy(resolveRunWardenPolicyPath());
    decisions = resolution.actions.map((action) => evaluateAction(action, policy));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const reason = "RunWarden could not load or evaluate the configured user policy; this tool call was blocked.";
    await appendSafely(sessionCwd, {
      event: "policy_error",
      sessionId: event.session_id,
      turnId: event.turn_id,
      toolUseId: event.tool_use_id,
      hookEventName: event.hook_event_name,
      toolName: event.tool_name,
      resolution: resolutionSummary(resolution),
      error: safeAuditTarget(detail),
      disposition: "blocked",
    });
    return denyResponse(reason);
  }

  const effect = mostRestrictiveEffect(decisions);
  const matchedRules = uniqueMatchedRules(decisions);
  const disposition = effect === "deny" ? "blocked" : "passed_to_codex";
  await appendSafely(sessionCwd, {
    event: "policy_decision",
    sessionId: event.session_id,
    turnId: event.turn_id,
    toolUseId: event.tool_use_id,
    hookEventName: event.hook_event_name,
    toolName: event.tool_name,
    effect,
    usedDefault: decisions.every((decision) => decision.usedDefault),
    actions: decisions.map(decisionSummary),
    matchedRules: matchedRules.map((rule) => ({
      actionType: rule.actionType,
      effect: rule.effect,
      pattern: safeAuditTarget(rule.pattern),
    })),
    disposition,
  });

  if (effect === "deny") {
    const rule = matchedRules.find((matchedRule) => matchedRule.effect === "deny");
    return denyResponse(
      rule === undefined
        ? "RunWarden policy denied this tool call."
        : `RunWarden policy denied this tool call by rule: ${safeAuditTarget(rule.pattern)}`,
    );
  }

  if (effect === "warn") {
    const rule = matchedRules.find((matchedRule) => matchedRule.effect === "warn");
    return {
      systemMessage: rule === undefined
        ? "RunWarden policy warning: this tool call matched a warning decision."
        : `RunWarden policy warning for rule: ${safeAuditTarget(rule.pattern)}`,
    };
  }

  if (effect === "ask") {
    const rule = matchedRules.find((matchedRule) => matchedRule.effect === "ask");
    return {
      systemMessage: rule === undefined
        ? "RunWarden policy requests review. This hook cannot open a Codex approval prompt; Codex's normal permissions remain in effect."
        : `RunWarden policy requests review for rule ${safeAuditTarget(rule.pattern)}. This hook cannot open a Codex approval prompt; Codex's normal permissions remain in effect.`,
    };
  }

  return undefined;
}

async function handlePostToolUse(event: CodexHookEvent, sessionCwd: string): Promise<void> {
  const resolution = resolveToolActions(event, sessionCwd);
  await appendSafely(sessionCwd, {
    event: "tool_result",
    sessionId: event.session_id,
    turnId: event.turn_id,
    toolUseId: event.tool_use_id,
    hookEventName: event.hook_event_name,
    toolName: event.tool_name,
    resolution: resolutionSummary(resolution),
    response: summarizeToolResponse(event.tool_response),
  });
}

export async function handleCodexHook(event: CodexHookEvent): Promise<HookResponse | undefined> {
  const sessionCwd = resolve(event.cwd);

  if (event.hook_event_name === "PreToolUse") {
    return handlePreToolUse(event, sessionCwd);
  }
  if (event.hook_event_name === "PostToolUse") {
    await handlePostToolUse(event, sessionCwd);
    return undefined;
  }

  throw new Error(`Unsupported hook event: ${event.hook_event_name}`);
}

export function errorResponse(error: unknown): HookResponse {
  const detail = error instanceof Error ? error.message : String(error);
  return denyResponse(`RunWarden could not process this tool call; it was blocked. ${safeAuditTarget(detail)}`);
}
