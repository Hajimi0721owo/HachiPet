# 让 HachiRead 按语境调整读法

同一句「好不好？」跟在「再陪我一下嘛」后面，可以读得像撒娇。单独问时，只让句尾稍稍上扬。这个示例用一段回复里的相邻短句来判断语气，再调整现有合成音频的节奏、音高、轻重和停顿。无需下载额外的语音模型。

## 先看分句

在 HachiPet 仓库根目录，用 Python 3.9 或更高版本运行。只看分句时只用标准库。

```sh
python3 -I -B examples/hachiread/preview.py bright
python3 -I -B examples/hachiread/preview.py hurt
python3 -I -B examples/hachiread/preview.py explain
```

| 示例 | 可以观察的变化 |
| --- | --- |
| `bright` | 开心后有点害羞，转折后重新变得轻快，最后撒娇 |
| `hurt` | 起初生气，随后委屈，最后请求安慰 |
| `explain` | 条件句保持说明语气，报错时放慢，提问时稍微上扬 |

箭头表示一句内有两种读法。实际发声时还要找到停顿。连续说完或只在句尾停顿时，整句沿用第一种读法。

## 听同一段声音处理前后的差别

可选。需要已启动的本地 HachiMic v0.4.0、随附的哈基米预设和带 NumPy 的 Python。下面以 Mac 的默认运行环境为例。将 `HACHIMIC` 指向你信任的哈基麦源码目录，示例会从那里导入本地客户端。选一个仓库外、尚未使用的 WAV 文件名。

```sh
PYTHON="$HOME/Library/Application Support/HachiMic/runtime/bin/python"
HACHIMIC="$HOME/Applications/HachiMic"
"$PYTHON" -I -B examples/hachiread/preview.py hurt --studio "$HACHIMIC" --out "../hurt-demo.wav"
```

手动打开输出文件。先听原声，间隔一秒，再听自动调整后的版本。两边用的都是同一批临时合成结果，每句只合成一次。示例只使用内置的虚构短句，不自动外放，不覆盖已有文件。生成的音频请留在本地。

## 实现与范围

- `plan_reply(parts)` 接收已经清理并限制长度的单次回复。规则优先处理警告、否定、条件、引语和技术说明。只在这次调用中参考相邻句子。讽刺、复杂引语和省略主语时仍可能判断错误。
- `SpeechStream` 接收单声道、24 kHz、小端 PCM16。每句创建一个实例，按顺序调用 `feed(data)`，最后调用一次 `feed(final=True)`。通过局部波形匹配和重叠淡化控制时长，用插值改变音高。句尾保留约 300 毫秒用于收音，转折处只在检测到停顿并恢复发声后切换。要保留原声时直接使用输入音频。
- 此目录是独立参考实现，未接入桌宠菜单，也不修改任何授权或钩子。主线没有 HachiRead 文本入口。[朗读气泡方案 #16](https://github.com/Hajimi0721owo/HachiPet/pull/16) 的播放端只收到音频，无法从中取得待朗读文字。接入时宜在已有权限处理文本的合成端完成规划，保留整句检查、原有授权和打断机制。无需向页面传递原文或读取会话文件。

## 测试

单元测试用虚构句子和合成波形，无需运行工作室或启动桌宠。使用带 NumPy 的 Python。

```sh
python3 -I -B examples/hachiread/test_prosody.py
```
