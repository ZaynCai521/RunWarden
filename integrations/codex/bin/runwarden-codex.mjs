#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { constants } from "node:fs";
import { access, copyFile, mkdir, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN_NAME = "runwarden";
const MARKETPLACE_NAME = "runwarden";
const PLUGIN_SELECTOR = `${PLUGIN_NAME}@${MARKETPLACE_NAME}`;
const SCRIPT_DIRECTORY = dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = resolve(SCRIPT_DIRECTORY, "../../..");
const MARKETPLACE_ROOT = join(REPOSITORY_ROOT, "dist", "codex-marketplace");
const MARKETPLACE_PLUGIN_ROOT = join(MARKETPLACE_ROOT, "plugins", PLUGIN_NAME);
const POLICY_TEMPLATE = join(REPOSITORY_ROOT, "config", "policy.yaml");
const IS_WINDOWS = process.platform === "win32";

function assertSupportedNode() {
  const majorVersion = Number(process.versions.node.split(".")[0]);
  if (!Number.isInteger(majorVersion) || majorVersion < 22) {
    throw new Error(`RunWarden Codex plugin requires Node.js 22 or newer (found ${process.versions.node}).`);
  }
}

function parseArguments(args) {
  const [command, ...options] = args;
  let codexHomeArgument;
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index];
    if (option === "--codex-home") {
      codexHomeArgument = options[index + 1];
      if (codexHomeArgument === undefined || codexHomeArgument.trim() === "") {
        throw new Error("--codex-home requires a directory argument.");
      }
      index += 1;
    } else if (option.startsWith("--codex-home=")) {
      codexHomeArgument = option.slice("--codex-home=".length);
      if (codexHomeArgument.trim() === "") {
        throw new Error("--codex-home requires a directory argument.");
      }
    } else {
      throw new Error(`Unknown option: ${option}`);
    }
  }
  if (!["install", "status", "uninstall"].includes(command ?? "")) {
    throw new Error("Usage: runwarden-codex <install|status|uninstall> [--codex-home <dir>]");
  }

  const configuredHome = codexHomeArgument ?? process.env.CODEX_HOME;
  return {
    command,
    codexHome: resolve(configuredHome !== undefined && configuredHome.trim() !== ""
      ? configuredHome
      : join(homedir(), ".codex")),
  };
}

function invokeCodex(args, codexHome) {
  const env = { ...process.env, CODEX_HOME: codexHome };
  let command = "codex";
  let commandArgs = args;
  if (IS_WINDOWS) {
    command = process.env.ComSpec ?? "cmd.exe";
    const references = args.map((argument, index) => {
      if (/^[a-z0-9_@.+:/\\-]+$/iu.test(argument)) {
        return argument;
      }
      const variable = `RUNWARDEN_CODEX_ARG_${process.pid}_${index}`;
      env[variable] = argument;
      return `"%${variable}%"`;
    });
    commandArgs = ["/d", "/v:off", "/s", "/c", `codex ${references.join(" ")}`];
  }

  try {
    const stdout = execFileSync(command, commandArgs, {
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      windowsVerbatimArguments: IS_WINDOWS,
    });
    return { ok: true, stdout, stderr: "" };
  } catch (error) {
    if (error?.code === "ENOENT") {
      throw new Error("Codex CLI was not found on PATH. Install the Codex CLI, then retry.");
    }
    return {
      ok: false,
      stdout: error?.stdout?.toString() ?? "",
      stderr: error?.stderr?.toString() ?? String(error?.message ?? error),
    };
  }
}

async function assertMarketplaceReady() {
  for (const path of [
    join(MARKETPLACE_ROOT, ".agents", "plugins", "marketplace.json"),
    join(MARKETPLACE_ROOT, "plugins", PLUGIN_NAME, ".codex-plugin", "plugin.json"),
    join(MARKETPLACE_ROOT, "plugins", PLUGIN_NAME, "hooks", "hooks.json"),
    join(MARKETPLACE_ROOT, "plugins", PLUGIN_NAME, "runtime", "src", "codex", "hooks", "entry.js"),
  ]) {
    try {
      await access(path);
    } catch {
      throw new Error(`Codex plugin package is not built. Run npm run build first (missing ${path}).`);
    }
  }
}

