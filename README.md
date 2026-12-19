<p align="center">
  <img src="logo.png" alt="RunWarden" width="180">
</p>

<h1 align="center">RunWarden</h1>

<p align="center">English · <a href="README.zh-CN.md">简体中文</a></p>

RunWarden lets you set one policy for **Codex, Claude Code and Antigravity CLI**. Its plugins check supported
tool calls before execution and write a local audit log. You can block reads of `.env`,
request review before changes to a build file, or trace which agent ran a command.

All three plugins use the same TypeScript policy engine. They differ in how they request approval.

| Policy | Codex | Claude Code | Antigravity CLI |
| --- | --- | --- | --- |
| `allow` | Keep native permission checks | Keep native permission checks | Keep native permission checks |
| `warn` | Show a warning and keep native checks | Show a warning and keep native checks | Log a warning and keep native checks |
| `ask` | Show a review message only | Request approval in the native permission dialog | Force a native approval prompt |
| `deny` | Block the call | Block the call | Block the call |

For mandatory blocking in Codex, use `deny`. In unattended Claude Code sessions, a request
can be denied if no permission handler is available.

## Install from source

Install Git, Node.js 22 or newer, npm, and the CLI you want to use (`codex`, `claude` or `agy`).
Make sure they are on your `PATH`. Build the plugin packages once.

```bash
git clone https://github.com/ZaynCai521/RunWarden.git
cd RunWarden
npm ci
npm run build
```

Run the commands for the desired plugins from the repository root. Keep the checkout
and its build output available for the local marketplaces.

### Codex

```bash
npm run codex:install
npm run codex:status
```

Open `/plugins` in Codex and review and trust RunWarden's hooks. The status command reports
the plugin state, policy path and audit file count. To use a custom Codex profile, set
`CODEX_HOME` or pass `-- --codex-home <directory>` to the Codex npm commands.

### Claude Code

```bash
npm run claude:install
claude plugin list
```

Check that `runwarden@runwarden` is enabled. Start a new Claude Code session and open
`/plugins` to inspect it.

### Antigravity CLI

Use `agy` 1.5.22 or newer for result summaries. Run the following from the repository root.

```bash
npm run antigravity:install
npm run antigravity:status
```

Check that `runwarden` is enabled and start a fresh interactive session. The plugin uses
`force_ask` even for previously allowed tools. A declined request can leave only an
`approval_requested` decision. Missing results alone cannot establish rejection.
The plugin returns a reason for `warn`, but CLI 1.6.0 showed no separate warning.
Check the audit log. A hook that fails to start or times out cannot guarantee blocking.

## Configure a policy

Edit **`~/.runwarden/policy.yaml`**. All three plugins read this user-level file before each
recognized tool call, including outside Git repositories. A policy loading or evaluation
error blocks that call. There are no project-level overrides.

On first install, RunWarden copies the legacy `$CODEX_HOME/runwarden/policy.yaml`
(default `~/.codex/runwarden/policy.yaml`) if present. Otherwise it copies
[the bundled policy](config/policy.yaml). The installer preserves existing files.
Set `CODEX_HOME` before installing to migrate a custom profile. Hooks fall back to the
legacy file if the shared file is missing. When upgrading from the Codex-only version,
reinstall the Codex plugin to pick up shared policies.

### Try all four decisions

This example uses harmless commands. Merge the four command patterns into the corresponding
lists in your existing `commands` section. Keep your existing rules and avoid duplicate YAML keys.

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

In an agent session, ask the agent to run each of the following commands separately,
using Bash or Antigravity’s `run_command` and the exact text shown. Typing them directly in your terminal
does not trigger plugin hooks.

| Command | Expected result |
| --- | --- |
| `echo rw-allow` | No RunWarden prompt |
| `echo rw-warn` | Warning (audit only in Antigravity CLI 1.6.0), then normal permission checks |
| `echo rw-ask` | Codex shows a message. In interactive Claude Code or Antigravity CLI, try approving once and declining once. |
| `echo rw-deny` | RunWarden blocks execution |

If a result differs, check the recorded command string and any other matching rules.
Remove the test patterns when finished.

### How matching works

- Under `files`, combine an effect with `_read`, `_write` or `_delete`. Under `commands`,
  use the effect alone. Each key takes a list of patterns.
