# 从源码构建

在 v0.4.0（Hooks 3）的项目根目录运行命令。首次使用及可选 AI 接入见[部署指南](GUIDE.md)。源码已包含三套皮肤的 61 张 PNG、3 份 art.json、糖猫舞蹈时间表与 8 个 WebP 图包 及 10 个成品语音文件，不需要另取素材。构建使用 Python 3.9 以上的标准库，不发起下载。

## macOS

需要 Swift 编译器、macOS SDK 和命令行工具。默认构建本机架构，部署目标为 macOS 13.0。本次用 Apple 芯片与 Swift 6.3.2 验证。

```sh
sh mac/build.sh
open "build/app/哈基米桌宠.app"
```

第一行生成带本地临时签名的完整应用，第二行启动它。项目许可附在应用的 Contents/Resources 目录。若已有同名应用，构建会停止。重新构建前，请先退出对应版本并将旧应用移到别处。

如需独立体验，运行 `sh mac/build.sh --trial`，结果在 `build/trial/哈基米桌宠.app`。它使用单独的应用标识 `local.hachipet.community.trial040.skins`。每个来源只能由一个同版桌宠接收。换用本版前请先在其他版本停用并退出，避免重复提示。

## Windows x64 预览

需要 .NET Framework 4.8 的 64 位框架编译器、可执行的 `python` 3.9+ 和 Microsoft Edge WebView2 Runtime。运行时和构建用 SDK 是两个独立组件。

先准备 [Microsoft.Web.WebView2 1.0.3650.58](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3650.58) 的原始 nupkg，放在 `win\obj\webview2.nupkg`。构建会核验 SHA-256，预期值为 `911a472128c82ac8baa0c486c23342cc9dd6e7dc50d754e676726642ca065c60`。脚本仅从中提取两份 DLL 与两份声明。

在命令提示符中执行以下两行。

```bat
win\build.cmd
win\build\app\HachiPet.exe
```

请一起保留 exe、DLL、web、tools 和随附文档。普通版使用优化编译并关闭调试符号，兼容框架编译器，无需 Roslyn 专有选项。构建后会自动核对发布目录，打包前再按[发布清单](RELEASING.md)验证。若已有 win\build\app 目录，请先移走旧构建。WebView2 数据目录被系统策略或环境变量改写时，程序会停止启动，避免误用其他配置。

Windows 扩展桌面下，桌宠从主屏启动。按住左键拖到另一块屏幕，松手后落在该屏的工作区。“叫她回来”会把桌宠送到当前屏幕右侧。整个桌面统一使用系统缩放比例，跨越不同 DPI 的屏幕时保持抓取位置和像素大小。显示器布局改变后回到主屏。

## Linux（预览）

需要 Python 3.10+、PyGObject、GTK 4 和 WebKitGTK 6.0；托盘图标另用一个小的 GTK 3 进程（GTK 4 已移除 `Gtk.StatusIcon`）。Ubuntu / Debian：

```sh
sudo apt install python3 python3-gi gir1.2-gtk-4.0 gir1.2-webkit-6.0 gir1.2-gtk-3.0
sh linux/build.sh
build/linux/HachiPet/HachiPet
```

GTK4 + WebKitGTK 6.0 是在 Ubuntu 26.04 上验证的透明 WebGL 路径；GTK3 + WebKit2GTK 4.1 在 XWayland 下会残留透明缓冲旧帧，因此不再使用。构建会复用 `tools/stage.py` 的网页素材清单，并把 `linux/hachipet.py`、`linux/agents.py`、`linux/tray.py` 和一个 `HachiPet` 启动器放进输出目录。`linux/tray.py` 只负责托盘图标和发送点击命令，菜单/页面仍在 GTK4 主进程。GNOME Wayland 下外壳会自动用 `GDK_BACKEND=x11`（XWayland）启动，以便定位、置顶和用 XShape 限制鼠标输入区域；没有 XWayland 时会明确退出，不会留下挡住桌面的全屏窗口。XWayland 在 Wayland 窗口上方收不到全局指针；逗猫棒激活时桌宠窗口会临时占用整个工作区的鼠标输入来跟随鼠标，点宠物外收起逗猫棒并恢复点击穿透。没有托盘图标时，再次运行启动器或 `--show` / `--toggle` 可把躲起来的桌宠叫回来，`--quit` 退出正在运行的实例。

