<p align="center">
  <img src="logo.png" alt="RunWarden logo" width="180">
</p>

<h1 align="center">RunWarden</h1>

<p align="center">
  A TypeScript project for cross-agent policy auditing and oversight.
</p>

RunWarden provides Codex and Claude Code plugins that share one policy engine. Both require Node.js 22 or newer.

## Codex plugin

RunWarden installs as a current-user Codex plugin. It registers its bundled hooks through Codex's
plugin system and does not add project-level hooks or require the current directory to be a Git
repository.

From the repository directory, install dependencies, build the self-contained plugin package, and
run the installer:

```bash
npm install
npm run build
node integrations/codex/bin/runwarden-codex.mjs install
```

The installer uses `CODEX_HOME`, falling back to `~/.codex`. To target another Codex profile, pass
`--codex-home <directory>` to any installer command. It registers the local marketplace, installs
and verifies `runwarden@runwarden`, and initializes the shared policy.
Open Codex's `/plugins` page to review and trust RunWarden's hooks.

Use the following commands to inspect or remove the plugin:

```bash
node integrations/codex/bin/runwarden-codex.mjs status
node integrations/codex/bin/runwarden-codex.mjs uninstall
```

Uninstall removes the plugin and its marketplace registration, while retaining the policy and audit
data. Status reports the plugin state, policy file path, and count of audit log files.

## Claude Code plugin

From the repository directory with Claude Code on PATH, run:

```bash
npm install
npm run build
npm run claude:install
```

The installer initializes the policy and registers the local marketplace at
`dist/claude-marketplace`. Start a new Claude Code session and check `/plugins`.
Use `claude plugin list` to inspect installation. Close Claude Code sessions and run
`npm run claude:uninstall` from the repository. This removes the user plugin and marketplace,
then deletes only RunWarden versions marked orphaned by Claude Code under
`$CLAUDE_CONFIG_DIR/plugins/cache/runwarden/runwarden` (default config directory `~/.claude`).
Direct Claude CLI uninstallation skips this cleanup. Policy and audit files remain.

Claude Code maps `Bash` to command rules, `Read` to file reads, and `Write`, `Edit` and
`NotebookEdit` to file writes. Both plugins recognize the filesystem MCP tools listed below.
Shell commands are evaluated as command strings. File rules do not inspect shell operations.

For `ask`, the Claude Code plugin requests native approval via
[`PreToolUse`](https://code.claude.com/docs/en/hooks#pretooluse).
In interactive sessions the user can approve or reject the call. In unattended runs without
a permission handler the call can be denied. A record of `approval_requested` only means
RunWarden requested review. On the next prompt, turn stop or session exit, the plugin checks
the local transcript for explicit pre-execution user rejections linked to pending requests.
It logs `approval_rejected` without copying transcript text. Missing transcripts, clients without
structured denial fields and abrupt exits can leave requests unresolved.
`PostToolUse` and `PostToolUseFailure` record successful and failed executions respectively.
Use `agent`, `sessionId` and `toolUseId` to correlate records.

## Shared policy and audit

Both plugins prefer `~/.runwarden/policy.yaml`. When it is missing, the hooks fall back to
`$CODEX_HOME/runwarden/policy.yaml` (default `~/.codex/runwarden/policy.yaml`).
The first installer copies that legacy file if present, otherwise it copies `config/policy.yaml`.
Existing files are preserved. To migrate a custom profile, select it with `CODEX_HOME` before
the first installation. All profiles subsequently use the shared file. Reinstall the Codex
plugin after upgrading so it reads the shared file too.

Both plugins leave native permissions intact for `allow`, display a message for `warn`,
and block on `deny` or policy errors. Unmapped tools are audited and left to native permissions.

The Codex `PreToolUse` handler loads the user-level YAML policy and evaluates `Bash`, `apply_patch`, and
the explicitly mapped filesystem MCP tool names. File patterns are matched relative to the session's
`cwd`; targets outside it are handled as absolute paths. This works in any directory, including one
without `.git`. Codex reports `ask` as an informational message and retains native permissions.
`PostToolUse` records tool results.

Audit records are appended as JSONL outside the repository, partitioned by workspace and
agent session:

- Linux and macOS: `$XDG_STATE_HOME/runwarden/audit/`, falling back to
  `~/.local/state/runwarden/audit/`
- Windows: `%LOCALAPPDATA%\RunWarden\audit\`

The MCP adapter recognizes these tool-name suffixes: `read_file`, `read_text_file`,
`read_media_file`, `read_multiple_files`, `get_file_info`, `list_directory`,
`list_directory_with_sizes`, `directory_tree`, `search_files`, `write_file`, `edit_file`,
`append_file`, `create_file`, `create_directory`, `delete_file`, `move_file`, and
`copy_file`. Other MCP tools are recorded as unknown.

The hooks redact common credential patterns from logged targets and store only a summary
and digest of tool responses. Prompt auditing and project-level policy overrides are not included.

## License

RunWarden is licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE) for details.
