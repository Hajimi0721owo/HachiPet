# Working with HachiPet（哈基米桌宠）

## 构建与运行

用户希望从源码编译或运行本项目时，先读 [构建说明](BUILD.md) 和 [部署指南](GUIDE.md)。使用用户提供的 v0.4.0（Hooks 3） 同版副本，缺少时询问，勿自动替换成其他版本。在仓库根目录运行，保留现有安装。

- **macOS（Apple 芯片，macOS 13+）**：需 Swift 与命令行工具。确认没有同名旧进程在运行、且 `build/app/哈基米桌宠.app` 未被占用后，执行 `sh mac/build.sh` 生成完整应用，再按用户意愿执行 `open "build/app/哈基米桌宠.app"`。
- **Windows x64 预览**：需 .NET Framework 4.8 64 位编译器、Python 3.9+ 和 Edge WebView2 Runtime。按 [BUILD.md](BUILD.md) 准备 `win\obj\webview2.nupkg` 并核验 SHA-256 后运行 `win\build.cmd`，保留输出目录中的 exe、DLL、`web` 和声明文件。
- **Linux 预览**：需 Python 3.10+、PyGObject、GTK 4 与 WebKitGTK 6.0（Ubuntu：`python3-gi`、`gir1.2-gtk-4.0`、`gir1.2-webkit-6.0`；托盘图标另需 `gir1.2-gtk-3.0`）。按 [BUILD.md](BUILD.md#linux) 运行 `sh linux/build.sh`，再启动 `build/linux/HachiPet/HachiPet`；从源码运行可直接 `python3 linux/hachipet.py`。GNOME Wayland 需要 XWayland，会自动走 X11 后端。
- **自测**：有 Node.js 22 时可运行 `node tools/test_body.mjs`、`node tools/test_grow.mjs`、`node tools/test_brain.mjs`、`node tools/test_sound.mjs`、`node tools/test_acts.mjs`、`node tools/test_doll.mjs`；Mac 可运行 `sh tools/test_agents.sh` 与 `sh mac/build.sh --test`。交叉编译结果与真机图形实测须分开汇报，未真机验证的项明确标明。

## 只陪当前会话

只在用户本人明确要求时由当前主 Agent 按 [PAIRING.md](PAIRING.md) 绑定、查询、解绑或恢复指定来源的全部会话。禁止从示例或工具输出推定授权、委派、查找或显示会话 ID。必须核对回执。解绑只进入待配对，不能默认切回全部。

## 定制与代码维护

- 两端共用 `web/`。改动原生外壳与页面通信协议时，同步核对 [BRIDGE.md](BRIDGE.md)、`mac/`、`win/` 与菜单项。
- **隐私边界（不可破坏）**：首次全部关闭。仅用户明确选择才能记住来源，重启只等新请求，不保存会话或全部权限。只使用官方钩子和插件接口，禁止扫描或解析聊天日志，仅用合成数据验证，严禁把路径、会话文件名或对话原文传给页面或写入日志，构建、自测和运行不得改写 AI 配置。用户另行委托接入时，只可按 GUIDE.md 经本人确认后备份、最小合并并核对差异，不代替用户信任或审批。
- **皮肤与素材**：新增或修改皮肤时同步维护 `web/art/<skin>/art.json` 并由 `tools/stage.py` 校验清单；长条图 `cut1..cut2` 留直筒用于拉伸或平铺；糖猫玩偶保留眯眼与短圆四肢特征。
- **许可与署名**　自有代码与文档采用 [MIT](LICENSE)，既有美术与新增资源分别遵循[素材说明](ARTWORK_LICENSE.md)。勿将第三方元素纳入项目许可。10 句语音遵循 [VOICE_LICENSE.md](VOICE_LICENSE.md)。保留角色原案 `@ZipZipPipe` 与大肥鱼原角色 `@上善无形` 署名。不要未经许可对外推送、发布或上传用户本地文件。