多屏下从主屏工作区启动。按住桌宠拖到另一块屏幕，松手后落在目标屏的工作区。装有 `xvfb`、`xauth` 和 `libxtst6` 时，可用 `python3 tools/test_linux_drag.py` 在独立虚拟显示器里模拟 100% 和 200% 缩放下的三屏拖拽。实际桌面缩放和 XWayland 仍需另验。

Linux 的 Hook 传输使用 `$XDG_CACHE_HOME/hachipet/local.hachipet.hooks3.<source>` 私有 FIFO。`tools/hachipet_hook.py` 已包含 Linux 分支，`tools/setup.py` 的部署流程与 macOS 相同；实际部署仍按 [GUIDE.md](GUIDE.md) 预览、确认再写入。

## 资源与许可

`tools/stage.py` 按白名单复制网页、三套完整皮肤、十句成品语音和许可文件。脚本按 art.json 校验姿势清单，缺少任何一张都会报错。舞蹈的 478 张 WebP 逐张检查封装和长度，按 507 帧时间表播放。人形和原版有 sit_blink，糖猫不眨眼。长条贴图的 cut1 和 cut2 之间应留直筒，分别用于拉伸或重复采样。

源码中的 [MIT](LICENSE)、[美术声明](ARTWORK_LICENSE.md)、[完整 CC 条款](LICENSES/CC-BY-NC-SA-4.0.txt)、[语音许可](VOICE_LICENSE.md)和[组件说明](NOTICE.md)会随两端构建一起输出。Windows 另有 SDK 声明。

## 自测

有 Node.js 22 时，可逐项执行以下命令，无 npm 依赖。行为测试模拟声音调用。

```sh
node tools/test_body.mjs
node tools/test_grow.mjs
node tools/test_brain.mjs
node tools/test_sound.mjs
node tools/test_acts.mjs
node tools/test_doll.mjs
python3 tools/test_setup.py
python3 tools/test_linux_agents.py
```

Mac 钩子测试使用 build 下的私有管道、合成输入和无业务的测试子进程。图形自测使用独立测试应用、透明窗口和一次性网页存储，自动静音，只向自身窗口发送模拟事件并截取自身画面。测试包括两套长条皮肤的下拖收起、人形、糖猫舞蹈、菜单、切换和语音解码。第二条图形命令额外注入启动故障，检查超时重试和手动恢复。

```sh
sh tools/test_agents.sh
sh mac/build.sh --test
mkdir -p build/checks
"build/test/哈基米桌宠.app/Contents/MacOS/HachiPet" --selftest "$PWD/build/checks"
"build/test/哈基米桌宠.app/Contents/MacOS/HachiPet" --selftest "$PWD/build/checks" start
```

Windows 的图形自测会显示窗口和底板，采样测试点颜色，保存自身 WebView 截图与诊断结果。仅在允许占用桌面时执行。使用本地固定磁盘上的全新或空白结果目录，父目录须已存在。禁止放入程序、构建、偏好目录或使用链接。先移走旧自测构建和结果，避免覆盖。

```bat
win\build.cmd --test
start "" /wait win\build\test\HachiPet.SelfTest.exe --selftest win\shots
```

退出码 0 表示自测通过，1 表示检查或运行失败，2 表示参数错误，3 表示启动或隔离失败，4 表示窗口反复拦截点击，5 表示结果目录不可用。`selftest.txt` 记录检查项、版本、尺寸、统计值及失败阶段和数字代码。窗口命中仅区分自身、其他或未知及透明状态。`routing.log` 仅记录异常处理动作和窗口层。结果与截图留在指定目录，反馈时只摘录必要的检查名和代码。不要对外分享原始日志、控制台输出或整个目录。

Windows 手动验收可在新的命令提示符先执行 `set HACHIPET_TEST_MODE=1`，再从同一窗口打开普通版。先确认没有其他同版实例占用单实例锁。结束后关闭这个命令提示符，勿持久设置环境变量。

