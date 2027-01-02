# HachiPet 更新记录

## 未发布

- **Windows 右键菜单**。右键点桌宠后，点到其他窗口或按 Esc 就能收起菜单。感谢 [Jestions-dev 在 PR #8 中提供的复现步骤和修复思路](https://github.com/Hajimi0721owo/HachiPet/pull/8)。
- **Linux 预览**。新增 Python + GTK4 + WebKitGTK 6.0 外壳（`linux/`）、Linux FIFO Hook 传输和 `tools/test_linux_agents.py`；托盘图标由独立的 GTK3 小进程提供。GTK3 + WebKit2GTK 4.1 在 XWayland 下会残留透明缓冲旧帧，现已切换；在 Ubuntu 26.04 / GNOME 50.1 Wayland 上验证了透明 WebGL 窗口、菜单、输入区域点击穿透和合成 Hook 事件；不可用的菜单动作会置灰，点菜单外会关闭。逗猫棒激活时会暂时占用整个工作区的鼠标输入以便跟随 XWayland 指针，点宠物外收起并恢复点击穿透。DSH 接入已在 Linux + DSH 0.2.2-rc.1 上验证配对与等待状态（AI 连续工作 45 秒后猫站起来），并在 Linux 上用真实 Codex 0.180.0 / Claude Code 2.1.358（DeepSeek API）验证接收、配对和等待；12 秒无事件暂停保持与 Codex/Claude 官方行为一致，未添加 DSH 私有心跳。修复了 Linux 端空闲更新里的 JavaScript 布尔值错误。

- **DeepSeek Harness（DSH）**。新增 `dsh` 来源与 [`integrations/dsh`](integrations/dsh/README.md) host 插件；支持「仅本次全部会话」和「记住，只等我叫她」的按会话配对，插件同时注册 `hachipet-dsh` 运行时技能。Windows + DSH 0.3.0-rc.4 已实测；Linux + DSH 0.2.2-rc.1 已验证配对与等待；macOS 未验证。

## v0.4.0 · 人形皮肤、糖猫跳舞与单会话陪伴

- **人形皮肤**。拎起来会蹬腿，摸头会冒爱心，陪你干活时坐着敲电脑。她不会变长。
- **右键选「小动作」**。三套皮肤合计 11 种指定动作，还能随机选。糖猫会跳一整段无配乐舞蹈，拿出逗猫棒或拎起她就能打断。
- **可选「陪我等 AI」**。Codex、Claude Code 和 Antigravity 可分别开关。用项目钩子接入后，可以只陪当前主会话。首次默认全关，主动记住的来源在重启后只等新请求。关掉接收不会停止任务。
- **启动与隐私**。Mac 页面启动卡住时会自动重试，也能从菜单手动重试。Windows 改进了透明区域的鼠标穿透检测，自测使用独立的网页数据目录。两端都增加了打包文件检查。

**从 v0.3.0 升级**。新版已移除对聊天日志的读取。旧 Antigravity 钩子与本版不通用。只玩桌宠可以跳过 AI 设置。需要陪伴时请按[迁移说明](GUIDE.md#停用迁移和卸载)重新接入，首次由本人审查并确认信任。任务满 45 秒且仍有进展时，她才会有工作反应。

**验证范围**。已在 Apple 芯片 Mac 和 Windows 11 x64 真机上验证三套皮肤、舞蹈播放与打断。Windows 版仍为预览。三家 AI 接入使用真实脚本和模拟事件测试，未逐一实测真实客户端。

[查看 v0.4.0 源码发布页](https://github.com/Hajimi0721owo/HachiPet/releases/tag/v0.4.0) · [素材来源与权利说明](ARTWORK_LICENSE.md)

## v0.3.0 · 已发布

- 提供原版与糖猫玩偶、逗猫棒和快进演示，默认静音。修复拖动时的声音问题。
- 引入可选的 Antigravity 钩子预览，保留当时的 Codex 和 Claude Code 本地日志观察。缺少结束信号时暂时收起工作状态。

[查看 v0.3.0 发布页](https://github.com/Hajimi0721owo/HachiPet/releases/tag/v0.3.0)
