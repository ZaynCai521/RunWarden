---
name: work-ability-v1
description: Default workflow for Human-specified repository tasks; apply the repository's Git commit and GitHub pull request conventions when requested.
---

# Work Ability v1

按 Human 当前指定的任务完成仓库工作。任务可以是单项代码或文档修改，也可以包含本地提交或 GitHub 发布；不要求先有 PR 或 Active Spec。

## Task branches

一个 Human 指定的变更集从开始修改到其 PR 合并或任务明确取消，默认使用同一个专用分支。分析、实现、后续修改、Commit、Push 和 PR 操作属于同一变更集的不同阶段，不因阶段变化另开分支。

开始文件写入前，检查当前分支、工作区、相关本地和远端分支及 PR 状态。若当前分支明确对应同一项尚未完成的变更集，继续使用并保留该变更集已有的未提交修改。若当前在 main，先查找是否已有明确对应同一变更集且尚未合并的分支；没有可复用分支时，只有 Human 已授权本次使用分支或明确要求新分支，才从最新 origin/main 创建并切换。当前位于其他任务分支、存在无关未提交修改或分支归属和 PR 状态无法确定时，停止写入并向 Human 确认，不自动切换或新建分支。

PR 合并后该变更集完成；新的独立任务从最新 main 开始，不复用已合并的旧分支。不得擅自删除 branch/worktree、reset、clean、restore 用户内容或 force-push。

## Follow-up tracking

不要把新发现的问题、待解决事项或以后需要执行的操作记入本地 TODO 文件。需要留存并安排后续处理时，在 GitHub 仓库中创建 Issue，简明记录背景和证据、期望结果或下一步，以及已知验收条件。Human 明确要求暂不创建 Issue 时，遵循该要求。

Issue 用于明确留待后续的事项，不能替代完成当前任务范围内的工作，也不能代替必须向 Human 确认的安全、范围或授权决定。

## Documentation sync

根据当前 TypeScript 实现、自动化测试和已批准的 Active Spec 更新相关工程文档。不要把计划或历史资料写成当前能力。文档变更不得擅自改变 Active Spec 的 Scope、Commit Plan 或验收条件；遇到冲突时先向 Human 报告。

## Agent mistakes

发现 Agent 在仓库任务中违反了适用规则或发生了可复用的工作偏差时，先纠正当前任务中的问题，再将有证据支持的情况记录到仓库根目录的 agent-mistakes.md。记录应说明适用规则及来源、实际偏差、确认次数、证据、修正情况和 Human 决定或待处理状态。

只记录已确认的事实；推测或尚未确认的规则差异必须明确标为待判断。该文件是非规范性记录，记录本身不能新增任务规则或改变范围；只有 Human 明确采纳的内容才可转为 Skill、AGENTS.md、工程规范或检查门禁。

## Git commit

只有 Human 当前指令包含创建提交时才创建本地 Git commit。提交标题使用英文，格式为 type(scope): description。正文使用英文，说明行为变化及必要背景；每句话单独成段，段落之间空一行，通常三到四段。正文只保留理解变化所需的内容，不罗列文件或临时执行结果。

不得 amend、rebase、squash 或以其他方式改写历史，除非 Human 明确授权。

## TypeScript validation

目标项目的 TypeScript 运行时、包管理器和验证脚本尚未在本 Skill 中指定。确定工具链后，依据项目配置和 CI 使用其声明的命令；不要预设 npm、pnpm、yarn、bun 或具体测试框架。不得将未运行、失败或无法确认的检查报告为通过。

## WSL E2E testing

当 Human 指定已准备好的 RunWarden E2E WSL 并要求执行测试或实验时，先阅读 [E2E testing reference](references/e2e-testing.md)，再连接、传输源码和运行任务。此流程不创建或重装 WSL，也不调用已暂停的多角色工作流。

## Git and GitHub execution

Git、GitHub 和 PR 操作必须得到当前任务授权，并遵循当前运行环境的权限流程。权限审核拒绝或权限不可用时停止并报告，不得绕过审核。未经 Human 授权，不得创建提交、Push 或创建/更新 PR。

## Pull request title and description

Human 要求创建或更新 PR 时，单独提供 PR 标题。标题使用 type(scope): description 格式。

PR 正文只使用以下三个小节，不要在正文中重复 PR 标题。内容详略应匹配改动的范围、复杂度和风险；Changes 用项目符号列出主要改动。标题和正文使用英文。

## Summary

State the goal, result, and relevant context at a level appropriate to the change.

## Changes

- Describe the substantive changes with enough detail to review; group related items.

## Integration Scope

Explain affected boundaries, callers, and compatibility or rollout implications when relevant.

## Push and GitHub PR

只有 Human 指定的任务包含发布时，才推送分支并创建或更新 PR。

1. 核对仓库、当前分支、目标远端分支和 PR base；目标无法可靠判断时先向 Human 确认。
2. 使用普通 Push；不得 force-push 或改写历史。
3. 查询同一 head/base 的开放 PR。恰好有一个时复用；没有时创建；有多个匹配项时停止并报告歧义。
4. 创建或更新 PR 时使用上方规定的标题和正文结构。