两种测试都禁用真实钩子接收，强制使用独立的 `%TEMP%\HachiPet-Test-<随机值>\webview2` 和 InPrivate。临时目录应位于程序和真实偏好之外的本地固定磁盘，目录链不能含链接或联接点。初始化失败、目录不符或隐私模式不符即停止，不切换到真实配置。关闭时等待浏览器释放，仅尝试清理本次有归属标记且无重解析点的临时数据。超时、崩溃或文件占用可能留下临时目录，自测可能记录 `WARN TEMP_RETAINED`。确认进程已结束和目录归属前不要删除，禁止通配清理。正常版继续使用 `%LOCALAPPDATA%\HachiPetCommunity\profile`。

验证鼠标穿透时，先在桌宠关闭时试一次，再开桌宠重复。在记事本新建一页，输入几个测试词，确认单击能定位、双击能选词、右键能打开菜单。在桌宠周围和屏幕中间各试一次，再检查拖动、右键菜单和「躲起来 / 出来」。记录系统版本、WebView2 版本、缩放和后方程序实际收到的点击。若桌面无法操作，可用 Ctrl + Shift + Esc 打开任务管理器，只结束本次测试的 HachiPet.exe。

验证 Windows 右键菜单时，切到原版皮肤，让记事本获得焦点，再右键点桌宠。单击记事本里的另一个位置，菜单应收起，光标应一次就移到点击处。重新打开菜单，在「小动作」子菜单按一次 Esc 应只收起子菜单，再按一次应关闭主菜单。分别试过 Esc、「快进看她变长」和「小动作 → 滚圈圈」后，确认能直接在记事本继续输入，也能立刻重开菜单。最后检查托盘菜单，确认点按和拖动桌宠仍不抢焦点。

Windows 图形自测最后会模拟左右屏往返拖动。有多块显示器时使用当前布局，只有一块时将工作区分为左右两段。真机验收时请另试副屏在左侧或上方、不同缩放比例、任务栏位于不同边缘和拔掉副屏。确认跨屏时不跳动，松手后可重新抓取、打开右键菜单，原位置可点击穿透。

两端仍需另验普通启动、真实多屏、视频、全屏、实际音量、休眠恢复与长期运行。Windows 真机自测结果请与交叉编译结果分开记录。

## 可选接入和离线验证

查看 [GUIDE.md](GUIDE.md) 选择来源。以下测试均不需要安装或启动任何 AI 客户端。可在项目根目录执行 `python3 -I -S -B tools/test_setup.py`，Windows 把 `python3` 换成 `python`。它在 build 内创建临时项目，验证预览、重复安装、备份、撤销和写入失败后的恢复。

Mac 运行上面的 `sh tools/test_agents.sh`。另可在登录的图形会话内执行无窗口菜单测试，复制内容只送入内存变量。

```sh
mkdir -p build/menu-home/Library/Caches
swiftc -j 1 -parse-as-library -module-cache-path build/modules -o build/test_menu mac/agents.swift mac/scope.swift mac/hooks.swift mac/wait_menu.swift tools/test_menu.swift
build/test_menu "$PWD/build/menu-home" "$PWD/WAIT_AI.txt"
```

Windows 在命令提示符中执行下列命令，使用随机命名的测试映射，无需 WebView2。

```bat
if not exist build mkdir build
"%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /platform:x64 /out:build\hook-test.exe /r:System.Web.Extensions.dll win\Agents.cs win\Scope.cs win\Hooks.cs tools\test_hooks.cs
python -B tools\test_hooks.py cs build\hook-test.exe
```

还可用同一框架编译器验证隔离和诊断逻辑。下列探针只操作新建的合成样本，保存在 `build\privacy-check` 下面，不接触真实配置。图形行为仍需另验。

```bat
if not exist build mkdir build
"%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /debug- /codepage:65001 /platform:x64 /out:build\privacy-test.exe win\Privacy.cs tools\test_privacy.cs
build\privacy-test.exe build\privacy-check
```

## 单会话离线检查

先运行上面的 Swift 或 C# 接收器测试并保留测试程序，另需 Node 22。在同一根目录运行对应的一行。只使用合成事件和私有测试入口。

```sh
python3 -B tools/test_control.py swift build/test_agents
```

```bat
python -B tools\test_control.py cs build\hook-test.exe
```

这会在临时项目安装三家技能，用生成的命令和钩子检查本版脚本与原生接收器，再把合成结果送入页面逻辑。授权偏好用内存替身，测试模拟重建接收器，不会修改真实授权。不能代替真实客户端或 Windows 图形验收。日常使用见[会话配对指引](PAIRING.md)。
