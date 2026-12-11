export const ACTION_TYPES = [
  "file_read",
  "file_write",
  "file_delete",
  "command_run",
] as const;

export type ActionType = (typeof ACTION_TYPES)[number];

export const POLICY_EFFECTS = ["allow", "warn", "ask", "deny"] as const;

export type PolicyEffect = (typeof POLICY_EFFECTS)[number];

export interface PolicyAction {
  readonly actionType: ActionType;
  readonly target: string;
}

export interface PolicyRule {
  readonly actionType: ActionType;
  readonly pattern: string;
  readonly effect: PolicyEffect;
}

export interface Policy {
  readonly rules: readonly PolicyRule[];
  readonly defaultEffect: PolicyEffect;
}

export interface PolicyDecision {
  readonly action: PolicyAction;
  readonly effect: PolicyEffect;
  readonly matchedRules: readonly PolicyRule[];
  readonly usedDefault: boolean;
}
