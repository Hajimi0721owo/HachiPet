# 维护者发布前核对

本页只用于检查，不会创建提交、标签或发布。一般使用见 [GUIDE.md](GUIDE.md)。

**先核对发布内容。** 公开源码、补丁和应用都可能包含素材。先按[美术说明](ARTWORK_LICENSE.md)逐项核对新增素材的上游条件、分发范围和署名，再核对 [CHANGELOG.md](CHANGELOG.md) 与平台实测范围。只发布源码时，在发布页写清构建步骤和升级注意事项，不附本地测试包。

## 身份与范围

1. 每份新的工作副本都先在本机私下核对 `git config --local --get user.name` 和 `git config --local --get user.email`。使用本人愿意公开的署名和 GitHub 邮箱设置页提供的本人 `@users.noreply.github.com` 隐私邮箱。缺失或不符时先停下，请本人确认并仅在该副本配置。不要将维护者身份写入仓库文件或套给其他用户。
2. 在实际提交环境中分别检查 `git var GIT_AUTHOR_IDENT` 和 `git var GIT_COMMITTER_IDENT`。环境变量可能覆盖仓库配置。两者的署名与邮箱都要符合预期。以上命令可能显示个人资料，禁止在共享终端执行或转贴输出。
3. 核对 `git status --short --ignored`、`git diff --cached --name-status`、`git diff --cached --check` 及完整暂存差异。逐项确认有权分发的文件，拒绝补丁、任务交接、自测截图、个人配置、绝对路径、会话数据、访问令牌与带追踪参数的链接。忽略规则挡不住已经跟踪或强制加入的文件。对曾接入的项目按[接入前先检查 Git](GUIDE.md#接入前先检查-git)核对本机配置与生成的技能。
4. 获准提交后再在本地核对提交的作者和提交者、变更清单及目标版本。公开前必须另有发布授权。

## 只打包干净的普通构建

从已审阅、无本地改动的同版来源按 [BUILD.md](BUILD.md) 新建普通构建。图形自测、手动测试、日常使用与发布构建分别存放。不复制本机配置，不使用运行过的程序目录，不压缩整个工作目录或测试目录。

| 平台 | 普通输出 | 在项目根目录验证 | 生成本地归档 |
| --- | --- | --- | --- |
| Windows | `win\build\app` | `python -B tools\package.py windows` | 同命令加 `--zip` |
| macOS | `build/app` | `python3 -B tools/package.py mac` | 同命令加 `--zip` |

Linux 预览构建位于 `build/linux/HachiPet`，目前只作为本机运行目录，尚未纳入 `tools/package.py` 的归档验证。Windows 普通构建自动执行目录验证。两端验证会拒绝多余文件和目录、链接、非普通版标识或资源差异。Windows 还会逐字节比对固定 SDK 的四份文件，Mac 会复核本地签名。检查仅用于防止误装，不能证明源码或可执行文件可信。必须确认构建来源及工具链。

归档只重新写入验证过的文件内容和必要的权限，输出为 `dist/HachiPet-windows.zip` 或 `dist/HachiPet-mac.zip`，不覆盖同名文件。另行检查归档清单、内容及 SHA-256，确认许可、指南、接入脚本齐全，且没有用户数据、路径、调试符号、测试程序或额外附件。不要直接分发整个 `dist` 文件夹。未在目标平台运行过的部分单独注明。
