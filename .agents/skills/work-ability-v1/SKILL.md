---
name: work-ability-v1
description: Default workflow for Human-specified repository tasks; apply the repository's Git commit and GitHub pull request conventions when requested.
---

# Work Ability v1

按 Human 当前指定的任务完成仓库工作。任务可以是单项代码或文档修改，也可以包含本地提交或 GitHub 发布；不要求先有 PR 或 Active Spec

## Implementation principles

- 以当前明确需求为边界，采用满足需求的最小完整方案；避免无关功能、重复代码和没有实际需要的抽象。
- 简洁要兼顾可读性、清晰的模块边界、可验证的行为和后续维护；不为减少代码行数牺牲这些属性。
- 开始实现前检查相关源码、测试和工程约定。已有逻辑适合当前需求时优先复用或扩展，避免重复实现等价逻辑；若旧逻辑与需求不匹配或复用会引入不必要的耦合，则采用更清楚、可维护的方案，并说明原因。
- 从长期维护出发，为后续变化保留清晰边界；不预先实现尚未提出的功能，也不搭建当前需求不需要的复杂架构。

## Task branches

每个新的独立任务都从最新 `origin/main` 开始，并使用专用任务分支。一个变更集从开始修改到其 PR 合并或任务明确取消，始终留在同一分支；同一 PR 的后续修改和 CI 修复继续使用该分支。不得把已合并分支复用于新任务。

开始任何文件写入前，检查当前分支、工作区、相关本地/远端分支及 PR 状态。保留并核对所有现有未提交修改，不覆盖或丢弃用户内容。若当前分支明确对应同一项尚未完成的变更集，继续使用该分支；若位于 `main`，先确认没有需要保留的未提交改动，再同步最新 `origin/main` 并为新任务创建专用分支。当前位于其他任务分支、存在与本任务无关的未提交修改或分支归属/PR 状态无法确定时，停止写入并向 Human 确认，不自动切换分支或清理修改。

PR 合并后该变更集完成。按下文的合并后清理流程，只删除该 PR 对应的远端任务分支和本地任务分支，并执行一次 `git fetch -p`；不得删除其他分支或 worktree。

## Follow-up tracking

需要留存问题并安排后续处理时，在 GitHub 仓库中创建 Issue，简明记录背景和证据、期望结果或下一步，以及已知的验收条件；按需要使用仓库已有标签，并在回复中提供 Issue 链接。

Issue 用于明确留待后续的事项，不能替代完成当前任务范围内的工作，也不能代替必须向 Human 确认的安全、授权或范围决定。Human 明确要求暂不创建 Issue 时，遵循该要求。

## Agent mistakes

发现自己违反了明确的仓库规则，或 Human 指出可复用的规则偏差时，先纠正当前任务，再按 [Agent Mistakes](../../../agent-mistakes.md) 记录事实、来源、次数和证据。该文件是非规范性记录；未获 Human 采纳的条目不得当作新要求。

## Git commit

按当前任务的要求，在专用分支上创建所需的一个或多个本地提交。提交完成后，除非 Human 明确指示可以发布，否则停在本地；创建提交不代表获得 Push、创建/更新 PR 或合并的授权。提交标题使用英文，格式为 `<type>(<scope>): <description>`，例如：

默认在每次创建提交前（包括 amend）检查完整待提交 diff，并向 Human 列出本次提交涉及的文件、各文件的主要变化和整体范围；随后停下来等待 Human 对这批具体内容明确确认。Human 要求完成任务或创建提交，不代替对提交范围的确认。若确认后待提交内容发生变化，重新呈报并等待确认。Human 明确要求本次跳过此确认时，才可直接提交。

- `feat(work-ability): add task execution guidance`
- `doc(agents): clarify task routing`
- `fix(github): reuse the matching pull request`

正文使用英文，说明行为变化及其必要背景；每句话单独成段，段落之间空一行，通常三到四段。只保留理解变化所必需的内容，不罗列文件、调查过程或临时执行结果。提交内容应与实际改动一致。

PR CI 的 Commit Message lint 要求标题采用 `<type>(<scope>): <description>` 格式，标题后空一行，正文至少包含一行非空内容。发现检查失败时，定位 CI 指出的提交并 amend 该提交的信息，使其满足格式；复杂任务通常保留三到四段正文。此 amend 仅限修正 lint 指出的提交信息，不得借此改写其他提交或 rebase、squash。若该提交已推送，amend 后不得 force-push；停止并报告远端分支需要更新及当前限制。

## Test environment and commands

本仓库的 Python 测试与检查使用 Conda `rward` 环境。Conda executable 的绝对路径为 `/home/user1/miniconda3/condabin/conda`；命令前缀使用 `/home/user1/miniconda3/condabin/conda run -n rward`，不要依赖 `conda`、`python` 或 `ruff` 已在当前 shell 的 `PATH` 中。

Node.js 使用 WSL/Linux 下由 nvm 安装的版本，当前可用路径为 `/home/user1/.nvm/versions/node/v24.18.0/bin`。运行 npm、Vite 或 TypeScript 命令前，先在当前 shell 将它放到 `PATH` 最前面：

