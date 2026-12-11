import type {
  Policy,
  PolicyAction,
  PolicyDecision,
  PolicyEffect,
  PolicyRule,
} from "./types.js";

const EFFECT_PRIORITY: Readonly<Record<PolicyEffect, number>> = {
  allow: 0,
  warn: 1,
  ask: 2,
  deny: 3,
};

export function evaluateAction(action: PolicyAction, policy: Policy): PolicyDecision {
  const matchedRules = policy.rules.filter((rule) => matches(action, rule));
  if (matchedRules.length === 0) {
    return {
      action,
      effect: policy.defaultEffect,
      matchedRules,
      usedDefault: true,
    };
  }

  const effect = matchedRules.reduce((highest, rule) =>
    EFFECT_PRIORITY[rule.effect] > EFFECT_PRIORITY[highest] ? rule.effect : highest,
  matchedRules[0]!.effect);

  return { action, effect, matchedRules, usedDefault: false };
}

function matches(action: PolicyAction, rule: PolicyRule): boolean {
  if (action.actionType !== rule.actionType) {
    return false;
  }
  // Python fnmatchcase treats path separators as ordinary characters and is case-sensitive.
  const match = globToRegExp(rule.pattern).exec(action.target);
  return match?.[0] === action.target;
}

function globToRegExp(pattern: string): RegExp {
  let source = "";

  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index]!;
    if (character === "*") {
      while (pattern[index + 1] === "*") {
        index += 1;
      }
      source += "[\\s\\S]*";
    } else if (character === "?") {
      source += "[\\s\\S]";
    } else if (character === "[") {
      const characterClass = parseCharacterClass(pattern, index);
      if (characterClass === undefined) {
        source += "\\[";
      } else {
        source += characterClass.source;
        index = characterClass.end;
      }
    } else {
      source += escapeRegexCharacter(character);
    }
  }

  return new RegExp(`^(?:${source})$`, "u");
}

function parseCharacterClass(
  pattern: string,
  start: number,
): { source: string; end: number } | undefined {
  let end = start + 1;
  if (pattern[end] === "!") {
    end += 1;
  }
  if (pattern[end] === "]") {
    end += 1;
  }
  while (end < pattern.length && pattern[end] !== "]") {
    end += 1;
  }
  if (end >= pattern.length) {
    return undefined;
  }

  let members = pattern.slice(start + 1, end);
  const negated = members.startsWith("!");
  if (negated) {
    members = members.slice(1);
  }

  let body = "";
  for (let index = 0; index < members.length; index += 1) {
    const character = members[index]!;
    if (character === "-" && index > 0 && index < members.length - 1) {
      const lower = members.charCodeAt(index - 1);
      const upper = members.charCodeAt(index + 1);
      body += lower <= upper ? "-" : "\\-";
    } else if (character === "-") {
      body += "\\-";
    } else if (character === "\\" || character === "]" || character === "[") {
      body += `\\${character}`;
    } else if (character === "^") {
      body += "\\^";
    } else {
      body += character;
    }
  }

  return { source: `[${negated ? "^" : ""}${body}]`, end };
}

function escapeRegexCharacter(character: string): string {
  return /[\\^$.*+?()[\]{}|]/.test(character) ? `\\${character}` : character;
}
