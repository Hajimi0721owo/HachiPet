# 先玩桌宠，再决定要不要陪你等 AI

**v0.4.0 首次启动默认静音。** 右键切成「糖猫玩偶」再选「小动作 → 跳舞」，换成「人形」试试「变魔术」。原版和糖猫可选「快进看她变长」。不接 AI 也能玩，只有构建和钩子需要 Python。右键可开启声音，找不到她时选「叫她回来」。

如果刚下载的是 [v0.4.0 源码](https://github.com/Hajimi0721owo/HachiPet/archive/refs/tags/v0.4.0.zip)，请先解压并按[构建说明](BUILD.md)生成应用。已有 v0.3.0 的用户请先看[迁移步骤](#停用迁移和卸载)。

- **Mac** 需要 Apple 芯片和 macOS 13+。双击「哈基米桌宠.app」，看菜单栏。启动异常时等自动重试，或在菜单栏选「再试一次」。若被拦截，核对来源或自行构建。
- **Windows x64** 需要 .NET Framework 4.8 和 WebView2 Runtime。保留完整目录，双击 HachiPet.exe，看托盘。
- **从源码开始**先看 [AGENTS.md](AGENTS.md) 和 [BUILD.md](BUILD.md)。两端需 WebGL 2。Mac 可用 `sh mac/build.sh --trial` 构建独立体验版。

## 第一次接好，以后说一句

1. **只在你信任的本地项目接入。** 右键桌宠 →「陪我等 AI」→「复制接入指引」。把它连同所选工具、项目和这份应用的位置交给自己的本地 Agent。也可以直接用 [WAIT_AI.txt](WAIT_AI.txt)。
2. **首次审查。** 让 Agent 按下节预览并说明改动，确认后合并。审查钩子后开新会话。勿提交本地配置或备份。
3. **在桌宠选一次。** 点对应来源，选「记住，只等我叫她」。下次启动只等待请求。想用一次就选「仅本次等我叫她」。两者在配对前都不会显示任何会话的工作或报信。勾选只表示打开了入口。
4. **开始陪伴。** 打开桌宠，在这个项目的主会话直接说 **「哈基米，陪我干活」**。让本地 Agent 使用项目技能，核对结果后再告诉你是否已绑定。从下一轮新任务开始生效。

**DeepSeek Harness（DSH）** 不写项目文件，也不使用 `setup.py`：在 DSH 的插件管理器里安装本仓库的 `integrations/dsh` 本地 bundle（插件会注册 `hachipet-dsh` 运行时技能），然后照第 3、4 步在桌宠里选「DeepSeek Harness」并说「哈基米，陪我干活」。Windows 上请先把该 DSH 会话权限切到「完全权限」：DSH 的「工作区内修改」沙箱会挡住配对命令访问 HachiPet 的本地通道，表现为直接 `unconfirmed`。详见 [DSH 接入说明](integrations/dsh/README.md)。

**换会话**时，先在原会话说「解除哈基米绑定」，再去新会话叫她。原窗口已经关了，可以在菜单关掉并重新选择这一家，其他家不受影响。若已记住，也可退出再打开桌宠，这会清掉所有绑定。**桌宠没开**时先打开同版应用再说一次，不会自动启动或补读。

**想同时等多个任务**，可以分别开启几家。只有另选「仅本次全部会话」才会接收这家在本机所有已接入项目的任务，重启不保留。待配对或已绑定的按需授权不能用命令扩大。

## 接入前先检查 Git

项目钩子可能含本机解释器、项目绝对路径和已有配置。脚本会在所选项目生成本地文件。桌宠仓库的忽略规则只在本仓生效，部署工具不会改动其他项目的 Git 跟踪范围或忽略规则。

在要接入的项目根目录，部署前、部署后和移除后，都在本机核对所选来源对应的文件。项目受 Git 管理时可用以下命令。若项目位于大仓库下，也要从所属仓库检查。

```sh
git status --short --ignored --untracked-files=all -- .codex/hooks.json .claude/settings.local.json .agents/hooks.json .agents/skills/hachipet-codex .claude/skills/hachipet-claude .agents/skills/hachipet-ant
git ls-files -- .codex/hooks.json .claude/settings.local.json .agents/hooks.json .agents/skills/hachipet-codex .claude/skills/hachipet-claude .agents/skills/hachipet-ant
```

- `!!` 表示已忽略。`??` 表示未忽略，可能被误加。文件未创建时没有输出，可用 `git check-ignore -v --no-index -- <计划路径>` 检查已有规则。
- `git ls-files` 列出的路径已受跟踪，加忽略也挡不住修改。部署前先由项目所有者决定是否在这份工作区接入。未确定时保持原状，可以另选私有项目。不要擅自改索引、忽略规则或历史。
- 备份放在受版本管理的目录之外。移除后检查是否还有本机路径、技能文件或配置差异，保留他人的修改。不要将配置内容、备份或检查输出贴到公开位置。

## 给部署者的操作

在同版源码根目录、Mac 应用内 `Contents/Resources`、Windows 的 exe 目录或 Linux 构建目录运行。四个部署文件 `setup.py`、`hook_config.py`、`hachipet_hook.py`、`skill-template.md` 都在 tools 下。用可信 Python 3.9+，Windows 把 `python3` 换成 `python`。示例只接 Codex，也可选 `claude`、`ant` 或空格分隔的组合。将占位换成实际值。备份放在项目之外、仅本人可读的现有父目录下，取新目录名。避开链接、联接点和网络盘。

```sh
python3 -I -S -B tools/setup.py --project "<项目根>" codex
python3 -I -S -B tools/setup.py --project "<项目根>" codex --apply "<本次计划摘要>" --backup "<私有新备份目录>"
python3 -I -S -B tools/setup.py --project "<项目根>" codex --check
```

1. **先预览**配置位置、技能、命令和事件。核对解释器、脚本和绝对路径。工具不检查其他层级，请留意重复注册，例如 Codex 的 TOML 设置。不把私有配置贴进聊天。
2. **本人确认后再执行第二行**，用 Plan 后的摘要。暂时停止并发编辑。工具备份原文件和摘要，逐个写入项目技能、同版脚本、归属记录并合并项目 JSON。保留已有设置和其他钩子，可能重排格式。备份可能含私密配置，不外传。旧计划、同名冲突、非标准 JSON 会被拒绝。无变化则跳过。
3. **第三行只核对文件**，成功显示 `OK no changes`。失败会尝试回滚。若异常退出或提示 `backup_needed`，对照备份里的 `manifest.json` 逐项恢复，保留他人的后续编辑。
4. **重载并审查**执行权限。项目钩子使用本机解释器和脚本绝对路径。请本人核对，勿批量信任无关命令或绕过组织策略。换版、改路径或脚本后重查实际内容。

| 来源 | 生成的项目文件与亲自核对的步骤 |
| --- | --- |
| [Codex Hooks](https://developers.openai.com/codex/hooks) · [技能](https://developers.openai.com/codex/skills) | `.codex/hooks.json` 与 `.agents/skills/hachipet-codex`。在客户端 Review hooks / Settings → Hooks 或 CLI `/hooks` 审查 5 项。开工、工具前后、收工和中断各有用途。按定义信任，改变定义后可能重审，不能保证一次点击。 |
| [Claude Code Hooks](https://code.claude.com/docs/en/hooks) · [技能](https://code.claude.com/docs/en/skills) | `.claude/settings.local.json` 与 `.claude/skills/hachipet-claude`。确认项目权限，用 `/hooks` 检查 6 项，含 StopFailure。Interrupt 需 2.1.335 或更新。缺必要字段的客户端可能漏报。 |
| [Antigravity Hooks](https://antigravity.google/docs/hooks/) · [技能](https://antigravity.google/docs/skills/) | `.agents/hooks.json` 与 `.agents/skills/hachipet-ant`。App 与 CLI 共用 5 项，含 run_command 前后事件。受限工作区可能禁用，CLI 可用 `/hooks`。保持受限时不要绕过。 |

Codex 和 Antigravity 可能看见彼此的项目技能，只用本客户端对应的一份。**一次部署不能取消客户端的权限提示**。

### DeepSeek Harness（DSH）

DSH 是宿主插件接口，不需要项目钩子、项目技能或 `setup.py`。先在 DSH 的插件管理器安装本仓库的 `integrations/dsh` 本地 bundle，它会插入 `hachipet-dsh` host 插件并注册同名运行时技能，配对命令由技能给出。已在 Windows + DSH 0.3.0-rc.4 上验证开关来源、配对和工作状态；macOS 上的 `Source.dsh` 还只有静态对应，未经真机验证；Linux 上已用 DSH 0.2.2-rc.1 真实验收开关来源、配对和工作状态。

Windows 上，`bind` / `status` / `unbind` 这些配对命令需要该 DSH 会话使用「完全权限」。在「工作区内修改」或只读沙箱下，hook 打不开 HachiPet 的命名共享内存，命令只输出 `unconfirmed`（连 `HACHI3-…` 回执都没有），不是会话已被其他会话占用。已绑定的会话之后把权限收窄不影响 host 插件送来的普通工作事件。

## 验证与排错

- Agent 没认出请求时，确认已从同一个项目新开主会话，技能可见且已启用。可以明确点名对应的 `hachipet-codex`、`hachipet-claude`、`hachipet-ant` 或 `hachipet-dsh` 技能再试。部署只放项目文件，不修改全局说明，不监视自然语言；DSH 的运行时技能由插件注册。
- 询问「哈基米在陪这个会话吗」。按[配对说明](PAIRING.md)核对 `here`。未确认先检查同版桌宠已开、来源已勾选、Python 和项目脚本可执行、钩子及本地通道有权限。无法确认时关闭这一家，不要靠读日志或改成全部来兜底。
- 默认长度下，任务满 45 秒后仍有进展才可能起身。短任务安静，长静默时会先坐回，后续信号可恢复。只有正常结束才可能报信。Ant 桌面取消若没有结束信号，会按失联处理，不能据此判断取消。无需专门发起付费请求。原有三家仅合成验证，真实唤起和审批待测；DSH 已在 Windows 真机验证，macOS 未验证。
- 等待期间其他会话的钩子也可能执行。输入可能含对话、路径和工具输出，脚本只在内存提取必要字段，桌宠按匿名代号筛选。不读聊天日志、不上传、不向对话注入内容。客户端可能留存命令和输出，同用户程序也可能模拟事件。详见 [BRIDGE.md](BRIDGE.md)。

## 停用、迁移和卸载

- **退出**关闭全部入口并清掉绑定和待报信，保留主动记住的来源。**取消勾选**或**全部停止并忘记**同时清除对应记忆。普通的「全部停止」也会清掉本次状态。隐藏、静音或不变长不代表停用。不影响真实任务。按需开关只记来源，Mac 在应用偏好，Windows 在当前用户 `Software\HachiPetCommunity\OnDemand3`，Linux 在 `~/.config/hachipet/preferences.json`。
- **从旧版迁移**先停止并退出旧版，只留一份应用运行。v0.3.0 的日志观察已移除。旧 Ant 的 `antigravity.py`、Hooks 1、Hooks 2 及单会话原型与本版不通用。移除前备份并逐项确认归属，只移旧注册，保留其他设置和钩子。再按本版重新部署，旧信任、入口和绑定不自动沿用。
- **彻底移除项目接入**先关闭并忘记。对每个项目，在上面三行命令中分别加 `--remove`，仍按预览、确认、应用、复核的顺序，用本次移除计划和另一处新备份。只移除精确匹配的自有项，不会删除其他设置，空父目录可能保留。重载后核对客户端，按需自行撤销相关信任。仅停桌宠时，客户端仍可能启动脚本。
- **已接入 Hooks 3** 且使用同一套脚本和路径时，先运行上面的 `--check`。核对一致就不用重复注册，换桌宠后需重新选择要接收的来源并配对。独立体验版的偏好与普通版分开，同一来源的本地接收入口共用。切换前先退出另一份桌宠。
- **脚本有变化或搬家**前用原版工具移除旧注册，再换新路径或新版重装接入。若手动编辑过，先保留备份再按差异处理，勿强制覆盖。回滚时用匹配的应用和配置。确认没有引用后再移走旧应用和脚本。清理偏好见 [README](README.md#获取与隐私)。
