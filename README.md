<p align="center">
  <img src="logo.png" alt="RunWarden logo" width="180">
</p>

<h1 align="center">RunWarden</h1>

<p align="center">
  A TypeScript project for cross-agent policy auditing and oversight.
</p>

The first release integrates with Codex as a plugin.

## Codex hook handlers

This change implements the Codex hook handlers, but does not register them in project configuration or package an installable plugin. The E2E test used a temporary project-level `.codex/hooks.json`; it is not part of the committed source. The follow-up plugin work will provide the installation and registration path.

Build the TypeScript project to generate the hook entry point under `dist/`:

```bash
npm install
npm run build
```

When the hooks are registered, review and trust them in Codex with `/hooks`. The pre-tool
handler evaluates `Bash`, `apply_patch`, and the explicitly mapped filesystem MCP tool names against
`config/policy.yaml`. Other observed tools are recorded as unknown and left to Codex's
normal permissions. The post-tool hook records tool results after execution.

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
and digest of tool responses. A policy effect of `ask` is recorded and surfaced as a
warning; it does not create a Codex approval prompt. Codex's normal permission behavior
remains active.

## License

RunWarden is licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE) for details.
