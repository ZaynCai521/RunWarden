# AGENTS.md

## Project overview

RunWarden is a TypeScript project for cross-agent policy auditing and oversight. The first release integrates with Codex as a plugin, with support for other agents planned later. Descriptions of current capabilities must be based on source code, automated tests, and current engineering documentation; plans and Agent statements do not prove that a capability has been implemented. Distinguish verified facts, confirmed decisions, unverified assumptions, and Agent suggestions.

## Reference to the legacy Python project

When the `RunWarden-py` symlink exists at the repository root, it points to the earlier Python project. Later tasks may use that link to refer to its behavior and design, then select what to migrate based on the scope specified by the Human and reimplement it in TypeScript in this repository.

The legacy Python project is for reference only and does not mean that the current TypeScript project has the same capabilities. Descriptions of current capabilities must still be based on this repository's TypeScript source code, automated tests, and current engineering documentation. Do not modify the project through that link unless the Human explicitly asks.

## Default workflow

Repository tasks specified by the Human use the `work-ability` Skill by default. Load it by name. It defines task branches, follow-up work, Agent mistake records, and Git, commit, and PR delivery procedures. Follow the specific instruction if the Human explicitly asks not to load the Skill.

This repository's Agent Mistakes log is [agent-mistakes.md](agent-mistakes.md).

## Test environment and commands

Python tests and checks use the Conda `rward` environment. The Conda executable is `/home/user1/miniconda3/condabin/conda`; prefix commands with `/home/user1/miniconda3/condabin/conda run -n rward`. Do not rely on `conda`, `python`, or `ruff` being on the current shell's `PATH`.

Node.js is installed with nvm under WSL/Linux. The currently available path is `/home/user1/.nvm/versions/node/v24.18.0/bin`. Before running npm, Vite, or TypeScript commands, put it at the front of `PATH` in the current shell:

```bash
export PATH="/home/user1/.nvm/versions/node/v24.18.0/bin:$PATH"
node --version
npm --version
```

Confirm that both `node` and `npm` resolve to that Linux directory before running them. Even when invoking `npm` directly from that directory, set `PATH` first so npm's shebang and build scripts can find Linux `node`. Do not invoke `node.exe`, Windows-side `npm`, or Windows Node paths under `/mnt/...`. If a message such as “WSL 1 is not supported” appears, first check command resolution paths; do not infer from that message that the current environment is WSL 1.

## Prepared WSL E2E environment

When the Human specifies the prepared RunWarden E2E WSL and asks to run tests or experiments, follow the E2E procedure in the global `work-ability` Skill. Transfer the current worktree to `/home/e2e/RunWarden`. Before running a task, check the actual Python, Conda, Node, project dependencies, and application installation required by the tests. The base toolchain readiness status does not mean RunWarden or Managed Hook is installed or that a specific test is ready.

## Implementation principles

- Keep the implementation within the bounds of the current explicit request and use the smallest complete solution that meets it. Avoid unrelated features, duplicate code, and abstractions without a practical need.
- Balance simplicity with readability, clear module boundaries, verifiable behavior, and maintainability. Do not sacrifice these qualities merely to reduce line count.
- Before implementation, inspect the relevant source, tests, and engineering conventions. Prefer reusing or extending existing logic when it fits the request, and avoid duplicating equivalent behavior. If existing logic does not fit or reuse would introduce unnecessary coupling, choose a clearer, more maintainable approach and explain why.
- Keep future changes maintainable by preserving clear boundaries. Do not implement unrequested future features or build complex architecture that the current request does not need.

## Spec usage rules

- Active Specs are not required by default for ordinary tasks or PRs.
- Create a new Spec only when the Human explicitly requests one. Use an existing Spec only when the Human explicitly selects and approves it. Do not draft or select a Spec for a PR without that explicit instruction.
- Use the format in [docs/specs/pr-spec.md](docs/specs/pr-spec.md) for PR Specs. Store Active Specs in `docs/specs/active/`; create that directory if needed.
- Before implementation, read the entire currently approved Active Spec. Work only within its approved scope and follow its Commit Plan in order.
- If a Spec conflicts with code, tests, or other approved requirements, stop expanding the implementation and give the Human the evidence, impact, and options. Do not change the Spec's scope, Commit Plan, or acceptance criteria to accommodate the implementation.
