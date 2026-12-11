# WSL E2E testing

This reference is for the prepared RunWarden E2E WSL specified by the Human. It describes connecting, transferring source code, running a task, and recording results for a single Agent. It does not create a WSL instance, install the complete base toolchain, or invoke the multi-role workflow under `docs/archive_workflow/`.

## Target and connection

- The Human must provide the exact WSL distribution name. Use the local WSL management command to confirm that the name is registered. If the name is missing or ambiguous, stop; do not guess based on a date or a similar name.
- The SSH endpoint is fixed at `127.0.0.1`, and the default port is `2233`. If the Human specifies a different `-SshPort` used by Bootstrap, use that port. Run only one E2E WSL at a time; do not add port-conflict management.
- The login account is `e2e`, with a fixed local test password `123456`, matching the Bootstrap configuration. This credential is only for the dedicated loopback E2E environment. Provide it only at the SSH password prompt; do not put it in command arguments, script output, or execution records. Use it for `sudo` only inside the target E2E WSL.
- Store the E2E host key in a separate `known_hosts` file, for example `~/.ssh/known_hosts.runwarden-e2e-<distro-name>`, with read/write access limited to the current user. Before the first connection, if the Bootstrap output or local WSL management channel can provide the target host fingerprint, verify that fingerprint before accepting the new key for the endpoint. Otherwise, under the Human's authorization, accept the first unknown key only for that loopback endpoint. Use `StrictHostKeyChecking=accept-new` or an equivalent setting; do not disable host key checking globally.
- If a previously registered key changes, stop and report it. Remove the old record from that target-specific file and accept the new key only after the Human confirms that the target was intentionally recreated.
- If the local WSL management channel is available, retrieve the host-key fingerprint using the WSL name specified by the Human and compare it with the key presented by `127.0.0.1:<port>`. If connection or account authentication fails, or the target cannot be confirmed, do not substitute a guessed IP, port, or distribution.

Bootstrap prepares Ubuntu 24.04, the `e2e` user, SSH, the Conda `rward` environment, Python 3.13, Click, Node/npm, and the Codex CLI by default. Its `BASE_TOOLCHAIN_READY` status does not mean that RunWarden or Managed Hook is installed, nor that a specific test is ready. The Bootstrap script is not part of the Skill's routine connection steps. Check and install only the target environment dependencies required by the current task.

## Copy the current worktree

The target WSL has Windows drive automount and Windows executable interop disabled, so do not assume it can read the development worktree directly. Package the source in the current development environment, then transfer it to the `e2e` user's directory over SSH/SCP.

- Copy the actual file contents from the current repository worktree, including staged, unstaged, and non-ignored untracked changes needed for the task. Do not use only `git archive HEAD`, which omits uncommitted worktree contents.
- Do not copy `.git` by default. Handle it only when a test explicitly depends on repository metadata, as required by the task, and record whether the target copy includes it.
- Exclude `.env`, `.ssh`, `.aws`, private keys, authentication files, `.agent-work`, virtual environments, `node_modules`, caches, coverage output, and other machine-generated files from the package. Inspect the archive file list before transfer to confirm that it contains no credentials or local environment directories.
- Copy the archive over SSH/SCP to a dedicated RunWarden source directory under the `e2e` home, then extract it there. Replace or clean only the source directory dedicated to this task; do not use broad paths or wildcard cleanup on the target WSL.
- Record the development worktree's branch, HEAD, and dirty state, along with the archive path, target path, and transfer command result. Do not automatically copy changes from the remote copy back to the development worktree.

## Run the requested task

- Run the tests or experiments specified by the Human in the target WSL confirmed over SSH. You may run commands needed to complete that task.
- If the task requires installing software, changing system configuration, or cleaning the environment, do so only in this dedicated E2E WSL and limit the operation to explicit target paths and settings. Do not modify the development WSL, Windows host, or other WSL distributions. Do not unregister or reinstall any distribution.
- Bootstrap guarantees only the base toolchain. Before running the task, check the Python, Conda, Node, project dependencies, and application installation actually required by the tests. If RunWarden or Managed Hook is missing, do not report the environment as fully ready.
- Do not expand the test scope on your own or treat local test commands as remote test results. Start remote commands over SSH from the development environment. Report test failures as failures; do not mark steps that were not run as passed.

## Record and report

Record the actual WSL name, endpoint, source branch/HEAD/dirty state, source transfer command and exit code, and each remote test or required command and its exit code. Logs and final responses must not contain the login password. Clearly list failed, blocked, and unrun steps; report success only for tasks that were actually completed successfully.
