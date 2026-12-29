# 许可和第三方组件

| 随包内容 | 适用条款 |
| --- | --- |
| 项目自有程序、构建脚本和自写文档正文 | [MIT](LICENSE)，版权署名为 Hajimi0721owo 与贡献者。许可文本、第三方材料及下列素材各自保留其适用条款 |
| v0.3.0 的原版、糖猫玩偶及社区贡献的 `web/art/gpt/`、`web/art/gpt_doll/`、`web/art/gpt_human/`、`web/art/fish/`、`web/art/ride/` 美术与全 7 套互动双帧（吃辣/激光笔/毛线球） | [人物美术许可与署名](ARTWORK_LICENSE.md)及 [CC BY-NC-SA 4.0 正文](LICENSES/CC-BY-NC-SA-4.0.txt)。角色原案 @ZipZipPipe，大肥鱼原角色 @上善无形；`gpt`（23 张 PNG）、`gpt_doll`（41 张 PNG，Q 版人形）、`gpt_human`（41 张 PNG，原设白龙礼服人形）、`fish`（36 张 PNG）、`ride`（`anime_gpt/`、`anime_gpt_doll/`、`anime_gpt_human/`、`human_gpt/`、`human_gpt_doll/`、`human_gpt_human/` 6 组各 4 张共 24 张猫骑龙四帧骑乘互动 PNG）及各皮肤新增吃辣双帧（`spicy_a.png`、`spicy_b.png`）、激光笔双帧（`laser_a.png`、`laser_b.png`）与毛线球双帧（`ball_a.png`、`ball_b.png`）由贡献者 `wpr114514` 改编制作 |
| 新增人形、动作图与无配乐舞蹈 | [素材来源与权利范围](ARTWORK_LICENSE.md)。旧版美术的 CC 许可不自动覆盖新增素材 |
| `web/voice/`、`web/voice/gpt/` 和 `web/voice/fish/` 中的 142 个 M4A | [哈基米桌宠语音使用许可](VOICE_LICENSE.md)。原版基础 10 条由工作室用 HachiMic 制作，扩展 48 条由贡献者 `wpr114514` 依据语音许可条款使用本地 HachiMic 默认哈基米音色合成；`gpt`（58 条）与 `fish`（26 条）由贡献者 `wpr114514` 使用本地 HachiMic 与 Qwen3-TTS VoiceDesign 纯文字原创设计合成 |
| 交互音效 | 由项目自有 web/sound.js 在运行时生成。无外部采样包或背景音乐 |

Mac 使用系统 Swift、AppKit、WebKit、IOKit 等组件。Windows 使用系统 .NET Framework、Windows Forms、Win32、DirectComposition 与 WebView2 Runtime。显示文字时调用设备字体。这里没有随包提供系统运行时、字体文件、配音模型或宣传片素材。

Windows 构建使用 Microsoft.Web.WebView2 1.0.3650.58 中的 Microsoft.Web.WebView2.Core.dll 与 WebView2Loader.dll（x64）。分发包含这两个文件的版本时，请同时保留构建目录里的 WebView2-LICENSE.txt 和 WebView2-NOTICE.txt 全文。SDK 及其第三方组件保留原许可和声明。

糖猫的舞蹈与巨剪造型参考了《英雄联盟》中的格温，未附游戏录像或原配乐。游戏相关权利归各自权利人。Riot Games 未赞助或认可 HachiPet。

完整包同时含代码、美术与声音。单独代码可按 MIT 使用，完整包还须遵守相应素材和第三方条款。
