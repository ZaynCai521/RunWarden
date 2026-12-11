import { readFile } from "node:fs/promises";
import { parseDocument } from "yaml";
import type { ActionType, Policy, PolicyEffect, PolicyRule } from "./types.js";

export class PolicyConfigError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PolicyConfigError";
  }
}

const FILE_RULES: Readonly<Record<string, { actionType: ActionType; effect: PolicyEffect }>> = {
  allow_read: { actionType: "file_read", effect: "allow" },
  warn_read: { actionType: "file_read", effect: "warn" },
  ask_read: { actionType: "file_read", effect: "ask" },
  deny_read: { actionType: "file_read", effect: "deny" },
  allow_write: { actionType: "file_write", effect: "allow" },
  warn_write: { actionType: "file_write", effect: "warn" },
  ask_write: { actionType: "file_write", effect: "ask" },
  deny_write: { actionType: "file_write", effect: "deny" },
  allow_delete: { actionType: "file_delete", effect: "allow" },
  warn_delete: { actionType: "file_delete", effect: "warn" },
  ask_delete: { actionType: "file_delete", effect: "ask" },
  deny_delete: { actionType: "file_delete", effect: "deny" },
};

const COMMAND_EFFECTS: Readonly<Record<string, PolicyEffect>> = {
  allow: "allow",
  warn: "warn",
  ask: "ask",
  deny: "deny",
};

const EFFECTS = new Set<string>(["allow", "warn", "ask", "deny"]);
const TOP_LEVEL_FIELDS = new Set(["default_effect", "files", "commands"]);

type UnknownMapping = Record<string, unknown>;

export async function loadPolicy(configPath: string): Promise<Policy> {
  let source: string;
  try {
    source = await readFile(configPath, "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new PolicyConfigError(`Unable to read policy file "${configPath}": ${detail}`, {
      cause: error,
    });
  }

  let root: unknown;
  try {
    const document = parseDocument(source, { stringKeys: true, uniqueKeys: true });
    if (document.errors.length > 0) {
      throw document.errors[0];
    }
    root = document.toJS();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new PolicyConfigError(`Invalid YAML in policy file "${configPath}": ${detail}`, {
      cause: error,
    });
  }

  try {
    return parsePolicy(root);
  } catch (error) {
    if (error instanceof PolicyConfigError) {
      throw new PolicyConfigError(`${configPath}: ${error.message}`, { cause: error });
    }
    throw error;
  }
}

function parsePolicy(value: unknown): Policy {
  const config = requireMapping(value, "Policy file");

  for (const key of Object.keys(config)) {
    if (!TOP_LEVEL_FIELDS.has(key)) {
      throw new PolicyConfigError(`Unsupported policy field: ${key}.`);
    }
  }

  const defaultEffect = parseEffect(config.default_effect, "default_effect", "allow");
  const rules = [
    ...parseFileRules(config.files),
    ...parseCommandRules(config.commands),
  ];

  return { rules, defaultEffect };
}

function parseFileRules(value: unknown): PolicyRule[] {
  const files = requireOptionalMapping(value, "files");
  const rules: PolicyRule[] = [];

  for (const [key, patternsValue] of Object.entries(files)) {
    const definition = FILE_RULES[key];
    if (definition === undefined) {
      throw new PolicyConfigError(`Unsupported policy field: files.${key}.`);
    }
    for (const pattern of parsePatterns("files", key, patternsValue)) {
      rules.push({ ...definition, pattern });
    }
  }

  return rules;
}

function parseCommandRules(value: unknown): PolicyRule[] {
  const commands = requireOptionalMapping(value, "commands");
  const rules: PolicyRule[] = [];

  for (const [key, patternsValue] of Object.entries(commands)) {
    const effect = COMMAND_EFFECTS[key];
    if (effect === undefined) {
      throw new PolicyConfigError(`Unsupported policy field: commands.${key}.`);
    }
    for (const pattern of parsePatterns("commands", key, patternsValue)) {
      rules.push({ actionType: "command_run", effect, pattern });
    }
  }

  return rules;
}

function parsePatterns(section: string, key: string, value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new PolicyConfigError(`Policy field ${section}.${key} must be a list.`);
  }

  return value.map((pattern: unknown, index: number) => {
    if (typeof pattern !== "string") {
      throw new PolicyConfigError(
        `Policy field ${section}.${key}[${index}] must be a string.`,
      );
    }
    return pattern;
  });
}

function parseEffect(value: unknown, field: string, fallback?: PolicyEffect): PolicyEffect {
  if (value === undefined && fallback !== undefined) {
    return fallback;
  }
  if (typeof value === "string" && EFFECTS.has(value)) {
    return value as PolicyEffect;
  }
  throw new PolicyConfigError(
    `Policy field ${field} must be one of: allow, warn, ask, deny.`,
  );
}

function requireOptionalMapping(value: unknown, field: string): UnknownMapping {
  if (value === undefined) {
    return {};
  }
  return requireMapping(value, `Policy field ${field}`);
}

function requireMapping(value: unknown, field: string): UnknownMapping {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new PolicyConfigError(`${field} must contain a YAML mapping.`);
  }
  return value as UnknownMapping;
}
