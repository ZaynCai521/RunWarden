<p align="center">
  <img src="logo.png" alt="RunWarden" width="180">
</p>

<h1 align="center">RunWarden</h1>

<p align="center"><a href="README.md">English</a> · 简体中文</p>

RunWarden 让你用一份策略管理 **Codex、Claude Code 和 Antigravity CLI** 的工具调用。插件会在受支持的工具执行前检查策略，并将审计日志保存在本机。你可以禁止文件工具读取 `.env`，要求修改构建配置前先确认，也可以通过日志追溯哪个智能体执行了某条命令。

三个插件共用同一个 TypeScript 策略引擎，审批交互有所区别。

| 策略 | Codex | Claude Code | Antigravity CLI |
| --- | --- | --- | --- |
| `allow` | 保留原生权限检查 | 保留原生权限检查 | 保留原生权限检查 |
| `warn` | 显示警告，保留原生权限检查 | 显示警告，保留原生权限检查 | 记录警告，保留原生权限检查 |
| `ask` | 仅显示审核提示 | 弹出原生权限确认框，请求审批 | 强制弹出原生审批框 |
| `deny` | 阻止执行 | 阻止执行 | 阻止执行 |

如果需要在 Codex 中强制阻止某项操作，请使用 `deny`。Claude Code 在无人值守模式下，如果没有可处理审批请求的程序，可能会拒绝该调用。

## 从源码安装

先安装 Git、Node.js 22 或更高版本、npm，以及你要使用的命令行工具（`codex`、`claude` 或 `agy`）。确认这些命令都在 `PATH` 中。以下步骤会一次性构建三个插件包。

```bash
git clone https://github.com/ZaynCai521/RunWarden.git
cd RunWarden
npm ci
npm run build
```

在仓库根目录执行对应的安装命令。请保留仓库目录和构建产物，供本地插件市场使用。

### Codex

```bash
npm run codex:install
npm run codex:status
```

在 Codex 中打开 `/plugins`，检查并信任 RunWarden 的 Hook。状态命令会显示插件状态、策略文件路径和审计日志文件数量。如需指定 Codex 配置目录，可以设置 `CODEX_HOME`，或在上述 npm 命令后追加 `-- --codex-home <目录>`。

### Claude Code

```bash
npm run claude:install
claude plugin list
```

确认 `runwarden@runwarden` 已启用。新开一个 Claude Code 会话，输入 `/plugins` 查看插件。

### Antigravity CLI

要记录执行结果摘要，请使用 `agy` 1.5.22 或更高版本。在仓库根目录运行以下命令。

```bash
npm run antigravity:install
npm run antigravity:status
```

确认 `runwarden` 已启用后，新开交互会话。插件通过 `force_ask` 对已授权的工具也请求审批。用户拒绝后可能只留下 `approval_requested` 记录，不能仅凭缺少执行结果判定用户拒绝。插件会返回 `warn` 原因，但实测 CLI 1.6.0 未单独显示警告，请查看审计日志。Hook 无法启动或超时时不能保证拦截。

## 配置策略

编辑 **`~/.runwarden/policy.yaml`**。三个插件在每次调用已识别的工具前都会读取这份用户级策略，在 Git 仓库之外同样生效。如果策略加载或求值出错，插件会阻止本次调用。当前不支持项目级策略覆盖。

首次安装时，如果存在旧版策略 `$CODEX_HOME/runwarden/policy.yaml`（默认路径为 `~/.codex/runwarden/policy.yaml`），安装程序会复制该文件。否则会复制[仓库自带的策略](config/policy.yaml)。已有文件会保留。如需迁移自定义配置目录中的旧策略，请先设置 `CODEX_HOME`。共享文件缺失时，Hook 会尝试读取旧路径。从仅支持 Codex 的版本升级时，请重新安装 Codex 插件以使用共享策略。

### 验证四种策略

下面的示例使用无副作用的命令。测试时，只需将四条命令模式分别加入现有 `commands` 下对应的列表。保留原有规则，避免在 YAML 中重复定义同一个键。

```yaml
default_effect: allow

files:
  deny_read: [".env"]
  ask_write: ["pyproject.toml"]
  deny_delete: ["data/raw/*"]

commands:
  allow: ["echo rw-allow"]
  warn: ["echo rw-warn"]
  ask: ["echo rw-ask"]
  deny: ["echo rw-deny"]
```

在智能体会话中，请智能体使用 Bash 或 Antigravity 的 `run_command` 工具，按下表原样逐条执行命令。直接在普通终端输入命令不会触发插件 Hook。

| 命令 | 预期结果 |
| --- | --- |
| `echo rw-allow` | RunWarden 不显示提示 |
| `echo rw-warn` | 记录警告（Antigravity CLI 1.6.0 仅在日志中可见），继续原生权限检查 |
| `echo rw-ask` | Codex 显示提示。使用交互式 Claude Code 或 Antigravity CLI 时，可分别尝试批准和拒绝。 |
| `echo rw-deny` | RunWarden 阻止执行 |

如果结果与预期不同，请查看日志中实际收到的命令字符串，并检查是否命中了其他规则。测试结束后可移除这四条测试规则。

### 规则如何匹配

