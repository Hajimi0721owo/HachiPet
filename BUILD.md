# 从源码构建

在项目根目录运行命令。源码已包含原版和糖猫玩偶的 23 张 PNG、2 份 art.json 及 10 个成品语音文件，不需要另取素材。构建使用 Python 3.9 以上的标准库，不发起下载。

## macOS

需要 Swift 编译器、macOS SDK 和命令行工具。默认构建本机架构，部署目标为 macOS 13.0。本次用 Apple 芯片与 Swift 6.3.2 验证。

```sh
sh mac/build.sh
open "build/app/哈基米桌宠.app"
```

第一行生成带本地临时签名的完整应用，第二行启动它。项目许可附在应用的 Contents/Resources 目录。若已有同名应用，构建会停止。重新构建前，请先退出对应版本并将旧应用移到别处。

## Windows x64 预览

需要 .NET Framework 4.8 的 64 位框架编译器、可执行的 `python` 3.9+ 和 Microsoft Edge WebView2 Runtime。运行时和构建用 SDK 是两个独立组件。

先准备 [Microsoft.Web.WebView2 1.0.3650.58](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3650.58) 的原始 nupkg，放在 `win\obj\webview2.nupkg`。构建会核验 SHA-256，预期值为 `911a472128c82ac8baa0c486c23342cc9dd6e7dc50d754e676726642ca065c60`。脚本仅从中提取两份 DLL 与两份声明。

在命令提示符中执行以下两行。

```bat
win\build.cmd
win\build\app\HachiPet.exe
```

请一起保留 exe、DLL、web 和声明文件。若已有 win\build\app 目录，请先移走旧构建。WebView2 数据目录被系统策略或环境变量改写时，程序会停止启动，避免误用其他配置。

## 资源与许可

`tools/stage.py` 按白名单复制网页、两套完整皮肤、十句成品语音和许可文件。脚本按 art.json 校验姿势清单，缺少任何一张都会报错。原版有 sit_blink，糖猫不眨眼。长条贴图的 cut1 和 cut2 之间应留直筒，分别用于拉伸或重复采样。

源码中的 [MIT](LICENSE)、[美术声明](ARTWORK_LICENSE.md)、[完整 CC 条款](LICENSES/CC-BY-NC-SA-4.0.txt)、[语音许可](VOICE_LICENSE.md)和[组件说明](NOTICE.md)会随两端构建一起输出。Windows 另有 SDK 声明。

## 自测

有 Node.js 22 时，可逐项执行以下命令，无 npm 依赖。行为测试模拟声音调用。

```sh
node tools/test_body.mjs
node tools/test_grow.mjs
node tools/test_brain.mjs
node tools/test_sound.mjs
```

Mac 解析器测试在 build 里创建合成日志。图形自测使用独立测试应用、透明窗口和一次性网页存储，自动静音，只向自身窗口发送模拟事件并截取自身画面。测试包括两套皮肤下拖收起、切换和语音解码。

```sh
sh tools/test_agents.sh
sh mac/build.sh --test
mkdir -p build/checks
"build/test/哈基米桌宠.app/Contents/MacOS/HachiPet" --selftest "$PWD/build/checks"
```

Windows 的图形自测会显示窗口和底板，采样测试点颜色，保存 WebView 截图与日志。仅在允许占用桌面时执行。

```bat
win\build.cmd --test
start "" /wait win\build\test\HachiPet.exe --selftest win\shots
```

Windows 自测的网格只检查采样点命中了哪扇窗口。自测目录里的 `routing.log` 仅在检测到拦截或恢复异常时记录处理动作和窗口层，不保存光标坐标。分享前请检查 `selftest.txt` 中可能包含的进程名和窗口类名。

Windows 手动验收可在新的命令提示符先执行 `set HACHIPET_TEST_MODE=1`，再从同一窗口打开普通版。它会使用全新空会话目录和独立 WebView2 配置，程序目录需要可写。请先确认没有其他同版实例占用单实例锁。

验证鼠标穿透时，先在桌宠关闭时试一次，再开桌宠重复。在记事本新建一页，输入几个测试词，确认单击能定位、双击能选词、右键能打开菜单。在桌宠周围和屏幕中间各试一次，再检查拖动、右键菜单和「躲起来 / 出来」。记录系统版本、WebView2 版本、缩放和后方程序实际收到的点击。若桌面无法操作，可用 Ctrl + Shift + Esc 打开任务管理器，只结束本次测试的 HachiPet.exe。

两端仍需另验普通启动、真实多屏、视频、全屏、实际音量、休眠恢复与长期运行。Windows 真机自测结果请与交叉编译结果分开记录。

## Antigravity 可选接入

适用于支持 Google [原生 Hooks](https://antigravity.google/docs/hooks/) 的本机桌面 App 和 CLI。两端都要使用和本版桌宠配套的 `tools/antigravity.py`，使用已有的 Python 3.9+。旧版脚本与新版接收器不通用。桌宠不会安装钩子。只想用 Claude Code 和 Codex 可以跳过本节。

若你愿意在自己信任的项目开启，把下面的 `hachipet` 项合入该项目的 `.agents/hooks.json`，保留已有项。示例里的解释器和脚本都要换成可信的本机绝对路径。Mac 的命令由 sh 执行，Windows 由 cmd.exe 执行。Windows 可将命令写成 `C:/Python313/python.exe -I -S -B C:/HachiPet/tools/antigravity.py`，Stop 命令末尾另加 ` --stop`。含空格的路径在 JSON 字符串内用 `\"` 包住。不要把个人路径提交到共享仓库。

```json
{
  "hachipet": {
    "PreInvocation":  [{"command": "/opt/python/bin/python3 -I -S -B /opt/HachiPet/tools/antigravity.py", "timeout": 2}],
    "PostInvocation": [{"command": "/opt/python/bin/python3 -I -S -B /opt/HachiPet/tools/antigravity.py", "timeout": 2}],
    "Stop": [{"command": "/opt/python/bin/python3 -I -S -B /opt/HachiPet/tools/antigravity.py --stop", "timeout": 2}]
  }
}
```

CLI 可用 `/hooks` 查看加载情况。桌面 App 的[受限项目](https://antigravity.google/docs/workspace-trust/)不加载项目钩子。取消时可能没有 Stop，长时间无进展会暂停显示忙碌。确认桌宠的「本次观察 Agent…」后，从下一次主会话调用模型开始计时。要停止接收，选「停止观察 Agent」。若也不想让 Antigravity 再调用脚本，停用或移除自己加的 `hachipet` 项。输入范围、漏报条件和测试边界见 [BRIDGE.md](BRIDGE.md#antigravity-的匿名事件)。

**无界面测试**只用合成输入，使用项目根目录下的 `build`。Mac 运行 `sh tools/test_agents.sh` 即可。Windows 在命令提示符运行以下命令，使用随机命名的测试映射，不需要 WebView2。

```bat
if not exist build mkdir build
"%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /platform:x64 /out:build\ant-test.exe /r:System.Web.Extensions.dll,System.Runtime.Serialization.dll win\Agents.cs win\Antigravity.cs tools\test_antigravity.cs
python -B tools\test_antigravity.py cs build\ant-test.exe
```