function readJsonCommand(args, codexHome, description) {
  const result = invokeCodex(args, codexHome);
  if (!result.ok) {
    throw new Error(`Could not read ${description}: ${result.stderr || result.stdout || "unknown error"}`);
  }
  try {
    return { data: JSON.parse(result.stdout), output: result.stdout };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Codex returned invalid JSON for ${description}: ${detail}`);
  }
}

function isRunWardenEntry(entry) {
  return entry?.pluginId === PLUGIN_SELECTOR ||
    (entry?.name === PLUGIN_NAME && entry?.marketplaceName === MARKETPLACE_NAME);
}

function readPluginState(codexHome) {
  const { data, output } = readJsonCommand(
    ["plugin", "list", "--json"],
    codexHome,
    "Codex plugin state",
  );
  const installedPlugins = Array.isArray(data.installed) ? data.installed : [];
  const availablePlugins = Array.isArray(data.available) ? data.available : [];
  const installedPlugin = installedPlugins.find(isRunWardenEntry);
  const plugin = installedPlugin ?? availablePlugins.find(isRunWardenEntry);
  const installed = plugin?.installed === true;
  const enabled = installed && plugin?.enabled === true;
  const row = plugin === undefined
    ? "not installed"
    : installed
      ? `${PLUGIN_SELECTOR} installed, ${enabled ? "enabled" : "disabled"}`
      : `${PLUGIN_SELECTOR} not installed`;

  return {
    row,
    installed,
    enabled,
    sourcePath: typeof plugin?.source?.path === "string" ? plugin.source.path : undefined,
    listOutput: output,
  };
}

function readMarketplaceState(codexHome) {
  const { data, output } = readJsonCommand(
    ["plugin", "marketplace", "list", "--json"],
    codexHome,
    "Codex marketplace state",
  );
  const marketplaces = Array.isArray(data.marketplaces) ? data.marketplaces : [];
  const marketplace = marketplaces.find((entry) => entry?.name === MARKETPLACE_NAME);
  return {
    registered: marketplace !== undefined,
    root: typeof marketplace?.root === "string" ? marketplace.root : undefined,
    listOutput: output,
  };
}

function assertExpectedMarketplace(marketplace, action) {
  if (marketplace.registered && resolve(marketplace.root ?? "") !== resolve(MARKETPLACE_ROOT)) {
    throw new Error(
      `Cannot ${action} the RunWarden marketplace because ${MARKETPLACE_NAME} is registered at a different path: ` +
        `${marketplace.root ?? "unknown"}`,
    );
  }
}

async function seedPolicy(codexHome) {
  const policyPath = join(codexHome, "runwarden", "policy.yaml");
  await mkdir(dirname(policyPath), { recursive: true });
  try {
    await copyFile(POLICY_TEMPLATE, policyPath, constants.COPYFILE_EXCL);
    return { policyPath, seeded: true };
  } catch (error) {
    if (error?.code === "EEXIST") {
      return { policyPath, seeded: false };
    }
    throw error;
  }
}

async function countAuditFiles() {
  const configuredStateHome = process.platform === "win32"
    ? process.env.LOCALAPPDATA
    : process.env.XDG_STATE_HOME;
  const stateHome = configuredStateHome !== undefined && resolve(configuredStateHome) === configuredStateHome
    ? configuredStateHome
    : process.platform === "win32"
      ? join(homedir(), "AppData", "Local")
      : join(homedir(), ".local", "state");
  const auditDirectory = process.platform === "win32"
    ? join(stateHome, "RunWarden", "audit")
    : join(stateHome, "runwarden", "audit");
  let files = 0;
  async function visit(directory) {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (error?.code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile() && entry.name.endsWith(".jsonl")) files += 1;
    }
  }
  await visit(auditDirectory);
  return { auditDirectory, files };
}

async function install(codexHome) {
  await assertMarketplaceReady();
  await mkdir(codexHome, { recursive: true });
  invokeCodex(["plugin", "marketplace", "add", MARKETPLACE_ROOT], codexHome);
  const marketplace = readMarketplaceState(codexHome);
  assertExpectedMarketplace(marketplace, "install");
  if (!marketplace.registered) {
    throw new Error(
      `Codex did not register the RunWarden marketplace.\n` +
        `codex plugin marketplace list:\n${marketplace.listOutput || "(empty)"}`,
    );
  }
  const add = invokeCodex(["plugin", "add", PLUGIN_SELECTOR], codexHome);
  const state = readPluginState(codexHome);
  if (!state.enabled || (state.sourcePath !== undefined && resolve(state.sourcePath) !== resolve(MARKETPLACE_PLUGIN_ROOT))) {
    throw new Error(
      `Plugin did not report as installed and enabled.\n` +
        `codex plugin add output:\n${add.stderr || add.stdout || "(none)"}\n` +
        `codex plugin list:\n${state.listOutput || "(empty)"}`,
    );
  }

  const { policyPath, seeded } = await seedPolicy(codexHome);
  process.stdout.write(
    [
      `Installed ${PLUGIN_SELECTOR} (installed, enabled).`,
      `${seeded ? "Created default policy" : "Kept existing policy"}: ${policyPath}`,
      "Codex requires a one-time plugin hook trust review. Open /plugins and review RunWarden before relying on policy checks.",
      "",
    ].join("\n"),
  );
}

async function status(codexHome) {
  const state = readPluginState(codexHome);
  const marketplace = readMarketplaceState(codexHome);
  const audit = await countAuditFiles();
  const policyPath = join(codexHome, "runwarden", "policy.yaml");
  let policyExists = true;
  try {
    await access(policyPath);
  } catch {
    policyExists = false;
  }
  process.stdout.write(
    [
      `Codex home:     ${codexHome}`,
      `RunWarden:      ${state.row ?? "not installed"}`,
      `Marketplace:    ${marketplace.registered ? marketplace.root : "not registered"}`,
      `Policy file:    ${policyExists ? policyPath : `missing (${policyPath})`}`,
      `Audit logs:     ${audit.files} JSONL files under ${audit.auditDirectory}`,
      "",
    ].join("\n"),
  );
}

async function uninstall(codexHome) {
  const before = readPluginState(codexHome);
  const marketplaceBefore = readMarketplaceState(codexHome);
  assertExpectedMarketplace(marketplaceBefore, "uninstall");
  const remove = invokeCodex(["plugin", "remove", PLUGIN_SELECTOR], codexHome);
  invokeCodex(["plugin", "marketplace", "remove", MARKETPLACE_NAME], codexHome);
  const after = readPluginState(codexHome);
  const marketplaceAfter = readMarketplaceState(codexHome);
  if (after.installed || marketplaceAfter.registered) {
    throw new Error(
      `RunWarden plugin or marketplace still reports as installed after removal.\n` +
        `codex plugin remove output:\n${remove.stderr || remove.stdout || "(none)"}\n` +
        `codex plugin list:\n${after.listOutput || "(empty)"}\n` +
        `codex plugin marketplace list:\n${marketplaceAfter.listOutput || "(empty)"}`,
    );
  }
  process.stdout.write(
    `${before.installed ? "Removed" : "RunWarden was not installed; cleaned up its marketplace"} ${PLUGIN_SELECTOR}.\n` +
      `Kept policy under ${join(codexHome, "runwarden")} and audit data in the configured state directory.\n`,
  );
}

try {
  assertSupportedNode();
  const { command, codexHome } = parseArguments(process.argv.slice(2));
  if (command === "install") await install(codexHome);
  else if (command === "status") await status(codexHome);
  else await uninstall(codexHome);
} catch (error) {
  process.stderr.write(`runwarden-codex failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
