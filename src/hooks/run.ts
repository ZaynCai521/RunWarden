import { resolve } from "node:path";
import { resolveRunWardenPolicyPath } from "../policy/paths.js";
import { loadPolicy } from "../policy/load-policy.js";
import { evaluateAction } from "../policy/evaluate.js";
import { POLICY_EFFECTS, type PolicyDecision, type PolicyEffect, type PolicyRule } from "../policy/types.js";
import { appendAuditRecord, safeAuditTarget, summarizeToolResponse } from "../audit/log.js";
import type { ToolActionResolution } from "./normalize.js";
import type { HookEvent } from "./types.js";

export interface HookAdapter<Response = HookResponse> {
  readonly agent: "codex" | "claude" | "antigravity";
  readonly supportsFailureEvent?: boolean;
  isFailure?(event: HookEvent): boolean;
  resolveToolActions(event: HookEvent, cwd: string): ToolActionResolution;
  readonly requestsApproval: boolean;
  deny(reason: string): Response;
  warn(reason: string): Response;
  review(pattern?: string): Response;
}

export interface HookResponse {
  readonly systemMessage?: string;
  readonly hookSpecificOutput?: {
    readonly hookEventName: "PreToolUse";
    readonly permissionDecision: "deny" | "ask";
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

export function denyResponse(reason: string): HookResponse {
  return {
    systemMessage: reason,
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  };
}

async function handlePreToolUse<Response>(event: HookEvent, sessionCwd: string, adapter: HookAdapter<Response>): Promise<Response | undefined> {
  const resolution = adapter.resolveToolActions(event, sessionCwd);
  if (resolution.kind === "unknown") {
    await appendSafely(sessionCwd, {
      agent: adapter.agent,
      event: "unknown_tool",
      sessionId: event.session_id,
      turnId: event.turn_id,
      toolUseId: event.tool_use_id,
      hookEventName: event.hook_event_name,
      toolName: event.tool_name,
      resolution: resolutionSummary(resolution),
      effectiveEffect: "allow",
      disposition: `${adapter.agent}_permissions_unchanged`,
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
      agent: adapter.agent,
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
    return adapter.deny(reason);
  }

  const effect = mostRestrictiveEffect(decisions);
  const matchedRules = uniqueMatchedRules(decisions);
  const rule = matchedRules.find((candidate) => candidate.effect === effect);
  const review = effect === "ask" ? adapter.review(rule && safeAuditTarget(rule.pattern)) : undefined;
  const disposition = effect === "deny" ? "blocked"
    : effect === "ask" && adapter.requestsApproval ? "approval_requested"
    : `passed_to_${adapter.agent}`;
  await appendSafely(sessionCwd, {
    agent: adapter.agent,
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
    return adapter.deny(
      rule === undefined
        ? "RunWarden policy denied this tool call."
        : `RunWarden policy denied this tool call by rule: ${safeAuditTarget(rule.pattern)}`,
    );
  }

  if (effect === "warn") {
    return adapter.warn(
      rule === undefined
        ? "RunWarden policy warning: this tool call matched a warning decision."
        : `RunWarden policy warning for rule: ${safeAuditTarget(rule.pattern)}`,
    );
  }

  return review;
}

async function handlePostToolUse<Response>(event: HookEvent, sessionCwd: string, adapter: HookAdapter<Response>): Promise<void> {
  const resolution = adapter.resolveToolActions(event, sessionCwd);
  const failed = event.hook_event_name === "PostToolUseFailure" || adapter.isFailure?.(event);
  await appendSafely(sessionCwd, {
    agent: adapter.agent,
    event: failed ? "tool_failure" : "tool_result",
    sessionId: event.session_id,
    turnId: event.turn_id,
    toolUseId: event.tool_use_id,
    hookEventName: event.hook_event_name,
    toolName: event.tool_name,
    resolution: resolutionSummary(resolution),
    response: summarizeToolResponse(failed ? event.error : event.tool_response),
  });
}

export async function handleHook<Response>(event: HookEvent, adapter: HookAdapter<Response>): Promise<Response | undefined> {
  const sessionCwd = resolve(event.cwd);

  if (event.hook_event_name === "PreToolUse") {
    return handlePreToolUse(event, sessionCwd, adapter);
  }
  if (event.hook_event_name === "PostToolUse" ||
      (adapter.supportsFailureEvent && event.hook_event_name === "PostToolUseFailure")) {
    await handlePostToolUse(event, sessionCwd, adapter);
    return undefined;
  }

  throw new Error(`Unsupported hook event: ${event.hook_event_name}`);
}

export function errorResponse(error: unknown): HookResponse {
  const detail = error instanceof Error ? error.message : String(error);
  return denyResponse(`RunWarden could not process this tool call; it was blocked. ${safeAuditTarget(detail)}`);
}
