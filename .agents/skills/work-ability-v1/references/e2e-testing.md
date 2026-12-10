# WSL E2E testing

本参考文档用于 Human 指定的、已准备好的 RunWarden E2E WSL。它描述单 Agent 的连接、源码传输、任务执行和结果记录；不创建 WSL，不安装整套基础工具链，也不调用已暂停的多角色工作流。

## Target and connection

- Human 提供准确的 WSL distribution name。用本机 WSL 管理命令确认该名称已注册；名称缺失或不唯一时停止，不从日期或相似名称猜测目标。
- SSH endpoint 固定为 127.0.0.1，端口默认为 2233。若 Human 指定 Bootstrap 使用了其他 -SshPort，使用该端口。一次只运行一个 E2E WSL，不增加端口冲突管理。
- 连接账户为 e2e。默认密码是123456; Human 明确授权在专用 RunWarden E2E WSL 中使用以明文形式保存在本参考文件里的固定密码；Agent 可以读取该密码，并仅在已核实的 `127.0.0.1:<port>` SSH 密码提示中输入。这是仅限该 E2E 环境的明文凭据例外，不适用于其他账号、主机、环境或任务。需要 sudo 时也只在目标 E2E WSL 内使用该账户凭据。
- 密码不得出现在命令参数、环境变量、临时脚本、命令输出、日志、执行记录、提交或最终回复中。如果本参考文件中没有该固定密码，停止登录并向 Human 报告；不得猜测密码或搜索无关凭据位置。
- 使用独立的 known_hosts 文件保存 E2E 主机密钥，例如 ~/.ssh/known_hosts.runwarden-e2e-<distro-name>，并设置为仅当前用户可读写。首次连接前，若 Bootstrap 输出或本机 WSL 管理通道可提供目标 host fingerprint，先核对 fingerprint，再接受该 endpoint 的新密钥。否则只在 Human 授权后，对该 loopback endpoint 接受首次未知密钥。使用 StrictHostKeyChecking=accept-new 或等效设置，不能全局关闭主机密钥检查。
- 后续若已登记的密钥变化，停止并报告；只有 Human 确认目标被有意重建后，才清理该目标专用文件中的旧记录并重新接受。
- 如本机 WSL 管理通道可用，通过 Human 指定的 WSL name 读取其 host-key fingerprint，并与 127.0.0.1:<port> 提供的密钥核对。无法连接、账户认证失败或无法确认目标时，不换用猜测的 IP、端口或发行版。

Bootstrap 默认准备 Ubuntu 24.04、e2e 用户、SSH、Node/npm 和 Codex CLI；它的 BASE_TOOLCHAIN_READY 状态不代表 RunWarden TypeScript 项目、Codex 插件或特定测试已经安装并就绪。Bootstrap 脚本不属于本 Skill 的日常连接步骤。只按当前任务检查并补齐必要的目标环境依赖；TypeScript 运行时、包管理器和测试命令以目标仓库配置为准。

## Copy the current worktree

目标 WSL 禁用了 Windows drive automount 和 Windows executable interop，因此不能假定它能直接读取开发工作树。源码应从当前开发环境打包，再通过 SSH/SCP 传到 e2e 用户目录。

- 从当前仓库工作树复制实际文件内容，包含任务需要的 staged、unstaged 和非忽略 untracked 修改；不要只用 git archive HEAD，因为它会漏掉未提交的工作树内容。
- 默认不复制 .git。只有测试明确依赖仓库元数据时，才按任务要求处理，并记录目标副本是否包含这些元数据。
- 打包时排除 .env、.ssh、.aws、私钥、认证文件、.agent-work、虚拟环境、node_modules、缓存、coverage 输出、TypeScript 构建输出和其他本机生成物。传输前检查归档文件清单，确认没有包含凭据或本地环境目录；对具体构建输出按目标仓库配置判断。
- 通过 SSH/SCP 将归档复制到 e2e home 下的 RunWarden 专用源码目录，再从该归档解包。只替换或清理本任务专用的源码目录；不使用宽泛路径或通配符清理目标 WSL。
- 记录开发工作树的 branch、HEAD 和 dirty 状态，以及归档路径、目标路径和传输命令结果。不得把远端副本中的改动自动回传到开发工作树。

## Run the requested task

- 在 SSH 确认的目标 WSL 中运行 Human 指定的测试或实验；可执行完成该任务所需的命令。
- 如任务需要安装软件、修改系统配置或清理环境，可在这个专用 E2E WSL 内执行，并将操作限制到明确的目标路径和配置。不要修改开发 WSL、Windows 主机或其他 WSL distribution；不要注销或重装任何 distribution。
- Bootstrap 只保证基础工具链。执行前检查测试实际需要的 Node 版本、目标仓库配置的包管理器、项目依赖、Codex 插件构建或安装状态；缺少 RunWarden TypeScript 项目、目标插件或测试依赖时，不得报告环境已经完整就绪。运行测试时使用目标仓库声明的脚本，不从旧 Python 项目推导测试命令。
- 不自行扩大测试范围或把本机测试命令当作远端测试结果。远端命令从开发环境通过 SSH 发起；测试失败就按失败报告，不把未运行步骤记为通过。

## Record and report

记录实际连接的 WSL name、endpoint、源码 branch/HEAD/dirty 状态、源码传输命令及退出码，以及每条远端测试/必要命令和退出码。日志和最终回复不得包含登录凭据。失败、阻断或未运行的步骤应明确列出；只有实际成功执行的任务才报告通过。
