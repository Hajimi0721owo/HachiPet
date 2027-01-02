<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/cover.png">
  <img src="docs/cover.webp" width="100%" alt="HachiPet 哈基米桌宠 · 拎一下，长一截。松开手，又弹回一小团。陪你等 AI 干活。">
</picture>
</p>

<h3 align="center">HachiPet · 哈基米桌宠</h3>

<p align="center"><strong>拎一下，长一截。松开手，她又弹回一小团。</strong><br>平时能趴着打盹，也能抱住大肥鱼。有 AI 在干活时，还能请她在墙边敲电脑。</p>

<p align="center">
  <a href="GUIDE.md"><strong>从启动到接入</strong></a> · <a href="#三种皮肤和小动作">怎么玩</a> · <a href="#陪你等-ai-干活">等 AI</a> · <a href="#获取与隐私">获取</a> · <a href="#许可与署名">许可</a>
</p>

## 三种皮肤和小动作

**右键就能换皮肤，也能点「小动作」。** 首次启动无需登录，默认静音，默认不接收 AI 任务。三套皮肤、10 句语音和互动音效都在源码里。

**[v0.4.0](https://github.com/Hajimi0721owo/HachiPet/releases/tag/v0.4.0) 新增人形皮肤和糖猫舞蹈。** 摸摸人形的头会冒爱心，拎起来她会蹬腿。切到糖猫玩偶，点「小动作 → 跳舞」就能看她跳一整段。

<p align="center">
  <img src="docs/skins.webp" width="100%" alt="原版哈基米与糖猫玩偶双皮肤互动一览：坐姿、拎起变长、抱大肥鱼与逗猫棒、趴睡与屏顶倒挂">
</p>

| 皮肤 | 右键能选的小动作 | 拎起来会怎样 |
| --- | --- | --- |
| 原版 | 滚圈圈、弹簧步、吃小鱼干、洗澡 | 猛地一拎就变长，停住慢慢缩回来 |
| 糖猫玩偶 | 滚圈圈、弹簧步、跳舞 | 和原版一样，松手后弹回一小团 |
| 人形 | 吃小鱼干、伸懒腰、转圈圈、打瞌睡、打游戏、变魔术、吹泡泡 | 轻轻蹬腿，不会变长 |

坐好后可以选「随便来一个」，她闲着也会自己玩。糖猫点「跳舞」跳约 23 秒，自己起舞约 9 秒。音符是画面特效，舞蹈没有配乐。拎起她或拿出逗猫棒就能打断。

- **大肥鱼逗猫棒**：右键点她或打开菜单选「拿出逗猫棒」，把大肥鱼放低一点等她抓住。
- **原版和糖猫看倒挂**　选「快进看她变长」，不用装 AI 工具、也不用开观察权限就能直接看她一路爬到屏顶倒挂下来。
- **人形**　点一点会冒爱心，陪你等任务时坐着敲电脑，走开一会儿她可能会偷懒。长度和快进菜单在这套皮肤下会变灰。
- **出声**　默认静音。右键勾选「出声」就能听到预录台词和互动音效，桌宠会记住你的选择。静音时仍会显示气泡。她不会朗读你的聊天。

> 看不到她时先检查「躲起来 / 出来」；她坐着时选「叫她回来」可带回屏幕右侧，Mac 还支持切换屏幕。

## 陪你等 AI 干活

**没装 AI 工具也能玩。** 换到原版或糖猫，右键选「快进看她变长」。想陪你等真实任务，右键进 **「陪我等 AI」**，用 **「复制接入指引」** 把说明交给自己的 Agent，或照[部署指南](GUIDE.md)手动接入。

**DeepSeek Harness（DSH）** 走 [`integrations/dsh`](integrations/dsh/README.md) 的 host 插件：在 DSH 插件管理器安装本地 bundle 后，右键选「DeepSeek Harness」，同样可以只陪当前会话或记住配对。Windows 上配对前先在 DSH 把该会话切到「完全权限」；「工作区内修改」会挡住本地配对通道，直接得到 `unconfirmed`。

**想只陪一个会话，就说「哈基米，陪我干活」。** 首次在可信项目接入，按客户端要求审查钩子，再点对应工具选「记住，只等我叫她」。以后打开桌宠，在该项目的新主会话说这句话。等 Agent 确认配对，从下轮起陪你，不用填编号。重启只等你再叫她，不记会话。没确认时见[操作与兼容条件](PAIRING.md)。

> **从 v0.3.0 升级**　新版不再读取聊天日志，三家工具都改用本地钩子（Hooks 3）。之前接过 AI 的朋友，请按[迁移说明](GUIDE.md#停用迁移和卸载)重新接入。只玩桌宠可以跳过。

Codex、Claude Code、Antigravity 和 DeepSeek Harness（DSH）可分开授权，也能只开本次或明确选本次全部会话。勾选仅说明接收入口已开。任务跑到 45 秒后仍有进展，她才可能开始敲电脑。长时间安静会暂时坐回去，没收到正常结束就不报喜。

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/watch-ai-dark.webp">
  <img src="docs/watch-ai.webp" width="100%" alt="陪你等 AI 干活：满 45 秒起身敲电脑，离开 3 分钟长到屏顶倒挂，碰键鼠立刻缩回；观察默认关闭，绝不上传会话">
</picture>
</p>

| 原版与糖猫的变长模式 | 有任务在跑时 |
| :--- | :--- |
| **一点点（默认）** | 通常满 45 秒才起身；键鼠安静约 3 分钟后放开长高；回来碰一下键鼠，长条立刻缩回去 |
| **随便长** | 一边用电脑也可以看着她一路长高 |
| **不变长** | 不再自动站起来，任务结束时仍然会探头报信 |

原版和糖猫工作时点一下头，或按住头往下拖再松手，她会先坐下休息至少 10 分钟（并等当时那批任务结束）。报信代表收到了正常结束事件，实际结果请回原工具确认。取消勾选或全部停止会立即停收并忘记相应授权。退出桌宠会清除绑定，保留主动记住的来源。这些操作都不会打断任务。「躲起来」和「不变长」会保留接收。

## 让 Agent 帮你构建或定制

把下面这段发给自己的本地 Agent。已有应用想接入 AI，可直接复制[菜单里的同一段指引](WAIT_AI.txt)。

```text
请帮我构建 HachiPet v0.4.0。优先用我提供的同版源码，缺少时从 https://github.com/Hajimi0721owo/HachiPet 获取 v0.4.0 标签。
先读 AGENTS.md、BUILD.md、GUIDE.md。
先说明缺少的依赖，保留旧应用和偏好，等我确认再安装或启动。不自动下载其他版本。
默认静音、三项接收都关闭，不读聊天记录，不更改 AI 配置，不上传文件。
```

## 获取与隐私

[下载 v0.4.0 源码 ZIP](https://github.com/Hajimi0721owo/HachiPet/archive/refs/tags/v0.4.0.zip) · [构建说明](BUILD.md) · [更新记录](CHANGELOG.md)

这个版本只发布源码，包含三套皮肤和语音。请先按上面的指引让本地 Agent 帮你构建，或自己编译。构建完成后按下表启动。

| 平台 | 运行方式 | 说明 |
| :--- | :--- | :--- |
| **Mac · Apple 芯片** | 将「哈基米桌宠.app」拷到应用程序目录后双击（无 Dock 图标，菜单栏出现猫图标或「喵」） | 目标 macOS 13+，源码构建见 [BUILD.md](BUILD.md#macos) |
| **Windows · x64 预览** | 将整包解压到同一文件夹后双击 `HachiPet.exe`（托盘图标可能收在 `∧` 里） | 需 .NET 4.8 与 WebView2 Runtime，保留同目录 DLL 与 `web`，构建见 [BUILD.md](BUILD.md#windows-x64-预览) |
| **Linux · 预览** | 运行 `build/linux/HachiPet/HachiPet`；没有托盘时再次运行或 `--show` / `--toggle` 叫回，`--quit` 退出 | 需 Python 3.10+、GTK 4 与 WebKitGTK 6.0（托盘图标使用独立 GTK 3 小进程）；GNOME Wayland 需要 XWayland，构建见 [BUILD.md](BUILD.md#linux) |

各平台都需要可用的 WebGL 2。如系统拦截未签名应用，请核对来源或按 [构建说明](BUILD.md) 在本机自行编译，保留系统安全设置。

<details>
<summary><strong>v0.4.0 验证范围</strong>　Mac、Windows 和可选的 AI 接入</summary>

- **Mac**　已在 Apple 芯片上验证启动恢复、原生菜单、三套皮肤、舞蹈播放与打断。应用使用本地签名，未经 Apple 公证。
- **Windows x64 预览**　在 Windows 11 真机上通过 62 项原生自测和 57 项补充交互检查。自动检查的 1,152 个透明区域采样点均未拦截点击。不同屏幕缩放和 WebView2 版本的表现可能有差异。感谢 [@shadiu114514 在 PR #1 中提供的反馈与验证](https://github.com/Hajimi0721owo/HachiPet/pull/1)。
- **陪我等 AI**　使用真实接入脚本和模拟事件验证了会话筛选、停用和过期处理。Linux 上已用真实 Codex 0.180.0、Claude Code 2.1.358（两者使用 DeepSeek API）和 DSH 0.2.2-rc.1 验证接收、配对和等待；Antigravity 未实机验收。
- **Linux 预览**　在 Ubuntu 26.04 / GNOME 50.1 Wayland 上验证了 Python/GTK4/WebKitGTK 6.0 宿主、透明 WebGL 窗口、三套皮肤页面、右键菜单、X11 输入区域（只让宠物矩形接收鼠标）、显示/隐藏与退出、Hook FIFO。已用真实 DSH 0.2.2-rc.1、Codex 0.180.0 和 Claude Code 2.1.358（后两者使用 DeepSeek API）验证接收、配对和等待状态；Antigravity 未实测。GNOME Wayland 下需要 XWayland（通过 X11 后端运行）；没有 `DISPLAY` 时程序会报错退出，不提供原生 Wayland 后端。

</details>

<details>
<summary><strong>隐私与数据细节</strong>　平时读什么、同意观察后读什么</summary>

- **平时**　使用光标位置、鼠标按键状态和屏幕工作区判断点击范围。Mac 另读取窗口边界与层级以避开全屏。Windows 会检查空白处命中的窗口，普通版不写入鼠标穿透日志。Linux 用 X11/XWayland 的指针与按键状态，并把输入区域限制在宠物矩形；GNOME Wayland 下运行在 XWayland。不录屏、不录音、不记录键盘内容。
- **Windows 测试**　手动测试和图形自测都使用独立临时目录与 InPrivate，退出时尽力清理。异常中止可能留下临时数据。图形自测会保留指定的本地截图和检查结果，详见[自测说明](BUILD.md#自测)。
- **陪我等 AI**　桌宠不扫描会话目录，也不补读历史。已配置的钩子由客户端启动，标准输入可能含提示词、路径和工具输出。未开启相应接收时，脚本在读输入前退出。开启时只在内存中提取状态和匿名代号，配对还会核对专用命令和随机回执。Antigravity 还会在识别出直接调用的 agy 时核对它是否退出。桌宠另看键鼠空闲时长，Mac 还用系统电源断言估计视频播放。
- **DSH 插件**　`integrations/dsh` 的 host 插件在本地订阅 DSH 的 `session/event`，与钩子脚本之间用标准输入；普通事件只带会话、轮次、事件名和结束原因。配对时只为严格命中配对命令形式的 shell 调用附带调用号、命令、cwd，结果只转发 `HACHI3-<32 hex>` 回执；不写日志或传给页面，子代理跳过。
- **本地处理**　页面只收到临时编号、工具名、开始时间、工作状态和正常收工时间。桌宠不保存或上传会话，不改 AI 配置。按请求授权只记来源开关。部署工具经确认才写项目。Linux 的 Hook FIFO 位于 `$XDG_CACHE_HOME/hachipet`（默认 `~/.cache/hachipet`），按需授权位于 `~/.config/hachipet/preferences.json`。停用接收后钩子仍可能被客户端调用，要彻底移除请看[部署指南](GUIDE.md)。事件边界见[桥接说明](BRIDGE.md)。

</details>

<details>
<summary><strong>退出与彻底清理偏好</strong>　移走缓存与拉伸纪录</summary>

先用「全部停止并忘记」撤销已记住的授权。若已配置钩子，先按[部署指南](GUIDE.md)移除。再从菜单选「退出」后移走应用或解压文件夹即可。如需同时清除皮肤、大小、静音、长度、拉伸纪录与缓存，可只移走对应目录（请勿删除整个 Library、WebKit 或 AI 工具会话目录）：

| 平台 | 仅清理本版本对应的偏好与缓存 |
| :--- | :--- |
| **Mac** | 访达 `⇧⌘G` 前往 `~/Library/WebKit/` 与 `~/Library/Caches/`，只移走 `local.hachipet.community.skins`；独立体验版对应 `local.hachipet.community.trial040.skins`。屏幕选择和按需授权另存于 `~/Library/Preferences/` 同名 `.plist` |
| **Windows** | 资源管理器前往 `%LOCALAPPDATA%\HachiPetCommunity`，移走其中的 `profile`（三套皮肤共用）。按需授权另存于当前用户注册表，优先从菜单忘记 |
| **Linux** | 退出后移走 `~/.local/share/hachipet`（网页存储）与 `~/.cache/hachipet`（WebKit 缓存和 Hook FIFO）；按需授权在 `~/.config/hachipet/preferences.json` |

</details>

## 一起改进桌宠

发现她哪里卡住了，或是想到了好玩的小动作？欢迎[开个 Issue](https://github.com/Hajimi0721owo/HachiPet/issues)。改错字、补玩法说明，提一个文档 PR 就好。

现在很多朋友都用 AI 帮忙写代码，我们自己也是。AI 写得快，但要逐行看懂这些改动却需要不少时间。一次改动多了，审查时也容易漏掉潜在的安全问题。

桌宠平时会常驻在你的电脑上，还可以通过 Hooks 和 AI 工具互动。为了保护大家的设备和数据安全，我们不直接合并代码 PR。采纳你的思路后，我们会自己动手实现和测试，尽量缩小改动范围，方便逐项检查。

我们也想让大家知道是谁帮了忙。欢迎按[双 PR 指南](CONTRIBUTING.md)把代码和[贡献记录](https://github.com/Hajimi0721owo/HachiPet/blob/main/CONTRIBUTORS.md)分开提交。我们会核对并合并贡献记录，保留你的署名。采纳你的方案后，我们还会在[更新记录](CHANGELOG.md)里感谢你，附上原 PR 的链接。

## 许可与署名

| 内容 | 许可与范围 |
| :--- | :--- |
| 自有程序与文档文字 | [MIT](LICENSE)（使用与分发时保留许可与版权声明） |
| v0.3.0 已有的两套皮肤与大肥鱼玩具 | [CC BY-NC-SA 4.0](ARTWORK_LICENSE.md)（署名、非商业性使用、相同方式共享） |
| 新增人形、动作图与糖猫舞蹈 | 见[素材来源与使用范围](ARTWORK_LICENSE.md)。第三方元素不在项目的 MIT 或 CC 授权内 |
| 10 句 AI 合成成品语音 | [桌宠语音许可](VOICE_LICENSE.md)（允许创作、作品收益与免费分享；出售音色、收费合成或代配须先获书面同意） |

角色原案 **@ZipZipPipe**　·　大肥鱼原角色 **@上善无形**　·　配音由工作室使用 [HachiMic](https://github.com/Hajimi0721owo/HachiMic) 制作

HachiPet 是免费、非营利的同人项目。糖猫舞蹈参考了《英雄联盟》中格温的舞蹈，未附游戏录像或原配乐。Riot Games 未赞助或认可本项目。详见[素材说明](ARTWORK_LICENSE.md)。

## Star 趋势

<a href="https://www.star-history.com/#Hajimi0721owo/HachiPet&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=hajimi0721owo/hachipet&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=hajimi0721owo/hachipet&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=hajimi0721owo/hachipet&type=Date" />
 </picture>
</a>

---

<p align="center">
  想给自己的 AI 也配一个声音？<a href="https://github.com/Hajimi0721owo/HachiMic"><strong>试试 HachiMic（哈基麦）</strong></a>
  <br>
  <sub>本地声音复刻、逐句配音与 AI 实时语音对话工作室</sub>
</p>

<p align="center">
  <a href="BUILD.md">源码构建</a> · <a href="BRIDGE.md">桥接说明</a> · <a href="NOTICE.md">第三方声明</a> · <a href="CONTRIBUTING.md">参与改进</a>
</p>
