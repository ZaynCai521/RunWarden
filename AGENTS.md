# AGENTS.md

## 项目说明

RunWarden 是一个使用 TypeScript 实现的跨 Agent 策略审计与监管项目。第一版以插件形式接入 Codex，后续会陆续支持其他的Agent。对当前能力的描述必须以源码、自动化测试和现行工程文档为依据；计划和 Agent 声明不能证明某项能力已经实现。区分已验证事实、已确认决定、未验证假设和 Agent 建议。

## 默认工作流

Human 指定的仓库任务默认使用 [Work Ability v1](.agents/skills/work-ability-v1/SKILL.md)，由该 Skill 规定任务分支、后续事项、Agent 错误记录以及 Git、Commit 和 PR 交付流程。Human 明确要求不加载 Skill 时，遵循该次指令。

## Spec 使用规则

- 普通任务和 PR 默认不要求 Active Spec。
- 只有 Human 明确要求编写 Spec 时才新建；只有 Human 明确选择并批准现有 Spec 时才采用。未收到明确要求时，不主动为 PR 起草或选择 Spec。
- PR Spec 使用 [docs/specs/pr-spec.md](docs/specs/pr-spec.md) 的格式，Active Spec 放在 docs/specs/active/ 下；首次需要时可以创建该目录。
- 实施前完整阅读当前批准的 Active Spec，只处理批准的 Scope，并按 Commit Plan 顺序工作。
- Spec 与代码、测试或其他批准要求冲突时，停止扩大实现，向 Human 提供证据、影响和选项。不得为迎合实现而修改 Spec 的 Scope、Commit Plan 或验收条件。
