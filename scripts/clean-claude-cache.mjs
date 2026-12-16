import { lstat, readdir, rm, rmdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

async function statIfPresent(path) {
  return lstat(path).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
}

async function cleanCache() {
  const config = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
  let directory = config;
  for (const part of ["plugins", "cache", "runwarden", "runwarden"]) {
    directory = join(directory, part);
    const stat = await statIfPresent(directory);
    if (!stat) return;
    if (!stat.isDirectory()) throw new Error(`Unsafe cache path: ${directory}`);
  }
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const version = join(directory, entry.name);
    // Claude marks unused versions on uninstall. Keep any active or unrecognized entry.
    if (!(await statIfPresent(join(version, ".orphaned_at")))?.isFile()) continue;
    await rm(version, { recursive: true });
    console.log(`Removed orphaned RunWarden cache: ${version}`);
  }
  for (const path of [directory, join(directory, "..")]) {
    if ((await readdir(path)).length) break;
    await rmdir(path);
  }
}

await cleanCache();
