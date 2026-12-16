import assert from "node:assert/strict";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import test from "node:test";

const installerPath = resolve("integrations/codex/bin/runwarden-codex.mjs");

const fakeCodex = `#!/usr/bin/env node
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const args = process.argv.slice(2);
const home = process.env.CODEX_HOME;
const statePath = join(home, ".runwarden-test-state.json");
const callsPath = join(home, ".runwarden-test-calls.jsonl");
let state = { installed: false, marketplaceRoot: undefined };
try { state = JSON.parse(readFileSync(statePath, "utf8")); } catch {}
writeFileSync(callsPath, JSON.stringify(args) + "\\n", { flag: "a" });
if (args[0] === "plugin" && args[1] === "marketplace" && args[2] === "add") state.marketplaceRoot = args[3];
else if (args[0] === "plugin" && args[1] === "marketplace" && args[2] === "remove") state.marketplaceRoot = undefined;
else if (args[0] === "plugin" && args[1] === "marketplace" && args[2] === "list") {
  process.stdout.write(JSON.stringify({
    marketplaces: state.marketplaceRoot ? [{ name: "runwarden", root: state.marketplaceRoot }] : [],
  }));
  process.exit(0);
}
else if (args[0] === "plugin" && args[1] === "add") state.installed = Boolean(state.marketplaceRoot);
else if (args[0] === "plugin" && args[1] === "remove") state.installed = false;
else if (args[0] === "plugin" && args[1] === "list") {
  process.stdout.write(JSON.stringify({
    installed: state.installed ? [{
      pluginId: "runwarden@runwarden",
      name: "runwarden",
      marketplaceName: "runwarden",
      installed: true,
      enabled: true,
      source: { source: "local", path: state.marketplaceRoot + "/plugins/runwarden" },
    }] : [],
    available: [],
  }));
  process.exit(0);
} else {
  process.stderr.write("unsupported fake codex command\\n");
  process.exit(2);
}
writeFileSync(statePath, JSON.stringify(state));
`;

interface InstallerFixture {
  readonly temporaryDirectory: string;
  readonly codexHome: string;
  run(command: string, ...args: string[]): SpawnSyncReturns<string>;
}

async function withInstaller<T>(run: (fixture: InstallerFixture) => Promise<T>): Promise<T> {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "runwarden-installer-test-"));
  const fakeBin = join(temporaryDirectory, "bin");
  const codexHome = join(temporaryDirectory, "codex-home");
  const auditHome = join(temporaryDirectory, "state");
  await mkdir(fakeBin, { recursive: true });
  await writeFile(join(fakeBin, "codex"), fakeCodex, "utf8");
  await chmod(join(fakeBin, "codex"), 0o755);

  try {
    return await run({
      temporaryDirectory,
      codexHome,
      run(command, ...args) {
        return spawnSync(process.execPath, [installerPath, command, ...args], {
          cwd: temporaryDirectory,
          encoding: "utf8",
          env: {
            ...process.env,
            HOME: temporaryDirectory,
            USERPROFILE: temporaryDirectory,
            CODEX_HOME: join(temporaryDirectory, "environment-codex-home"),
            PATH: `${fakeBin}${delimiter}${process.env.PATH ?? ""}`,
            XDG_STATE_HOME: auditHome,
          },
        });
      },
    });
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

function assertSucceeded(result: SpawnSyncReturns<string>): void {
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
}

test("install registers and verifies the user plugin, then seeds the default policy once", async () => {
  await withInstaller(async ({ temporaryDirectory, codexHome, run }) => {
    const install = run("install", "--codex-home", codexHome);
    assertSucceeded(install);
    assert.match(install.stdout, /Installed runwarden@runwarden \(installed, enabled\)/u);

    const policyPath = join(temporaryDirectory, ".runwarden", "policy.yaml");
    assert.equal(await readFile(policyPath, "utf8"), await readFile("config/policy.yaml", "utf8"));

    const state = JSON.parse(await readFile(join(codexHome, ".runwarden-test-state.json"), "utf8")) as {
      installed: boolean;
      marketplaceRoot: string;
    };
    assert.deepEqual(state, { installed: true, marketplaceRoot: resolve("dist/codex-marketplace") });

    const calls = (await readFile(join(codexHome, ".runwarden-test-calls.jsonl"), "utf8"))
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line) as string[]);
    assert.deepEqual(calls[0]?.slice(0, 3), ["plugin", "marketplace", "add"]);
    assert.equal(calls[0]?.[3], resolve("dist/codex-marketplace"));
    assert.deepEqual(calls[1], ["plugin", "marketplace", "list", "--json"]);
    assert.deepEqual(calls[2], ["plugin", "add", "runwarden@runwarden"]);

    const customPolicy = "default_effect: deny\nfiles: {}\ncommands: {}\n";
    await writeFile(policyPath, customPolicy, "utf8");
    const repeatedInstall = run("install", "--codex-home", codexHome);
    assertSucceeded(repeatedInstall);
    assert.match(repeatedInstall.stdout, /Kept existing policy/u);
    assert.equal(await readFile(policyPath, "utf8"), customPolicy);

    const auditFile = join(temporaryDirectory, "state", "runwarden", "audit", "workspace", "session.jsonl");
    await mkdir(join(temporaryDirectory, "state", "runwarden", "audit", "workspace"), { recursive: true });
    await writeFile(auditFile, "{}\n", "utf8");
    const status = run("status", "--codex-home", codexHome);
    assertSucceeded(status);
    assert.match(status.stdout, /runwarden@runwarden installed, enabled/u);
    assert.match(status.stdout, /Marketplace:.*dist[\\/]codex-marketplace/u);
    assert.match(status.stdout, /Policy file:.*runwarden[\\/]policy\.yaml/u);
    assert.match(status.stdout, /Audit logs:\s+1 JSONL files/u);
  });
});

test("uninstall removes plugin registration and preserves policy and audit data", async () => {
  await withInstaller(async ({ temporaryDirectory, codexHome, run }) => {
    const policyDirectory = join(codexHome, "runwarden");
    const policyPath = join(policyDirectory, "policy.yaml");
    const customPolicy = "default_effect: deny\nfiles: {}\ncommands: {}\n";
    await mkdir(policyDirectory, { recursive: true });
    await writeFile(policyPath, customPolicy, "utf8");
    const auditFile = join(temporaryDirectory, "state", "runwarden", "audit", "workspace", "session.jsonl");
    await mkdir(join(temporaryDirectory, "state", "runwarden", "audit", "workspace"), { recursive: true });
    await writeFile(auditFile, "audit\n", "utf8");

    assertSucceeded(run("install", "--codex-home", codexHome));
    assert.equal(await readFile(join(temporaryDirectory, ".runwarden", "policy.yaml"), "utf8"), customPolicy);
    const uninstall = run("uninstall", "--codex-home", codexHome);
    assertSucceeded(uninstall);
    assert.match(uninstall.stdout, /Removed runwarden@runwarden/u);
    assert.equal(await readFile(policyPath, "utf8"), customPolicy);
    assert.equal(await readFile(auditFile, "utf8"), "audit\n");

    const status = run("status", "--codex-home", codexHome);
    assertSucceeded(status);
    assert.match(status.stdout, /RunWarden:\s+not installed/u);
  });
});
