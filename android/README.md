# Android 离线桌宠方案

独立预览外壳，最低 Android 8，目标 API 35，使用较新的系统 WebView。包名为 `org.hachipet.preview`。不改桌面端，不接入任务、配对或全局输入。没有网络权限，不自动启动，不含声音。

**默认不打包任何美术。** 安装后点「导入自有图片」，选择有权使用的本地图片（不超过 8 MiB，长边不超过 8192 像素）。图片副本缩小后存入应用私有目录。无图时不允许启动悬浮。单图只支持静态图展示、移动和菜单，不能拉长或抓鱼。

## 构建与验证

在本目录运行。准备 Python 3.10+、JDK 17、Android SDK Platform 35、Build Tools 35 和 Node.js 22+。下例为 PowerShell，按已安装的 Build Tools 版本调整目录。脚本不会下载工具或签名。

```powershell
$bt = Join-Path $env:ANDROID_SDK_ROOT 'build-tools/35.0.0'
$platform = Join-Path $env:ANDROID_SDK_ROOT 'platforms/android-35/android.jar'
python -B build.py --jdk $env:JAVA_HOME --aapt2 "$bt/aapt2.exe" --platform $platform --d8 "$bt/lib/d8.jar"
python -B tests/check.py
& "$env:JAVA_HOME/bin/javac" -d build src/Logic.java tests/Check.java
& "$env:JAVA_HOME/bin/java" -ea -cp build org.hachipet.preview.Check
```

输出 `build/preview-unsigned.apk`。安装前可用 SDK 的 zipalign 对齐，再用 apksigner 和自己的测试密钥签名。密钥放在仓库外，不提交构建产物。无图检查读取 APK 内脚本，用 Node 模拟页面宿主，验证空场景和单图移动、松手，另检查不完整的皮肤被拒绝。Java 测试覆盖留白、命中、菜单开关、透明度和授权分支。上述检查不验证系统窗口、实际触摸或真机图形。

## 可选的完整皮肤

仅在确认有使用权限后，给构建命令追加 `--art <仓库外的本地目录>`。目录下提供 `anime/`，可选 `tang/`、`human/`。每套使用可信的 v0.4.0 格式 art.json、与自己图片匹配的坐标及 images 和 skits 中所需全部同名 PNG。参考仓库相应清单的字段和名称。缺文件时构建会报错，请勿安装先前遗留的输出。脚本排除舞蹈，不装载素材目录中的外部脚本。不要公开分享未获再分发许可的素材或制品。

打开应用可先在应用内玩。用户主动开启悬浮，允许通知与显示在其他应用上层，从通知可停止。轻点桌宠打开菜单，原版和糖猫按住向上拉长，继续拎起再松手落地。菜单可选滚圈、逗猫棒和打盹。人形按原有皮肤规则蹬腿。透明度和底部留白分别可调，找不到桌宠时回应用恢复。画窗按网格范围裁剪，鱼和触摸窗独立。Android 12 及以上的触摸安全规则仍可能让矩形内部分透明区域挡点，需在目标设备复核。

构建时复用上游 web 下的物理、动作和渲染模块，按当前命名导出整理为本地脚本。模块导入形式变化时需同步核对 build.py。Android 页面通过 Host 取得皮肤、上报准备状态和裁剪及命中坐标。桌面 BRIDGE 不变。

代码和文档遵循根目录 [MIT](../LICENSE)，保留 Hajimi0721owo 与贡献者署名。角色原案 @ZipZipPipe，大肥鱼原角色 @上善无形。素材适用[美术声明](../ARTWORK_LICENSE.md)及第三方条件。新增美术不自动适用旧版美术授权。
