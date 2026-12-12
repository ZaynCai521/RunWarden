---
name: work-ability
description: Default workflow for Human-specified repository tasks; apply the repository's Git commit and GitHub pull request conventions when requested.
---

# Work Ability

Complete the task currently specified by the Human. A task may involve a single code or documentation change, or may include local commits or publishing to GitHub; a PR or Active Spec is not required in advance.

## Implementation principles

- Keep the implementation within the bounds of the current explicit request and use the smallest complete solution that meets it. Avoid unrelated features, duplicate code, and abstractions without a practical need.
- Balance simplicity with readability, clear module boundaries, verifiable behavior, and maintainability. Do not sacrifice these qualities merely to reduce line count.
- Before implementation, inspect the relevant source, tests, and engineering conventions. Prefer reusing or extending existing logic when it fits the request, and avoid duplicating equivalent behavior. If existing logic does not fit or reuse would introduce unnecessary coupling, choose a clearer, more maintainable approach and explain why.
- Keep future changes maintainable by preserving clear boundaries. Do not implement unrequested future features or build complex architecture that the current request does not need.

## Task branches

Start each new independent task from the latest `origin/main` on a dedicated task branch. Keep a change set on the same branch from the start of work until its PR is merged or the task is explicitly canceled. Continue follow-up changes and CI fixes for the same PR on that branch. Do not reuse a branch from a merged task for new work.

Before writing any files, check the current branch, worktree, relevant local and remote branches, and PR status. Preserve and review all existing uncommitted changes; do not overwrite or discard the Human's work. If the current branch clearly belongs to the same unfinished change set, continue on it. If currently on `main`, first confirm there are no uncommitted changes that need to be preserved, then sync with the latest `origin/main` and create a dedicated task branch. If on another task branch, if unrelated uncommitted changes exist, or if branch ownership or PR status is unclear, stop before writing and ask the Human. Do not switch branches or clean up changes automatically.

A change set is complete once its PR is merged. Follow the post-merge cleanup procedure below: delete only the remote and local task branches for that PR, then run `git fetch -p`. Do not delete other branches or worktrees.

## Follow-up tracking

When an issue needs to be recorded and scheduled for later work, create a GitHub Issue in the repository. Briefly document the background and evidence, the expected outcome or next step, and any known acceptance criteria. Apply existing repository labels as appropriate, and include the Issue link in the response.

An Issue tracks work that is explicitly deferred; it does not replace work within the current task scope or a required decision from the Human about safety, authorization, or scope. Follow the Human's instruction if they explicitly ask not to create an Issue for now.

## Agent mistakes

When you discover that you violated an explicit repository rule, or the Human points out a reusable deviation from a rule, first correct the current task. Then record the facts, source, occurrence count, and evidence in [Agent Mistakes](../../../agent-mistakes.md). That file is a non-normative record; entries the Human has not adopted must not be treated as new requirements.

## Git commit

Create the required local commit or commits on the dedicated branch according to the current task. After committing, keep the work local unless the Human explicitly authorizes publishing; creating a commit does not authorize pushing, creating or updating a PR, or merging. Use an English commit title in the format `<type>(<scope>): <description>`, for example:

Before each commit (including amend), review the complete staged diff and list the files included, the main change in each file, and the overall scope to the Human. Then pause for the Human to explicitly approve that specific set of changes. A request to complete the task or create a commit does not replace approval of the commit scope. If the staged content changes after approval, present it again and wait for approval. Commit directly only if the Human explicitly asks to skip this approval for the current task.

- `feat(work-ability): add task execution guidance`
- `doc(agents): clarify task routing`
- `fix(github): reuse the matching pull request`

Write the body in English. Describe the behavior change and necessary context, with each sentence in its own paragraph and a blank line between paragraphs; usually use three or four paragraphs. Include only what is needed to understand the change. Do not list files, investigation steps, or temporary execution results. The commit must match the actual changes.

The PR CI commit-message lint requires a title in the `<type>(<scope>): <description>` format, a blank line after the title, and at least one non-empty body line. If a check fails, locate the commit identified by CI and amend only its message to meet the format. For complex tasks, usually keep three or four body paragraphs. Do not use that amend to change other commits, rebase, or squash. If the commit has already been pushed, do not force-push after amending; stop and report that the remote branch needs updating and the current limitation.

## Test environment and commands

Python tests and checks in this repository use the Conda `rward` environment. The Conda executable is `/home/user1/miniconda3/condabin/conda`; prefix commands with `/home/user1/miniconda3/condabin/conda run -n rward`. Do not rely on `conda`, `python`, or `ruff` being on the current shell's `PATH`.

Node.js is installed with nvm under WSL/Linux. The currently available path is `/home/user1/.nvm/versions/node/v24.18.0/bin`. Before running npm, Vite, or TypeScript commands, put it at the front of `PATH` in the current shell:

