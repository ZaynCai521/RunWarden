import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { loadPolicy, PolicyConfigError } from "../../src/policy/load-policy.js";

async function withPolicyFile<T>(source: string, run: (path: string) => Promise<T>): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), "runwarden-policy-"));
  const path = join(directory, "policy.yaml");
  try {
    await writeFile(path, source, "utf8");
    return await run(path);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("loads file and command rules and defaults the effect to allow", async () => {
  await withPolicyFile(
    [
      "files:",
      "  deny_read:",
      "    - .env",
      "  ask_write:",
      "    - '*.toml'",
      "commands:",
      "  deny:",
      "    - sudo *",
      "",
    ].join("\n"),
    async (path) => {
      const policy = await loadPolicy(path);
      assert.equal(policy.defaultEffect, "allow");
      assert.deepEqual(policy.rules, [
        { actionType: "file_read", effect: "deny", pattern: ".env" },
        { actionType: "file_write", effect: "ask", pattern: "*.toml" },
        { actionType: "command_run", effect: "deny", pattern: "sudo *" },
      ]);
    },
  );
});

test("loads the repository policy configuration", async () => {
  const policy = await loadPolicy("config/policy.yaml");

  assert.equal(policy.defaultEffect, "allow");
  assert.ok(policy.rules.some((rule) => rule.pattern === "sudo *" && rule.effect === "deny"));
  assert.ok(policy.rules.some((rule) => rule.pattern === ".env" && rule.actionType === "file_read"));
});

test("uses an explicit valid default effect", async () => {
  await withPolicyFile(
    "default_effect: warn\nfiles: {}\ncommands: {}\n",
    async (path) => {
      assert.equal((await loadPolicy(path)).defaultEffect, "warn");
    },
  );
});

test("rejects malformed YAML", async () => {
  await withPolicyFile("files: [\n", async (path) => {
    await assert.rejects(loadPolicy(path), PolicyConfigError);
  });
});

test("rejects an unsupported policy field", async () => {
  await withPolicyFile("files:\n  block_read: ['.env']\n", async (path) => {
    await assert.rejects(loadPolicy(path), /Unsupported policy field: files\.block_read/);
  });
});

test("rejects a non-list pattern field", async () => {
  await withPolicyFile("commands:\n  deny: sudo\n", async (path) => {
    await assert.rejects(loadPolicy(path), /commands.deny.*must be a list/);
  });
});

test("rejects a non-string pattern entry", async () => {
  await withPolicyFile("commands:\n  deny:\n    - 42\n", async (path) => {
    await assert.rejects(loadPolicy(path), /commands.deny\[0\].*must be a string/);
  });
});

test("rejects an unknown top-level field", async () => {
  await withPolicyFile("defualt_effect: deny\n", async (path) => {
    await assert.rejects(loadPolicy(path), /Unsupported policy field: defualt_effect/);
  });
});

test("reports a missing configuration file", async () => {
  const missingPath = join(tmpdir(), `runwarden-policy-${Date.now()}`, "missing.yaml");
  await assert.rejects(loadPolicy(missingPath), /Unable to read policy file/);
});