- Patterns match the entire target and are case-sensitive. `*` matches any number of
  characters, including `/`. `?` matches one character. Paths inside the session working
  directory are relative to it. Outside paths are absolute.
- Each action uses `default_effect` if no rule matches. When several rules or actions
  apply to one call, the strictest decision wins in the order `deny > ask > warn > allow`.

## Coverage and limits

| Plugin | Tools checked |
| --- | --- |
| Codex | `Bash`, `apply_patch`, mapped filesystem MCP tools |
| Claude Code | `Bash`, `Read`, `Write`, `Edit`, `NotebookEdit`, mapped filesystem MCP tools |
| Antigravity CLI | `read_file`, `write_file`, `edit_file`, `run_command`, mapped filesystem MCP tools (lazy and eager) |

**File rules only cover mapped file operations.** Bash is checked as a command string.
For example, `deny_read: [".env"]` alone does not block `cat .env` in Bash.
Unmapped tools are logged as `unknown_tool` and remain subject to native permissions.

<details>
<summary>Supported filesystem MCP tool-name suffixes</summary>

`read_file`, `read_text_file`, `read_media_file`, `read_multiple_files`, `get_file_info`,
`list_directory`, `list_directory_with_sizes`, `directory_tree`, `search_files`,
`write_file`, `edit_file`, `append_file`, `create_file`, `create_directory`,
`delete_file`, `move_file`, `copy_file`

</details>

## Local audit dashboard

After `npm ci` and `npm run build`, run `npm run dashboard` from the repository root. To use the shortcut from any directory, run `npm link` once from the repository root, then use `rward dashboard`. Installing an agent plugin alone does not register the command.

Open the full URL printed in the terminal. Press Ctrl+C to stop the server. It listens on `127.0.0.1` only. Keep the URL private because its temporary token grants read access to audit data for all local projects. Plugins run independently of the dashboard.

- **Overview** starts with today's activity. Filter by project, agent and local time, then click a metric to inspect calls. The launch directory appears by name when matched. Other workspaces use a hash prefix.
- **Activity** supports command, path, tool, rule and session searches. Open a row for individual target decisions, response summaries and raw JSON. Returned means a result was observed. Missing outcomes remain Unconfirmed.
- **Sessions** groups calls by project, agent and session. Inspect the timeline, file requests and commands for calls in range. The observed span covers their first and last events. File requests do not prove changes or capture unobserved shell side effects.

Live checks for updates every three seconds while the page is visible. The dashboard loads local JSONL in memory and filters in the browser. It reports the number of malformed, incomplete or unsupported records skipped.

## Inspect the audit log

RunWarden appends JSONL records grouped by workspace and session.

| Platform | Audit directory |
| --- | --- |
| Linux / macOS | `$XDG_STATE_HOME/runwarden/audit/` or `~/.local/state/runwarden/audit/` |
| Windows | `%LOCALAPPDATA%\RunWarden\audit\` |

For example, on Linux or macOS, locate the log containing the test commands.

```bash
grep -r -l 'echo rw-' "${XDG_STATE_HOME:-$HOME/.local/state}/runwarden/audit"
```

Correlate `policy_decision` with `tool_result` or `tool_failure` (Claude Code and Antigravity CLI) using
`agent`, `sessionId` and `toolUseId`. A decision alone does not prove execution.

In Claude Code, `approval_requested` records a request. On the next prompt, turn stop or
session exit, RunWarden checks the local transcript for matching explicit user rejections
and records `approval_rejected`. Missing transcripts, missing structured denial fields
or abrupt exits can leave a request unresolved.

The audit log omits prompt text, redacts common credential patterns from targets and stores
response summaries and digests. Treat logs as sensitive because command arguments and paths
may still reveal private information.

## Uninstall

Close the relevant agent sessions and run the matching command from the repository root.

| Plugin | Command |
| --- | --- |
| Codex | `npm run codex:uninstall` |
| Claude Code | `npm run claude:uninstall` |
| Antigravity CLI | `npm run antigravity:uninstall` |

All commands remove the plugin and any associated marketplace registration while keeping policies
and audit logs. The Claude Code command also removes RunWarden versions marked orphaned
under `$CLAUDE_CONFIG_DIR/plugins/cache/runwarden/runwarden` (default config directory
`~/.claude`). Direct Claude CLI uninstallation skips this cleanup.

## License

[Apache License 2.0](LICENSE)
