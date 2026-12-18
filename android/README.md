<p align="center">
  <img src="../windows/build/icon.png" width="96" height="96" alt="TeleHelm 图标" />
</p>

# TeleHelm（提词舵）Android 壳（离线内置包）

把 Web 版提词器打进 APK 的 `assets/www/`（来自 `../dist`），WebView 用 `https://teleprompter.local/…`
（`shouldInterceptRequest` 直接读 assets）提供，**离线单机可用**，且是 https 安全上下文（语音跟随的
`getUserMedia` 可用）。

## 启动流程（1.1+）

1. **自动发现主机**（默认模式）：启动时向 UDP `41234` 广播 `TELEPROMPTER_DISCOVER_V1`。
   - 局域网内有 TeleHelm 服务端（电脑上的 `node server.js` 或另一台手机的内置服务端）应答
     `TELEPROMPTER_HOST_V1 <port>`，App 直接连接它。
   - 广播收不到时回退扫描当前网段 `3000` 端口的 `/api/ping`，避免部分路由器拦截广播导致发现失败。
2. **没有发现主机**：在本机启动内置服务端（`EmbeddedServer.java`，纯 Java，无需 Node）。
   - 服务端监听 `3000`（被占用时依次尝试 `3001…3009`），同一端口提供静态页面 + WebSocket。
   - 手机自己的 WebView 用 `127.0.0.1` 的 WebSocket 连接，并优先成为主控。
   - 其它手机/电脑可通过 `http://<手机IP>:<端口>` 打开页面加入。
3. **自动房间**：自动模式下所有设备固定加入房间 `1000`，先连上的成为主控，其余成为从显；
   主控手机自己的页面（loopback 连接）断开重连时会重新拿回主控。
4. 发现响应协议同时由 `server.js` 实现，因此电脑上的 Node 服务端也能被 App 自动发现。
   服务端新增 `GET /api/ping`：`{"service":"teleprompter","version":1,"ws":true,"port":3000}`。

## 长按画面切换模式

- **自动**：检测局域网主机，没有则本机启动服务端（默认）
- **手动连接**：输入 IP 或服务器地址（支持 `192.168.1.100`、`192.168.1.100:3000`、`http(s)://…`、`ws(s)://…`）
- **本机作为主机**：跳过检测，立即启动内置服务端
- **离线单机**：不联网、不启动服务端，使用内置 `offline=1` 页面

“手动连接”使用内置页面 + 指定的 WebSocket 主机，仍保持 https 安全上下文（语音跟随可正常用麦克风），
并会记住地址，下次启动直接重连。

## 控制面板：搜索主机 + 手动输入 IP（1.3+）

控制面板（仅 Android 内置页面显示）新增：

- 右上角 **搜索主机** 按钮（`TeleHelmAndroid.searchHost()`）：
  - 当前是本机主机：搜索时跳过自己的应答；发现其它主机就停掉本机服务端并切过去，没发现则继续作为主机；
  - 当前已连接主机或离线：搜索到主机就连接；没搜索到则启动本机服务端；
- 面板顶部 **手动输入 IP** 输入框 + **连接** 按钮（`TeleHelmAndroid.connectHost(value)`）：
  - 支持 IP、`IP:端口`、`http(s)://地址`、`ws(s)://地址`，未写端口时 http/ws 默认 `3000`，https/wss 默认 `443`；
  - 解析成功后停止本机服务端、记住地址并用内置页面连接。

长按画面的“手动连接”也会弹出同一个 IP/地址输入框。搜索过程不弹全屏遮罩，结果通过 Toast / 切换页面反馈。

返回键 = 网页后退 / 退出。

## 图标（1.5+）

启动图标与 Windows 桌面端使用同一套图形（`windows/build/icon.png`）：

- `scripts/make_icons.py` 生成 `res/mipmap-*/ic_launcher.png`（传统图标，mdpi–xxxhdpi）
- 同时生成 `res/mipmap-anydpi-v26/ic_launcher.xml` + `ic_launcher_foreground.png` + `res/values/colors.xml`（Android 8+ 自适应图标）
- `AndroidManifest.xml` 已设置 `android:icon` / `android:roundIcon` 为 `@mipmap/ic_launcher`

修改图形后重新运行 `python scripts/make_icons.py` 再打包即可。

## Windows 下构建

`build_apk.ps1` 等价于 `build.sh`（aapt + javac + d8 + jar + zipalign + apksigner），默认使用本机已装好的 Android SDK（可用 `-SdkRoot` 指定）：

```powershell
pwsh -File android/build_apk.ps1
# 产物：android/dist-apk/telehelm.apk
```

## 应用信息

- 应用名（`android:label`）：「提词舵」；包名保留 `com.teleprompter.app`（便于覆盖安装旧版）。
- 当前版本：`versionName 1.7` / `versionCode 8`。
- 桌面端与 Android 端共用同一套图标图形（未随更名改动）。

## 其它

- 首次启动申请 `RECORD_AUDIO`；`WebChromeClient.onPermissionRequest` 自动授予网页音频采集
- 新增权限：`ACCESS_WIFI_STATE`、`CHANGE_WIFI_MULTICAST_STATE`（接收 UDP 广播需要）、`ACCESS_NETWORK_STATE`
- `FLAG_KEEP_SCREEN_ON`、`usesCleartextTraffic=true`、`mediaPlaybackRequiresUserGesture=false`
- 内置服务端随 Activity 进程存活；App 被系统杀掉后服务端停止（暂未使用前台 Service）
- 构建：`bash build.sh`（依赖 JDK、android.jar(API 23)、build-tools aapt/zipalign/apksigner、d8.jar，见脚本头部）
- 签名：首次自动生成 `teleprompter.keystore`（口令 `teleprompter`，测试用，正式发布替换）