- 在 `files` 下，将策略名与 `_read`、`_write` 或 `_delete` 组合成键名。在 `commands` 下直接使用策略名。每个键对应一个模式列表。
- 模式匹配完整目标，区分大小写。`*` 可以匹配任意数量的字符，包括路径分隔符 `/`。`?` 匹配单个字符。会话工作目录内的文件使用相对路径，目录外的文件使用绝对路径。
- 每个操作没有命中规则时，使用 `default_effect`。一次工具调用命中多条规则或涉及多个操作时，按 `deny > ask > warn > allow` 的顺序采用最严格的结果。

## 支持范围与限制

| 插件 | 检查的工具 |
| --- | --- |
| Codex | `Bash`、`apply_patch`、已映射的文件系统 MCP 工具 |
| Claude Code | `Bash`、`Read`、`Write`、`Edit`、`NotebookEdit`、已映射的文件系统 MCP 工具 |
| Antigravity CLI | `read_file`、`write_file`、`edit_file`、`run_command`、已映射的文件系统 MCP 工具（延迟和直接调用） |

**文件规则仅覆盖已映射的文件操作。** RunWarden 按命令字符串检查 Bash。例如，单独配置 `deny_read: [".env"]` 无法阻止 Bash 执行 `cat .env`。未映射的工具会被记录为 `unknown_tool`，继续由智能体原生权限机制处理。

<details>
<summary>支持的文件系统 MCP 工具名称后缀</summary>

`read_file`, `read_text_file`, `read_media_file`, `read_multiple_files`, `get_file_info`,
`list_directory`, `list_directory_with_sizes`, `directory_tree`, `search_files`,
`write_file`, `edit_file`, `append_file`, `create_file`, `create_directory`,
`delete_file`, `move_file`, `copy_file`

</details>

## 本地审计控制台

在仓库根目录执行过 `npm ci` 和 `npm run build` 后，运行 `npm run dashboard`。如需在任意目录使用简写命令，可在仓库根目录执行一次 `npm link`，然后运行 `rward dashboard`。仅安装 Agent 插件不会注册该命令。

在浏览器中打开终端打印的完整地址，按 Ctrl+C 停止服务。控制台只监听本机 `127.0.0.1`，地址中的临时令牌可以读取本机所有项目的审计数据，请勿分享。插件不依赖控制台运行。

- **Overview** 默认显示今天的活动。可切换项目、Agent 和本地时间范围，点击指标查看对应调用。启动目录匹配的项目显示目录名，其他项目显示工作目录哈希前缀。
- **Activity** 可按命令、路径、工具、规则和会话搜索或筛选。点击一行查看各目标决策、响应摘要和原始 JSON。Returned 仅表示收到返回事件。没有明确后续记录时显示 Unconfirmed。
- **Sessions** 按项目、Agent 和会话分组，展示筛选范围内的调用时间线、文件请求及命令。观测跨度取所选调用的首尾事件时间。文件请求不代表文件已实际变更，也不含 Shell 内部未观测到的行为。

Live 开启时，前台页面每 3 秒检查一次更新。控制台在内存中读取本机 JSONL，筛选在浏览器内完成。损坏、不完整或不支持的记录会跳过并显示数量。

## 查看审计日志

RunWarden 按工作目录和会话分组，以 JSONL 格式追加记录。

| 平台 | 审计日志目录 |
| --- | --- |
| Linux / macOS | `$XDG_STATE_HOME/runwarden/audit/`，未设置时使用 `~/.local/state/runwarden/audit/` |
| Windows | `%LOCALAPPDATA%\RunWarden\audit\` |

在 Linux 或 macOS 上，可以用以下命令查找包含上述测试命令的日志文件。

```bash
grep -r -l 'echo rw-' "${XDG_STATE_HOME:-$HOME/.local/state}/runwarden/audit"
```

通过 `agent`、`sessionId` 和 `toolUseId`，可以将策略决策 `policy_decision` 与执行结果 `tool_result` 或 Claude Code 和 Antigravity CLI 的失败记录 `tool_failure` 关联起来。单凭策略决策无法确认工具是否实际执行。

在 Claude Code 中，`approval_requested` 表示已请求审批。下次提交提示、回合结束或会话退出时，RunWarden 会核对本机会话记录，确认用户明确拒绝了对应的调用后，补写 `approval_rejected`。会话记录缺失、客户端未提供结构化拒绝字段或会话异常退出时，审批结果可能无法确认。

审计日志不记录提示词正文，会对目标中的常见凭据格式脱敏，并保存工具响应的摘要和哈希值。命令参数和路径仍可能包含敏感信息，请妥善保管日志。

## 卸载

先关闭对应的智能体会话，再从仓库根目录执行相应命令。

| 插件 | 卸载命令 |
| --- | --- |
| Codex | `npm run codex:uninstall` |
| Claude Code | `npm run claude:uninstall` |
| Antigravity CLI | `npm run antigravity:uninstall` |

三条命令都会移除对应插件及其关联的市场注册，保留策略与审计日志。Claude Code 卸载命令还会清理 `$CLAUDE_CONFIG_DIR/plugins/cache/runwarden/runwarden` 下已被 Claude Code 标记为废弃的 RunWarden 版本。默认配置目录为 `~/.claude`。直接使用 Claude CLI 卸载会跳过这一步清理。

## 许可证

[Apache License 2.0](LICENSE)
