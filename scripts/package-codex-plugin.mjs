#!/usr/bin/env node
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const marketplaceSource = join(repositoryRoot, "integrations", "codex", "marketplace");
const marketplaceOutput = join(repositoryRoot, "dist", "codex-marketplace");
const pluginRoot = join(marketplaceOutput, "plugins", "runwarden");
const runtimeRoot = join(pluginRoot, "runtime");

await rm(marketplaceOutput, { recursive: true, force: true });
await cp(marketplaceSource, marketplaceOutput, { recursive: true });
await mkdir(join(runtimeRoot, "src"), { recursive: true });
await cp(join(repositoryRoot, "dist", "src", "codex"), join(runtimeRoot, "src", "codex"), {
  recursive: true,
});
await cp(join(repositoryRoot, "dist", "src", "policy"), join(runtimeRoot, "src", "policy"), {
  recursive: true,
});
await cp(join(repositoryRoot, "node_modules", "yaml"), join(runtimeRoot, "node_modules", "yaml"), {
  recursive: true,
});
await writeFile(join(runtimeRoot, "package.json"), '{\n  "type": "module"\n}\n', "utf8");

process.stdout.write(`Prepared Codex plugin marketplace at ${marketplaceOutput}\n`);