```bash
export PATH="/home/user1/.nvm/versions/node/v24.18.0/bin:$PATH"
node --version
npm --version
```

Confirm that both `node` and `npm` resolve to that Linux directory before running them. Even when invoking `npm` directly from that directory, set `PATH` first so npm's shebang and build scripts can find Linux `node`. Do not invoke `node.exe`, Windows-side `npm`, or Windows Node paths under `/mnt/...`. If a message such as “WSL 1 is not supported” appears, first check command resolution paths; do not infer from that message that the current environment is WSL 1.

## WSL E2E testing

For work performed inside the prepared E2E WSL, use the `GPT-6 Luna` model with `medium` reasoning effort. Select it before starting the WSL-side test work.

When the Human specifies a prepared WSL E2E environment and asks to run tests or experiments, first read the [E2E testing reference](references/e2e-testing.md), then connect, transfer the current worktree, and perform the requested task. This process does not create or reinstall WSL, install the full base toolchain, or invoke the archived multi-role workflow.

## Git and gh execution

Before running any local `git` or `/usr/bin/gh` command—including read-only checks, local commits, pushes, and PR operations—request runtime sandbox-external permission directly and follow the runtime permission process. Do not first try the command in the restricted sandbox and fall back after a permission error. If permission review rejects the request or permission is unavailable, stop and report it; do not bypass the review or use another method.

## Pull request title and description

When the Human asks to create or update a PR, provide a separate PR title. Use the same `<type>(<scope>): <description>` format as for Git commit titles.

The PR body must contain only the following three sections. Do not repeat the PR title in the body:

Match the level of detail to the task's scope, complexity, and risk. Keep simple, localized changes concise. For changes that span modules, substantially change behavior, or have notable integration effects, include the context, behavior, and compatibility impact needed for review. Do not repeat information or add unrelated implementation details just to make the body longer.

```markdown
## Summary

State the goal, result, and relevant context at a level appropriate to the change.

## Changes

- Describe the substantive changes with enough detail to review; group related items.

## Integration Scope

Explain affected boundaries, callers, and compatibility or rollout implications when relevant.
```

Write the PR title and body in English. List the main changes as bullets under `Changes`, and fill all three sections with information relevant to the task.

## Push and GitHub PR

After local commits are complete, wait for the Human to explicitly authorize publishing. Only after receiving that instruction may you use local `git` and `/usr/bin/gh` to push the branch and create or reuse a Draft PR. Do not automatically push, mark a PR Ready, merge, or enable auto-merge. JSON, Gate, and Verification artifacts are not required.

1. Verify the repository, current branch, target remote branch, and PR base. If the Human has not specified the target and it cannot be reliably inferred from the task, report the missing target information first.
2. Use a regular push to send the current HEAD to the specified remote branch, for example `git push <remote> HEAD:<head-branch>`. Do not force-push or rewrite history.
3. Run `/usr/bin/gh pr list --state open --head <head-branch> --base <base-branch> --json number,title,url` to find open PRs for that head and base. If exactly one exists, reuse it and update its title and body; if none exists, create a Draft PR. If multiple matches exist, stop and report the ambiguity. For a new or updated PR, use the formats above and place the body in a temporary Markdown file, then remove the file after the command completes.
4. After pushing, query and monitor the PR's actual CI status until checks complete or a failure appears. Use `/usr/bin/gh pr checks` or an equivalent command. Report only results visible on GitHub; do not infer that CI passed from workflow files. If checks fail, report the failing items. Keep subsequent fixes on the same branch and wait for the Human's explicit authorization before pushing again.
5. After CI completes, report the results and wait for the Human to review them on GitHub. Only after the Human explicitly confirms the checks passed, provide the proposed Squash and Merge commit message for review; do not merge yet.
6. If the PR contains exactly one commit, reuse that commit's title and body for the squash commit, keeping the body unchanged. End the title with the actual PR number in the form `(#<PR-number>)`, unless it already has that suffix. If the PR contains multiple commits, use `<type>(<scope>): <description> (#<PR-number>)` as the title and the Human-approved squash body as the body. Regardless of commit count, merge with Squash and Merge only after the Human approves the commit message and explicitly asks to merge. If the PR is still a Draft, mark it Ready only after that merge instruction, as part of the authorized merge.
7. After confirming that GitHub shows the PR was merged, first delete the remote task branch for that PR. If the remote branch still exists, delete it with `git push <remote> --delete <head-branch>`; if GitHub deleted it automatically, confirm that it no longer exists. Then switch to local `main` and fast-forward it from `origin/main` only. After that succeeds, delete the merged local task branch and run `git fetch -p` once. If the merge did not succeed, remote branch deletion is unclear, updating `main` fails, or you cannot confirm the task branch was merged, stop cleanup and report the state. Do not merge automatically or delete any other branch or worktree.
