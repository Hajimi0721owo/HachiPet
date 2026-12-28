# 外壳与本地页面

Mac 用 WKWebView 加载 `pet://app/index.html`。Windows 把 `https://hachipet.example/` 映射到本地 web 文件夹，此域名仅作虚拟来源。Linux 用 WebKitGTK 6.0（GTK4）注册 `pet://` 并同样加载 `pet://app/index.html`；GNOME Wayland 下优先通过 XWayland（X11）运行，以便定位/置顶窗口并用 XShape 限制输入区域。各端限制主页面跳转和消息来源，页面内容安全策略限制脚本、图片和数据请求。没有 HTTP 服务、模型调用、账号登录或应用内更新器。这里描述的是本项目的代码行为，未对系统组件做网络抓包。

## 页面发给外壳

Mac 和 Linux 用 `webkit.messageHandlers.pet`，Windows 用 `chrome.webview.postMessage`。坐标是窗口左上角起算的 CSS 像素。单屏窗口对应工作区。

Linux 外壳在加载前设置 `window.petKeepAudioActive = true`。静音启动时不创建音频上下文。首次开启声音后保留上下文，避免 WebKitGTK 从休眠恢复时阻塞拖动。再次静音会停止播放。

Windows 多屏时，外壳在页面加载前注入 `window.petScreens`，主屏排第一。每项为 `[屏幕边界, 工作区]`，矩形格式为 `[x, y, 宽, 高]`。外壳先减去虚拟桌面的物理原点，再统一按系统 DPI 换算。页面在拖动时保留原工作区坐标，松手时按光标所在屏幕切换工作区。外壳将命中框裁剪到各屏工作区，任务栏和显示器之间的空白区域保持穿透。

Linux 多屏时设置 `window.petMovingView = true`，窗口覆盖桌面，外壳在页面加载前注入 `window.petScreens`。每项是 `[屏幕边界, 工作区]`，两个矩形都用 `[x,y,w,h]`，主屏排第一。拖动时透明窗口和坐标原点保持不变，内部 WebView 随桌宠平移，尺寸按各工作区的最大宽度和最大高度确定。松手后桌宠在目标工作区落地。

| type | 字段与用途 |
| --- | --- |
| ready | 页面加载结束。正常启动不会因此读取任何会话 |
| hit | rects 是一组 [x,y,w,h]。决定接收鼠标的范围，工作时只盖住头部。Linux 多屏时另带 `view: [x,y]`，表示 WebView 在窗口中的左上角。`rects` 已是窗口坐标，无需再加 `view` |
| screen | Linux 多屏松手换屏时发送目标屏的零基索引 `index`。外壳据此限定菜单和逗猫棒的输入区域 |
| want | pointer 和 every 表示是否需要持续传递光标及间隔毫秒数 |
| menu | 在光标处显示菜单 |
| state | muted、toy、asleep、grow、size、skin、acts（当前小动作名列表）、long（能否变长）。follow 只表示允许自动变长，与钩子授权无关 |

## 外壳调用页面

| PET 方法 | 用途 |
| --- | --- |
| agents(list) | 每项含 id、who、start 和 working。id 是观察期间的随机编号，who 是 Claude Code、Codex、Antigravity 或 DeepSeek Harness，start 用 Unix 秒。仅正常收工行附 end，表示钩子收工的 Unix 秒。working 为布尔值，各来源都可用 null 表示暂时未知。页面看不到来源的原始标识 |
| stopAgents(who?) | 撤掉指定来源的任务、待报、气泡及排队中的报信声。无参数表示全部。原生端先关闭相应入口 |
| user(seconds, watching) | 观察期间的键鼠空闲时长及视频判断。Windows 的 watching 固定为 false |
| setScreens(screens) | Windows 和 Linux 更新显示器布局，回到主屏工作区。单屏传 `null` |
| pointer(x,y) | 光标相对窗口的位置，可在窗口外 |
| setSize、home、skin | 0.75、1 或 1.4 倍。坐着时回到右侧。原版用 anime，糖猫玩偶用 tang，人形用 human |
| act(name?) | 无参数随机挑选。只允许当前皮肤支持的动作，人形禁用长度和快进，跳舞只在糖猫可选 |
| grow、toy、mute、demo | 长度用 none、little、free。玩具和静音用布尔值。快进使用模拟时钟 |

## 陪我等 AI

首次默认全关。用户可按来源授权本次接收，或选择记住按请求配对。记住后重启仅开待配对入口。前三家走 [Hooks 3 接入流程](GUIDE.md)；DSH 走 [`integrations/dsh`](integrations/dsh/README.md) 的 host 插件。原生端和脚本均不访问聊天记录，无文件监听、尾读或补读。桌宠端没有常驻辅助程序。菜单勾选只表示允许接收。运行时钩子不写配置，不向客户端注入上下文。