```bash
export PATH="/home/user1/.nvm/versions/node/v24.18.0/bin:$PATH"
node --version
npm --version
```

确认 `node` 和 `npm` 都解析到该 Linux 目录后，再运行对应命令。即使直接调用该目录中的 `npm`，也要先设置 `PATH`，这样 npm 的 shebang 和构建脚本才能找到 Linux `node`。不要调用 `node.exe`、Windows 侧的 `npm`，也不要使用 `/mnt/...` 下的 Windows Node 路径；若出现 “WSL 1 is not supported” 一类提示，先检查命令解析路径，不要据此判断当前环境是 WSL 1。

## WSL E2E testing

当 Human 指定已准备好的 WSL E2E 环境并要求执行测试或实验时，先阅读 [E2E testing reference](references/e2e-testing.md)，再连接、传输当前工作树并执行指定任务。此流程不负责创建或重装 WSL，也不调用归档的多角色工作流。

## Git and gh execution

调用本地 `git` 或 `/usr/bin/gh` 时，包括只读检查、本地提交、Push 和 PR 操作，在运行首条命令前直接申请运行时的沙箱外权限，并按运行环境的权限流程执行。不要先在受限沙箱内试跑，再因权限错误回退。若权限审核拒绝或权限不可用，停止并报告；不得绕过审核或改用其他方式执行。

## Pull request title and description

Human 要求创建或更新 PR 时，单独提供 PR 标题。标题使用与 Git commit 标题相同的 `<type>(<scope>): <description>` 格式。

PR 正文只写以下三个小节，不要在正文中重复 PR 标题：

描述详略应匹配任务的范围、复杂度和风险：简单、局部的改动保持精炼；跨模块、行为变化较大或集成影响明显的任务，可补充必要背景、行为结果和兼容性影响，便于评审者理解。不要为增加篇幅重复内容或加入无关实现细节。

```markdown
## Summary

State the goal, result, and relevant context at a level appropriate to the change.

## Changes

- Describe the substantive changes with enough detail to review; group related items.

## Integration Scope

Explain affected boundaries, callers, and compatibility or rollout implications when relevant.
```

PR 标题、正文及正文内容均使用英文。`Changes` 使用项目符号列出主要改动；三个小节都应填写与本次任务相关的内容。

## Push and GitHub PR

本地提交完成后，等待 Human 明确指示可以发布。只有收到该指示后，才使用本地 `git` 和 `/usr/bin/gh` 推送分支并创建或复用 Draft PR。不得自动 Push、把 PR 标记为 Ready、合并或启用 auto-merge。不要求生成 JSON、Gate 或 Verification 产物。

1. 核对仓库、当前分支、目标远端分支和 PR base。若 Human 没有指定且无法从当前任务可靠判断目标，先报告缺少的目标信息。
2. 使用普通 Push 将当前 HEAD 推送到指定远端分支，例如 `git push <remote> HEAD:<head-branch>`。不得 force-push 或改写历史。
3. 使用 `/usr/bin/gh pr list --state open --head <head-branch> --base <base-branch> --json number,title,url` 查询同一 head/base 的开放 PR。若恰好有一个，复用它并更新标题和正文；若没有，创建 Draft PR。若存在多个匹配项，停止并报告歧义。新建或更新时，标题和正文遵循上面的格式；将正文写入临时 Markdown 文件，命令结束后删除临时文件。
4. Push 后查询并观察该 PR 的实际 CI 状态，直到检查完成或出现失败；可使用 `/usr/bin/gh pr checks` 等命令。只报告 GitHub 上可见的实际结果，不依据工作流文件推断 CI 已通过。若检查失败，报告失败项；后续修复仍留在同一分支，并在再次 Push 前等待 Human 明确允许发布。
5. CI 完成后报告结果并等待 Human 在 GitHub 检查。只有 Human 明确确认检查通过后，才提供待审核的 Squash and Merge 提交信息；此时不要合并。
6. 若 PR 恰好包含一个提交，Squash 提交信息直接复用该提交的标题和正文，正文保持不变；标题需以实际 PR 编号 `(#<PR-number>)` 结尾，若已包含则不重复添加。若 PR 包含多个提交，提交标题使用 `<type>(<scope>): <description> (#<PR-number>)`，正文使用经 Human 审核通过的 Squash 提交信息正文。无论提交数量多少，只有 Human 确认提交信息无误并明确要求合并后，才执行 Squash and Merge；若 PR 仍为 Draft，仅在该合并指示之后将其标记为 Ready，以完成获准的合并。
7. 确认 GitHub 显示合并成功后，先删除该 PR 对应的远端任务分支；若远端仍有该分支，使用 `git push <remote> --delete <head-branch>` 删除，若 GitHub 已自动删除则确认它已不存在。然后切换到本地 `main`，从 `origin/main` 执行仅快进更新；更新成功后删除本地已合并的任务分支，最后执行一次 `git fetch -p`。若合并未成功、删除远端分支状态不明、更新 `main` 失败或无法确认任务分支已合并，停止清理并报告状态。不得自动合并，也不得删除其他分支或 worktree。
