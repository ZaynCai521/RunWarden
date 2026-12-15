<p align="center">
  <img src="logo.png" alt="RunWarden logo" width="180">
</p>

<h1 align="center">RunWarden</h1>

<p align="center">
  A TypeScript project for cross-agent policy auditing and oversight.
</p>

The first release integrates with Codex as a plugin.

## Codex plugin

RunWarden installs as a current-user Codex plugin. It registers its bundled hooks through Codex's
plugin system and does not add project-level hooks or require the current directory to be a Git
repository. Node.js 22 or newer is required.

From the repository directory, install dependencies, build the self-contained plugin package, and
run the installer:

```bash
npm install
npm run build
node integrations/codex/bin/runwarden-codex.mjs install
```

The installer uses `CODEX_HOME`, falling back to `~/.codex`. To target another Codex profile, pass
`--codex-home <directory>` to any installer command. It registers the local marketplace, installs
and verifies `runwarden@runwarden`, and creates `$CODEX_HOME/runwarden/policy.yaml` from
`config/policy.yaml` only when that policy file does not already exist. Then open Codex's `/plugins`
page to review and trust RunWarden's hooks.

Use the following commands to inspect or remove the plugin:

```bash
node integrations/codex/bin/runwarden-codex.mjs status
node integrations/codex/bin/runwarden-codex.mjs uninstall
```

Uninstall removes the plugin and its marketplace registration, while retaining the policy and audit
data. Status reports the plugin state, policy file path, and count of audit log files.

The `PreToolUse` handler loads the user-level YAML policy and evaluates `Bash`, `apply_patch`, and
the explicitly mapped filesystem MCP tool names. File patterns are matched relative to the session's
`cwd`; targets outside it are handled as absolute paths. This works in any directory, including one
without `.git`. The existing policy semantics are preserved: `allow` leaves Codex permissions
unchanged, `deny` blocks the tool call, and `ask` reports a review message without opening a Codex
approval prompt. Policy load and evaluation errors still fail closed for `PreToolUse`. Other tools
are recorded as unknown and left to Codex's normal permissions. `PostToolUse` records tool results.

Audit records are appended as JSONL outside the repository, partitioned by workspace and
Codex session:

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