- 每个来源有独立入口。Mac 在个人 Library/Caches 中使用仅本人可读写的 FIFO，Windows 在登录会话内使用命名内存映射和互斥量，Linux 在 `$XDG_CACHE_HOME/hachipet`（默认 `~/.cache/hachipet`）使用仅本人可读写的 FIFO。关闭时丢弃队列和计时，重开更换盐值。其他同用户进程仍可能模拟事件。
- 尝试打开入口之后才消费标准输入。最多读 1 MiB 加一字节，超限整条放弃。在内存中把会话和轮次按入口盐值映射为 32 位十六进制代号。145 字节定长消息包含动作、匿名代号、Unix 微秒、可选进程号和创建时间、会话代号、附加代号、操作码及换行。只有 Antigravity 新一轮会沿直接启动链核对 agy，进程退出可静默撤下，存活本身不能开工或续时。原生端向页面另发随机编号。
- Codex 依赖 session_id 和 turn_id。Claude Code 依赖 session_id 和 prompt_id。主轮 UserPromptSubmit 开工，PreToolUse 和 PostToolUse 续时，Interrupt、StopFailure 和异常结束静默撤下。子代理不能开工或收工。两家仅接受带有效结束标志和非空最终响应的 Stop，不分析响应内容。Stop 表示响应结束，无法保证业务结果或其他钩子会不会要求继续。Claude 还需后台任务与会话定时任务列表明确为空，缺任一列表时宁可漏报。
- Antigravity 用根对话编号。只在主轮 PreInvocation 且 invocationNum 为 0 时开工，后续调用、PostInvocation 和后台未完的正常 Stop 只续时。仅主轮 fullyIdle 为真、原因 NO_TOOL_CALL 且无错误才正常收工。子任务结束不结束主轮。没有独立轮次标识，快速重开、延迟乱序和重复投递可能漏报或归错轮，避免重复注册。
- DeepSeek Harness（DSH）由 host 插件订阅 `session/event`：主会话 `turn/start` 开工，`step/start`、`step/end`、`tool/call`、`tool/result` 续时，`turn/end` 只在 `reason.kind == "completed"` 时正常收工，其他原因静默撤下。插件跳过 `origin == "subagent"` 和 `delegationDepth > 0` 的会话。普通事件只带会话、轮次、事件名和结束原因；只有命中配对命令形式（同一脚本、`-I -S -B`、`bind`/`result` 等 + `dsh`）的 shell 调用才附带 command/cwd/调用号，结果只转发完整匹配 `HACHI3-<32 hex>` 的回执文本。配对帧用 DSH 事件的提交时间，避免 P 子进程排队导致时间倒序。Windows 上 DSH 的「工作区内修改」等沙箱会挡住这个本地通道，配对命令需要在「完全权限」的会话里运行。
- 原生侧约每两秒取一次。以钩子事件时间计算时长，短于 45 秒或取到时已结束超过 120 秒的任务静默撤下。页面仅对见过开工且收到正常结束的长任务报信。约 12 秒无进展时暂停工作显示，末项暂停后约 6 秒坐回，后续进展可恢复。起身要求满 45 秒后仍有活动证据。由专属 agy 进程核对的调用沿用退出检测。所有来源无事件约 11 分钟后过期，不把沉默当完成。每家上限 256 个活动任务，保留至多 512 条短期去重记录，入口忙碌、队列满、字段缺失或超大输入可能漏报。

## 会话筛选

按需模式初始和重启时都等待配对，拒绝扩至全部的命令并返回 restricted。「仅本次全部会话」需单独选择，退出不保留。只在主会话运行[专用命令](PAIRING.md)才发起控制流程。P 记录工具调用，I 由实际命令进程生成随机回执并发送请求，C 从调用完成事件核对回执。两次钩子必须有相同工具调用号、动作和会话，Codex 和 Claude Code 还要同轮；DSH 以会话 + turn 作为轮次代号，并由插件为命中的 shell 调用补上同一调用号、命令和回执。通常暂存调用 90 秒；DSH 的 `tool/call` 早于审批提示，所以 DSH 的调用保留 15 分钟。命令执行后最多等 15 秒。普通模式收到收窄请求先进入待配对，未确认不会扩回全部。已绑定时只接受原会话变更，不同会话只能得到 elsewhere。

单独的结果命令用 ? 查询回执，最多等待 4 秒。Mac 创建私有临时回信 FIFO，Windows 用本地临时映射。回执查询结果只保留约一分钟，切换范围即清。原生端只在内存存放临时标签和控制状态，不向网页发送会话代号。范围变更撤回该来源原有计时、同批结束信号及排队提醒，再提交新快照。用户关闭接收会移除入口，旧回执和旧任务不能在新入口复用。接入程序可看到自己工具的输入输出，客户端自身可能留存，不能把本地筛选当作安全隔离。

Mac 另用系统电源断言、相关进程路径和键鼠空闲时长做估计。Windows 用 GetLastInputInfo，Linux 用 X11/XWayland 指针与按键状态并查询 GNOME Mutter IdleMonitor 的空闲时长；Linux 的 GNOME Wayland 路径会优先使用 XWayland。日常交互需要鼠标位置及按键状态，Mac 从系统窗口列表取边界和层级。普通模式没有屏幕抓取、剪贴板读取或键盘内容钩子。自测只使用自己构造的输入，Windows 图形自测还会检查临时测试底板上的像素。

Web 本地存储使用 skin、size、muted、grow、best，并兼容旧键 alone。没有保存观察同意状态。Mac 的选屏信息另存于偏好键 screen。
