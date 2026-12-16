import { constants, lstatSync } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";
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
  const shared = join(userHome, ".runwarden", "policy.yaml");
  const legacy = join(resolveCodexHome(environment, userHome), "runwarden", "policy.yaml");
  if (lstatSync(shared, { throwIfNoEntry: false })) return shared;
  return lstatSync(legacy, { throwIfNoEntry: false }) ? legacy : shared;
}

export async function seedPolicy(template: string | URL, codexHome = resolveCodexHome()) {
  const directory = join(homedir(), ".runwarden");
  const policyPath = join(directory, "policy.yaml");
  const existing = resolveRunWardenPolicyPath({ CODEX_HOME: codexHome });
  await mkdir(directory, { recursive: true, mode: 0o700 });
  try {
    await copyFile(existing === policyPath ? template : existing, policyPath, constants.COPYFILE_EXCL);
    return { policyPath, seeded: true, migrated: existing !== policyPath };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      return { policyPath, seeded: false, migrated: false };
    }
    throw error;
  }
}
