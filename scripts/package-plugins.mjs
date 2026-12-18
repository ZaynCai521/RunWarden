#!/usr/bin/env node
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

for (const agent of ["codex", "claude", "antigravity"]) {
  const standalone = agent === "antigravity";
  const source = join(repositoryRoot, "integrations", agent, standalone ? "." : "marketplace");
  const output = join(repositoryRoot, "dist", standalone ? "antigravity-plugin" : `${agent}-marketplace`);
  const runtime = join(standalone ? output : join(output, "plugins", "runwarden"), "runtime");
  await rm(output, { recursive: true, force: true });
  await cp(source, output, { recursive: true });
  await mkdir(join(runtime, "src"), { recursive: true });
  for (const module of [agent, "policy", "hooks", "audit"]) {
    await cp(join(repositoryRoot, "dist", "src", module), join(runtime, "src", module), {
      recursive: true,
    });
  }
  await cp(join(repositoryRoot, "node_modules", "yaml"), join(runtime, "node_modules", "yaml"), {
    recursive: true,
  });
  await writeFile(join(runtime, "package.json"), '{\n  "type": "module"\n}\n', "utf8");
  process.stdout.write(`Prepared ${agent} plugin package at ${output}\n`);
}
