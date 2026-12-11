import assert from "node:assert/strict";
import test from "node:test";
import { evaluateAction } from "../../src/policy/evaluate.js";
import type { Policy, PolicyAction, PolicyRule } from "../../src/policy/types.js";

function action(actionType: PolicyAction["actionType"], target: string): PolicyAction {
  return { actionType, target };
}

test("uses the configured default effect when no rule matches", () => {
  const decision = evaluateAction(action("file_write", "src/index.ts"), {
    rules: [],
    defaultEffect: "warn",
  });

  assert.equal(decision.effect, "warn");
  assert.deepEqual(decision.matchedRules, []);
  assert.equal(decision.usedDefault, true);
});

test("matches only rules for the same action type", () => {
  const policy: Policy = {
    rules: [{ actionType: "file_write", pattern: "secret.txt", effect: "deny" }],
    defaultEffect: "allow",
  };

  const decision = evaluateAction(action("file_read", "secret.txt"), policy);

  assert.equal(decision.effect, "allow");
  assert.deepEqual(decision.matchedRules, []);
  assert.equal(decision.usedDefault, true);
});

test("selects the highest-priority effect and preserves all matching rules", () => {
  const askRule: PolicyRule = {
    actionType: "file_write",
    pattern: "*.toml",
    effect: "ask",
  };
  const denyRule: PolicyRule = {
    actionType: "file_write",
    pattern: "pyproject.toml",
    effect: "deny",
  };

  const decision = evaluateAction(action("file_write", "pyproject.toml"), {
    rules: [askRule, denyRule],
    defaultEffect: "allow",
  });

  assert.equal(decision.effect, "deny");
  assert.deepEqual(decision.matchedRules, [askRule, denyRule]);
  assert.equal(decision.usedDefault, false);
});

test("applies every step of the effect priority order", () => {
  const priority = ["allow", "warn", "ask", "deny"] as const;

  for (let higherIndex = 1; higherIndex < priority.length; higherIndex += 1) {
    for (let lowerIndex = 0; lowerIndex < higherIndex; lowerIndex += 1) {
      const higher = priority[higherIndex]!;
      const lower = priority[lowerIndex]!;
      const decision = evaluateAction(action("file_write", "same.txt"), {
        rules: [
          { actionType: "file_write", pattern: "same.txt", effect: lower },
          { actionType: "file_write", pattern: "same.txt", effect: higher },
        ],
        defaultEffect: "allow",
      });

      assert.equal(decision.effect, higher, `${higher} should override ${lower}`);
    }
  }
});

test("supports case-sensitive wildcards across path separators", () => {
  const policy: Policy = {
    rules: [
      { actionType: "file_read", pattern: "data/**/*.txt", effect: "deny" },
      { actionType: "file_read", pattern: "[a-c]?.TXT", effect: "ask" },
    ],
    defaultEffect: "allow",
  };

  assert.equal(
    evaluateAction(action("file_read", "data/raw/report.txt"), policy).effect,
    "deny",
  );
  assert.equal(evaluateAction(action("file_read", "a1.TXT"), policy).effect, "ask");
  assert.equal(evaluateAction(action("file_read", "A1.TXT"), policy).effect, "allow");
});

test("matches command patterns against the full target string", () => {
  const decision = evaluateAction(action("command_run", "sudo apt update"), {
    rules: [{ actionType: "command_run", pattern: "sudo *", effect: "deny" }],
    defaultEffect: "allow",
  });

  assert.equal(decision.effect, "deny");
  assert.equal(decision.matchedRules.length, 1);
});

test("requires the pattern to match the full target, including trailing newlines", () => {
  const decision = evaluateAction(action("command_run", "sudo apt update\n"), {
    rules: [{ actionType: "command_run", pattern: "sudo apt update", effect: "deny" }],
    defaultEffect: "allow",
  });

  assert.equal(decision.effect, "allow");
  assert.equal(decision.usedDefault, true);
});
