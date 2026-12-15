import { homedir } from "node:os";
import { join, resolve } from "node:path";

export function resolveCodexHome(
  environment: NodeJS.ProcessEnv = process.env,
  userHome = homedir(),
): string {
  const configuredHome = environment.CODEX_HOME;
  return resolve(configuredHome !== undefined && configuredHome.trim() !== ""
    ? configuredHome
    : join(userHome, ".codex"));
}

export function resolveRunWardenPolicyPath(
  environment: NodeJS.ProcessEnv = process.env,
  userHome = homedir(),
): string {
  return join(resolveCodexHome(environment, userHome), "runwarden", "policy.yaml");
}
