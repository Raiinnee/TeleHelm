<p align="center">
  <img src="windows/build/icon.png" width="128" height="128" alt="TeleHelm 提词舵图标" />
</p>

<h1 align="center">TeleHelm · 提词舵</h1>

<p align="center">
  <strong>开源、无广告的多端提词器</strong><br/>
  主控在手，远端随声而动 · 本地离线语音跟随 · 局域网远程控屏
</p>

<p align="center">
  <a href="https://github.com/KURO-LIANG/teleprompter"><img src="https://img.shields.io/badge/fork%20of-KURO--LIANG%2Fteleprompter-blue?logo=github" alt="Fork of KURO-LIANG/teleprompter"></a>
  <img src="https://img.shields.io/badge/Vue-3-42b883?logo=vue.js&logoColor=white" alt="Vue 3">
  <img src="https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white" alt="Electron">
  <img src="https://img.shields.io/badge/Android-APK-3DDC84?logo=android&logoColor=white" alt="Android APK">
  <img src="https://img.shields.io/badge/License-MIT-green" alt="License MIT">
</p>

> **Fork 自 [KURO-LIANG/teleprompter](https://github.com/KURO-LIANG/teleprompter)，感谢原作者 [@KURO-LIANG](https://github.com/KURO-LIANG) 开源了这么棒的项目。**
> 感谢 **大肥鱼** 的协助。本仓库在原版基础上，按照个人使用需求做了一些扩展（Windows 桌面端、Android 图标与构建脚本、更名等），详见 [本分支改动](#本分支改动)。

## 界面预览

<p align="center">
  <img src="docs/screenshots/control-panel.jpg" width="280" alt="控制面板" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/prompting.png" width="560" alt="提词与远程控屏" />
</p>

<p align="center"><sub>左：主控端控制面板（手机/窄屏）　右：主控端与从显端同步提词（桌面）</sub></p>

## 特性功能亮点

- 🎙 **语音跟随**：读哪里跟哪里，本地离线识别，说了才走、停顿即停，口误/错字容错，手动拖拽后从新位置继续
- 📡 **远程控屏**：主控端改文案/调速度/翻页，从显端实时同步；支持滚动进度同步、快进快退、远程从机字号、角色接管
- 🔗 **多端互助**：4 位房间码配对；自动发现模式下局域网内任意设备可作主机，其余自动成为从显
- 🖥 **三端齐备**：Web / Docker、Android APK、Windows 桌面端，共用同一套前端与 WebSocket 协议，可混用组网
- 🎬 **现场友好**：镜像显示、绿色字体、高亮样式、3 秒倒计时、全屏提词、三连击调试面板

### 核心

| 功能 | 说明 |
|------|------|
| ⭐ 文案同步 | 主控端管理多段文案，从显端自动同步显示 |
| ⭐ 语音跟随 | 读哪里跟哪里：本地离线语音识别匹配已读内容，说了才走、停顿即停；口误/错字容错；手动拖拽后从新位置继续 |
| 提词滚动 | 调节字号（16–200px）和滚动速度（1–100），自动平滑滚动 |
| 滚动同步高亮 | 文字滚动到哪高亮到哪，已读变色、当前字高亮 |
| 手动调速 | 鼠标拖拽或触屏滑动实时调整位置，松手后自动滚动从新位置继续 |
| 3 秒倒计时 | 开始提词前 3→2→1 倒计时（60vh 大字号） |

### 显示

| 功能 | 说明 |
|------|------|
| 镜像模式 | 左右镜像 / 上下镜像（仅作用于从显端），适配提词器反射镜 |
| 绿色字体 | 高对比度绿色文字 |
| 高亮样式 | 默认“无”；可选 绿灯模式 / 渐隐模式 / 暗化模式 / 无 |

### 同步

| 功能 | 说明 |
|------|------|
| 房间码配对 | 房间码为 4 位数字（如 `1000`）；Web 端首次打开自动生成，从显端输入房间码或带 `?room=1000` 加入；自动发现模式固定使用房间 `1000` |
| 数据隔离 | 不同房间码互不干扰，多人同时使用不串数据 |
| 跨设备同步 | 同步文本 / 速度 / 播放状态 / 滚动进度 / 高亮样式 / 镜像 / 绿色字体 / 文案列表 / 从机字号 |
| 主从角色 | 房间内首连设备为主控，后续为从显；支持接管控制权、切换为从机 |

### 响应式

| 设备 | 布局 |
|------|------|
| 桌面（≥1024px） | 左侧控制面板 380px + 右侧全屏提词 |
| 平板（768–1023px） | 上下分栏，控制面板可折叠 |
| 手机（<768px） | 编辑时全屏控制面板，提词时全屏显示 + 底部控制按钮 |
| 手机横屏 | 开始提词自动请求全屏 |

## 操作说明

### 控制面板

| 控件 | 说明 |
|------|------|
| 文案列表 | 「+ 添加文案」新建；每条文案可编辑、删除、直接开始提词；文案内容随同步消息发到从显端 |
| 字号滑块 | 16–200px，默认 64px |
| 从机字号（远程） | 主控面板单独设置从站显示字号，两端字号各自可调 |
| 滚动速度 | 1–100，控制滚动速度 |
| 左右镜像 / 上下镜像 | 仅作用于从显端，适配反射镜 |
| 绿色字体 | 切换高对比度绿色 |
| 高亮样式 | 绿灯 / 渐隐 / 暗化 / 无 |
| 语音跟随 | 启用开关；引擎可选「浏览器识别（需联网）」或「本地离线识别（47MB 模型）」；本地引擎可选小（47MB）/ 大（190MB）模型档位与收音设备 |
| 房间码 | 主控显示 4 位房间码 + 从显完整访问地址（点击复制） |
| 切换为从机 / 接管控制权 / 请求同步 / 加入房间 | 主从角色切换与房间切换 |
| 搜索主机 / 手动输入 IP | Android 内置页面与 Windows 桌面端显示；可重新发现局域网主机或手动指定主机地址 |
| 开始提词 | 在文案上点击「立即提词」，进入提词模式 + 3 秒倒计时 |

### 提词模式

| 操作 | 行为 |
|------|------|
| 单击文字 | 无操作 |
| 三连击 | 打开/关闭调试面板（滚动进度 + 已读字数 + 语音识别文本/匹配位置） |
| 麦克风按钮 | 语音跟随开关：灰=关 / 黄=加载中（含进度 %）/ 蓝=监听中 / 红=错误；点击开启或重试 |
| 鼠标拖拽 | 手动调整滚动位置，松手后恢复自动滚动；语音跟随开启时从新位置继续识别 |
| 触屏滑动 | 文字跟随手指，松手后恢复自动滚动 |
| 鼠标滚轮 | 调整位置，200ms 后恢复自动滚动 |
| ▶ 暂停/播放 | 切换自动滚动 |
| ⏪ / ⏩ | 暂停时按行快退 / 快进（±5 行，主控浮层） |
| − / + | 提词中调节滚动速度（1–100，同步到从站） |
| ■ 停止 | 退出提词，返回编辑模式 |

### 连接模式

| 模式 | 行为 |
|------|------|
| 自动（默认） | 发现局域网主机 → 连接它；没有主机 → 本机启动服务端（端口 `3000`，被占用时顺延到 `3009`） |
| 手动连接 | 输入 `IP`、`IP:端口`、`http(s)://地址` 或 `ws(s)://地址`，连接指定主机 |
| 本机作为主机 | 跳过发现，立即启动内置服务端；其它设备浏览器打开 `http://<本机局域网IP>:<端口>` 即可加入 |
| 离线单机 | 不联网、不启动服务端，只在本机提词 |

- Android 长按画面切换模式；Windows 通过菜单「连接模式」或右键页面切换；
- 自动模式所有设备固定加入房间 `1000`，先连上的成为主控，其余自动成为从显。

## 部署流程

### 快速开始（Web）

```bash
npm install
npm run dev        # 开发模式（Vite 5173 + WebSocket 3001，避开常见 3000 端口冲突）
```

```bash
npm run build      # 构建前端到 dist/
node server.js     # 生产模式（单端口：静态 + WebSocket，默认 3000，可用 PORT 环境变量覆盖）
```

其它脚本：

- `start.sh` / `stop.sh`：Linux/macOS 下后台启动、停止 `node server.js`
- `scripts/fetch-wasm.sh`：下载/构建 sherpa-onnx WASM 产物到 `public/wasm/`（仓库已内置约 62MB 产物）
- `scripts/fetch-model-large.sh`：下载 190MB 大模型到 `public/wasm/models-large/`（本地引擎可选档位）

### Docker 部署

```bash
# 构建镜像
docker build -t telehelm .

# 启动容器
docker run -d -p 3000:3000 --restart always --name telehelm telehelm
```

> APK / 桌面端的 UDP 广播发现需要额外映射 `-p 41234:41234/udp`；不映射时仍可通过 `3000` 端口的 TCP `/api/ping` 扫描发现。
>
> 语音识别的 wasm 与模型（`public/wasm/`，约 62MB）随镜像分发，镜像体积因此增加约 62MB；首次启用语音跟随后浏览器会缓存，二次访问免下载。
>
> `.dockerignore` 已排除 `windows/`、`android/` 等客户端壳目录，仅 Web 应用进入构建上下文。

<details>
<summary><strong>配置反向代理（HTTPS + 域名）</strong></summary>

#### Nginx

```nginx
server {
    listen 443 ssl;
    server_name your-domain.com;
    ssl_certificate     /path/to/fullchain.pem;
    ssl_certificate_key /path/to/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

#### Caddy 2

```caddy
your-domain.com {
    # 语音识别 wasm + 模型：immutable 长缓存，二次访问免下载
    @wasm path /wasm/*
    header @wasm Cache-Control "public, max-age=31536000, immutable"

    reverse_proxy container-name:3000
    tls your-email@example.com
}
```

> Caddy 2 自动处理 Let's Encrypt 证书和 WebSocket 升级，无需额外配置。语音识别为纯 WASM SIMD 构建，不需要 COOP/COEP 响应头，请勿添加。

</details>

### 服务器部署流程

```bash
# 上传项目到服务器
scp -r . root@<服务器IP>:/opt/telehelm

# 服务器上执行
ssh root@<服务器IP>
cd /opt/telehelm
docker build -t telehelm .
docker run -d -p 3000:3000 --restart always --name telehelm telehelm

# 配置 Caddy / Nginx 反代并 reload
```

### Windows 桌面端构建

前置：Node.js 22+、pnpm。

```powershell
# 1) 构建前端（仓库根目录）
pnpm install
pnpm run build

# 2) 桌面端依赖、运行、打包
cd windows
pnpm install
pnpm start          # 先复制 ../dist 到 ./renderer，再启动 Electron
pnpm run dist       # 打包 NSIS 安装包 + 便携版 exe，输出到 windows/release
```

网络较慢时下载 Electron 与 builder 二进制可设镜像：

```powershell
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
```

产物与注意事项：

- `windows/release/TeleHelm-1.0.0-setup.exe`：NSIS 安装包（x64）
- `windows/release/TeleHelm-1.0.0-portable.exe`：免安装便携版（x64）
- `windows/release/win-unpacked/`：解包目录
- 构建未签名，Windows SmartScreen 可能提示，需点“更多信息 → 仍要运行”；
- 首次作为主机启动时，Windows 防火墙会询问是否允许 `TeleHelm.exe` 访问网络，需要允许（至少专用网络），其它设备才能发现和连接；
- 配置保存在 `%APPDATA%\TeleHelm\config.json`，日志在 `%APPDATA%\TeleHelm\desktop.log`。

### Android 端构建

**Linux / macOS**（`build.sh`，依赖 JDK、`android.jar`、build-tools 的 aapt / zipalign / apksigner、`d8.jar`，路径见脚本头部环境变量）：

```bash
cd android
bash build.sh
# 产物：android/dist-apk/telehelm.apk
```

**Windows**（`build_apk.ps1`，等价于 `build.sh`，aapt + javac + d8 + jar + zipalign + apksigner；SDK 默认读取 `ANDROID_SDK_ROOT` / `ANDROID_HOME` 或 `%LOCALAPPDATA%\Android\Sdk`，也可用 `-SdkRoot` 指定）：

```powershell
pwsh -File android/build_apk.ps1
# 产物：android/dist-apk/telehelm.apk
```

签名：`build.sh` / `build_apk.ps1` 在 `android/teleprompter.keystore` 不存在时会自动生成（口令 `teleprompter`，仅测试用，正式发布请替换为自己的 keystore）。当前清单版本为 `versionCode 7` / `versionName 1.6`，应用名为「提词舵」，包名保留 `com.teleprompter.app` 以便覆盖安装旧版。

## 核心技术介绍

### 客户端形态

| 形态 | 目录 | 说明 |
|------|------|------|
| Web 单服务 | `server.js` | 单端口提供静态页面 + WebSocket 房间 + UDP 发现应答，默认端口 `3000` |
| Docker | `Dockerfile` | 与 Web 单服务相同，适合部署在服务器 / NAS |
| Android APK | `android/` | WebView + 内置离线前端 + 纯 Java 内置服务端；自动发现主机，无主机时本机起服务 |
| Windows 桌面端 | `windows/` | Electron + 内置 Node 服务端；安装包 / 便携版；自动发现主机，无主机时本机起服务 |

三端使用同一份前端构建产物（`dist/`）和同一套 WebSocket 消息协议，可以混用。例如 Windows 桌面端作为主机，Android 手机、iPad、其它电脑的浏览器作为从显端加入。

### 局域网自动发现与连接模式

Android 壳、Windows 桌面端默认都会先寻找局域网里已有的 TeleHelm 主机，找不到再自己当主机：

1. 同机探测：Windows 先请求 `http://127.0.0.1:3000/api/ping`，如果本机已有 `node server.js` 等服务在跑就直接连它；
2. UDP 广播：向 `41234` 端口广播 `TELEPROMPTER_DISCOVER_V1`，主机应答 `TELEPROMPTER_HOST_V1 <port>`；
3. TCP 兜底：广播被路由器拦截时，扫描当前 `/24` 网段 `3000` 端口的 `GET /api/ping`（响应体含 `teleprompter` 即视为主机）。

`server.js`、Android 的 `EmbeddedServer.java`、Windows 的 `windows/lib/server.mjs` 都实现了同一套发现协议。控制面板提供 **搜索主机** 按钮与 **手动输入 IP** 输入框（内置页面 / 桌面端可见）。

### Windows 桌面端

`windows/` 是基于 Electron 的 Windows 桌面端，把 Web 前端与本机服务端打进一个应用，功能与 Android 壳对齐。详见 [windows/README.md](windows/README.md)。

- 四种连接模式（自动 / 手动连接 / 本机作为主机 / 离线单机），菜单「连接模式」、右键页面或控制面板里的「搜索主机 / 手动输入 IP」均可切换；
- 连接远程主机时，页面由本机回环地址 `http://127.0.0.1:39100/index.html` 提供，再通过 `?ws=ws://<主机>:<端口>&web=http://<主机>:<端口>` 参数连到远端 WebSocket——与 Android 壳的“内置页面 + ws 参数”一致，页面始终是安全上下文，**连接局域网 HTTP 主机时语音跟随也能正常使用麦克风**；
- 启动时自动放行麦克风（`media`）权限；本地语音识别 WASM + 模型完整可用；
- 菜单栏：连接模式 / 编辑 / 视图（刷新、全屏、开发者工具、缩放）/ 帮助（使用说明、打开数据目录）；
- 快捷键：F11 全屏，F5 刷新，右键页面弹出编辑 + 连接模式菜单。

```
windows/
├── main.mjs                     # Electron 主进程：连接模式状态机、菜单、权限、窗口、冒烟自检
├── preload.cjs                  # contextBridge：暴露 window.TeleHelmDesktop
├── lib/
│   ├── server.mjs               # 内置 HTTP + WebSocket 房间 + UDP 发现应答（可编程启停）
│   └── discovery.mjs            # 局域网发现：本机探测 / UDP 广播 / /24 TCP 扫描
├── scripts/prepare-renderer.mjs # 复制 ../dist → ./renderer
├── scripts/make-icon.py         # 生成 build/icon.ico 与 build/icon.png（需要 Pillow）
├── build/icon.{ico,png}         # 应用图标
├── renderer/                    # 构建产物副本（打包时作为 extraResources，不入库）
└── release/                     # electron-builder 输出（不入库）
```

冒烟自检（开发用）：

```powershell
$env:TP_SMOKE = '1'; $env:TP_MODE = 'host'; $env:TP_SMOKE_OUT = 'smoke.json'
$env:TP_SMOKE_ASR = '1'; $env:TP_SMOKE_SHOT = 'shot.png'
.\node_modules\electron\dist\electron.exe . --user-data-dir=..\_ud
```

`TP_SMOKE=1` 时应用在页面加载后收集页面状态、WebSocket 角色、本地 ASR 引擎初始化结果并退出，写入 `TP_SMOKE_OUT`。

### Android 端

`android/` 是 Android 壳（WebView + 内置离线包），详见 [android/README.md](android/README.md)。

- 把 `../dist` 打进 APK 的 `assets/www/`，WebView 以 `https://teleprompter.local/…` 提供（`shouldInterceptRequest` 直接读 assets），离线可用且是 https 安全上下文；
- 启动流程：自动发现主机（UDP `41234` 广播 + `/api/ping` 扫描）→ 找到则连接；找不到则在本机启动内置服务端（纯 Java 实现 `EmbeddedServer.java`，监听 `3000`，冲突时顺延到 `3009`）→ 其它设备可访问 `http://<手机IP>:<端口>` 加入；
- 自动模式固定房间 `1000`，主控手机自己的 loopback 连接断开重连时会重新拿回主控；
- 长按画面切换：自动 / 手动连接 / 本机作为主机 / 离线单机；
- 手动连接使用内置页面 + `?ws=` 指定的 WebSocket 主机，仍保持 https 安全上下文，语音跟随可正常用麦克风，并会记住地址；
- 首次启动申请 `RECORD_AUDIO`，`WebChromeClient.onPermissionRequest` 自动授予网页音频采集；
- 权限：`INTERNET`、`ACCESS_NETWORK_STATE`、`ACCESS_WIFI_STATE`、`CHANGE_WIFI_MULTICAST_STATE`、`RECORD_AUDIO`、`WAKE_LOCK`；`FLAG_KEEP_SCREEN_ON`、`usesCleartextTraffic=true`、`mediaPlaybackRequiresUserGesture=false`；
- 返回键 = 网页后退 / 退出；内置服务端随 Activity 进程存活，App 被系统杀掉后服务端停止。

启动图标与 Windows 桌面端使用同一套图形（`windows/build/icon.png`）：`scripts/make_icons.py` 生成 `res/mipmap-*/ic_launcher.png`（传统图标）与 `res/mipmap-anydpi-v26/ic_launcher.xml`（Android 8+ 自适应图标）；`AndroidManifest.xml` 中 `android:icon` / `android:roundIcon` 指向 `@mipmap/ic_launcher`。修改图形后重新运行 `python scripts/make_icons.py` 再打包即可。

### 多设备同步

#### 房间码机制

主控端打开页面后自动生成 4 位房间码（如 `1000`），控制面板显示从显端完整访问地址（含 `?room=`）。

| 设备 | 访问 | 角色 |
|------|------|------|
| 电脑 | `https://your-domain.com` | 自动生成 4 位房间码 → 主控 |
| iPad | `https://your-domain.com?room=1000` | 加入房间 → 从显 |
| 另一台电脑 | `https://your-domain.com` | 自动生成新房间码 → 互不干扰 |

主从端都可以通过控制面板的“加入房间”输入 4 位房间号切换房间。

#### 数据流

```
主控端 (房间 1000)
  │ 编辑文本 / 调字号 / 调速度 / 开始提词
  ▼
server.js / EmbeddedServer / 桌面端内置服务端（WebSocket 房间隔离）
  │ sync / play / scroll / fontSize / voice / prompting 消息
  ▼
从显端 (房间 1000)
  │ 自动同步文本 / 字号 / 速度 / 播放状态 / 滚动进度
```

### 语音跟随

提词时通过本地语音识别匹配已读内容，说了才走、停顿即停，替代固定速度滚动。

**原理与隐私**

- 完全本地离线：基于 sherpa-onnx WASM + 中英双语 streaming zipformer（int8）模型，模型与 wasm 随站点自托管（`public/wasm/`，约 62MB）
- 无云端 API、无需 API key，语音数据不上传，只在本机内识别
- 中英文及中英混排稿件均可跟随，无需语言配置
- 大模型档位（190MB，`public/wasm/models-large/`，可选离线下载）：`scripts/fetch-model-large.sh` 下载后可在面板选择；未下载时保持小模型

**设备与浏览器要求**

- iPadOS / Safari 16.4+（WASM SIMD 门槛），桌面现代版 Chrome / Edge / Firefox
- 需 HTTPS（或 localhost / 本机回环地址）环境，浏览器才允许授权麦克风；Android 壳与 Windows 桌面端通过内置页面保证安全上下文

**使用步骤**

1. 控制面板选择语音引擎（本地离线识别 / 浏览器识别），打开「语音跟随」开关（本地引擎首次加载约 62MB，浏览器缓存后二次访问免下载）
2. 按提示授权麦克风，等待模型加载（麦克风按钮黄色显示进度）
3. 开始提词即自动监听：说停就停；暂停播放时识别继续、仅滚动暂停，恢复播放后平滑追到匹配位置
4. 可随时点麦克风按钮关闭，自动回退普通时间滚动；出错（权限被拒/模型加载失败）也会回退并提示原因，可重试

**已知局限**

- 识别驱动只前进不回退：重读已读段落画面不会倒退，可手动拖拽回位，语音从新位置继续
- 繁体、口语化数字等极端情况可能出现匹配偏差，可拖拽纠正

> 兼容性现状：桌面 Chrome 已实测通过；iPad Safari（iPadOS 16.4+）为兼容目标，待真机验证。Windows 桌面端（Electron）本地 ASR 引擎已实测可初始化就绪。

### 主从远程控制（补充）

| 能力 | 说明 |
|---|---|
| 滚动进度同步 | 主控每 50ms 推送归一化进度（有变化时），从站线性插值平滑跟随（暂停/播放均同步） |
| 暂停快进/快退 | 主控浮层 ⏪/⏩ 按钮按行步进（±5 行，仅暂停时可用） |
| 提词中调速 | 主控浮层 −/+ 按钮调节速度（1–100，同步到从站） |
| 主控划屏步进 | 主控端滑动手势一次走一行；从站保持连续跟手 |
| 从机字号（远程） | 主控面板「从机字号（远程）」滑块单独设置从站显示字号，两端字号各自可调 |
| 高亮样式同步 | 绿灯/渐隐/暗化/无 同步到从站 |
| 镜像 | 左右 / 上下镜像，仅作用于从显端 |
| 从机全屏 | 主控开始提词时从站自动进入提词模式并尝试全屏（需一次用户手势，会自动重试） |
| 语音跟随远程开关 | 主控麦克风图标远程开关从站的语音识别（从站使用本机麦克风） |
| 角色切换 | 任意设备可「接管控制权」；主控可「切换为从机」，主控权自动移交给房间内其它设备 |

### 项目结构

```
telehelm/
├── index.html
├── package.json
├── vite.config.js
├── Dockerfile                          # Docker 多阶段构建
├── server.js                           # HTTP 静态服务 + WebSocket 房间管理 + UDP 发现应答
├── worker/index.js                     # Cloudflare Worker 版本 WebSocket 同步（可选）
├── docs/screenshots/                   # README 截图
├── scripts/
│   ├── fetch-wasm.sh                   # 下载/构建 sherpa-onnx WASM 产物到 public/wasm/
│   └── fetch-model-large.sh            # 下载 190MB 大模型到 public/wasm/models-large/
├── public/
│   ├── wasm/                           # 语音识别 wasm + 模型（已内置）
│   ├── asr-worker.js                   # 语音识别 Worker：加载引擎 + 流式识别
│   └── audio-worklet.js                # 音频采集：48k→16k 单声道降采样
├── src/
│   ├── main.js
│   ├── App.vue                         # 根组件：双模式切换 + 状态管理
│   ├── components/
│   │   ├── ControlPanel.vue            # 控制面板：文案/字号/速度/样式/房间码/原生桥接
│   │   ├── TeleprompterDisplay.vue     # 提词显示：滚动 + 高亮 + 倒计时
│   │   ├── ScriptList.vue              # 文案列表
│   │   └── ScriptModal.vue             # 文案编辑弹窗
│   ├── utils/
│   │   ├── scriptMatcher.js            # 识别文本与稿件的前向滑窗模糊匹配
│   │   ├── hotwords.js                 # 热词生成
│   │   └── pinyinTable.js              # 拼音模糊匹配表
│   └── composables/
│       ├── useWebSocket.js             # WebSocket + 房间码 + 主从角色
│       ├── useVoiceFollow.js           # 语音跟随编排：状态机 + 基线管理
│       ├── useAsrEngine.js             # 识别引擎封装：加载/启停/状态
│       ├── useAudioCapture.js          # 麦克风采集：getUserMedia + AudioWorklet
│       └── useSpeechRecognition.js     # Web Speech API 语音识别（浏览器识别引擎）
├── android/                            # Android 壳（离线内置包 APK）
│   ├── AndroidManifest.xml
│   ├── build.sh                        # Linux/macOS 构建脚本（无 Gradle）
│   ├── build_apk.ps1                   # Windows 构建脚本（等价 build.sh）
│   ├── scripts/make_icons.py           # 生成启动图标（传统 + 自适应）
│   ├── res/                            # 启动图标资源
│   └── src/com/teleprompter/app/
│       ├── MainActivity.java           # WebView 壳 + 模式切换 + 原生桥接
│       ├── EmbeddedServer.java         # 纯 Java HTTP + WebSocket 内置服务端
│       └── LanDiscovery.java           # 局域网主机发现
└── windows/                            # Windows 桌面端（Electron）
    ├── main.mjs                        # 主进程：连接模式、菜单、权限、窗口
    ├── preload.cjs                     # 暴露 window.TeleHelmDesktop
    ├── lib/server.mjs                  # 内置服务端（可启停）
    ├── lib/discovery.mjs               # 局域网发现
    ├── scripts/prepare-renderer.mjs    # 复制 ../dist → ./renderer
    ├── scripts/make-icon.py            # 生成桌面端图标
    └── build/icon.{ico,png}
```

`node_modules/`、`dist/`、`android/assets|build|dist-apk|teleprompter.keystore`、`windows/renderer|release|node_modules` 均为本地构建产物，已在 `.gitignore` 中忽略。

### 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3 (Composition API) + Vite 5 + sherpa-onnx WASM（本地离线语音识别） |
| 后端 | Node.js + WebSocket（ws 库）；Android 端纯 Java 等价实现；Windows 端 Node（Electron 内置） |
| Android 壳 | WebView + Java（无 Gradle，aapt/javac/d8/zipalign/apksigner 构建） |
| Windows 壳 | Electron 45 + electron-builder（NSIS 安装包 / 便携版） |
| 容器化 | Docker（多阶段构建） |
| 部署 | Docker + Caddy / Nginx 反代；Cloudflare Worker（可选） |

## 本分支改动

本仓库 Fork 自 [KURO-LIANG/teleprompter](https://github.com/KURO-LIANG/teleprompter)，在原版基础上按个人使用需求新增/调整了以下内容：

| 类别 | 改动 |
|---|---|
| 🪟 Windows 桌面端 | 新增 `windows/`：Electron 包装（内置服务端、局域网发现、自动/手动/本机主机/离线四种模式、麦克风权限、本地 ASR 可用），带图标、操作说明与 electron-builder 打包配置（NSIS 安装包 + 便携版） |
| 🤖 Android 图标 | 启动图标换为与桌面端一致的新图形：新增 `android/scripts/make_icons.py`、`res/mipmap-*/ic_launcher*.png`、`res/mipmap-anydpi-v26/ic_launcher*.xml`、`res/values/colors.xml`，`AndroidManifest.xml` 增加 `android:icon` / `android:roundIcon` |
| 🤖 Android 构建 | 新增 `android/build_apk.ps1`（Windows 下等价 `build.sh` 的无 Gradle 构建脚本）；版本 `1.6`（`versionCode 7`），应用名「提词舵」 |
| 🔌 原生桥接 | `src/components/ControlPanel.vue` 支持 Android（`TeleHelmAndroid`）与桌面端（`TeleHelmDesktop`）原生桥接，桌面端也可使用「搜索主机 / 手动输入 IP」 |
| 🎨 界面优化 | 深色主题滚动条美化（细窄暗色圆角滑块，覆盖控制面板 / 文案弹窗等所有滚动区域） |
| 🏷 品牌更名 | 项目更名为 **TeleHelm · 提词舵**：README、页面标题、Windows 产品名/窗口标题/安装包名/应用 ID、Android 应用名统一更新；发现协议标识（`TELEPROMPTER_*`、`/api/ping` 的 `service: teleprompter`）、Android 包名 `com.teleprompter.app`、keystore 文件名与协议常量保持兼容 |
| 🔐 数据脱敏 | 移除构建脚本中的本机 SDK 路径硬编码（改用环境变量 / 通用默认路径）；发布前扫描确认仓库不含本机路径、密钥、手机号、设备序列号等个人数据（上游原有公开记录未改动） |
| 📚 文档与仓库整理 | 重写根 README 整合 Web / Android / Windows 三端说明与最新功能（房间码 4 位、速度范围 1–100、双语音引擎等）；替换为新的界面截图；`.gitignore` 补充 Windows 端产物忽略；`.dockerignore` 排除 `windows/`、`android/` 等客户端壳目录 |

## 致谢

- 感谢 [KURO-LIANG](https://github.com/KURO-LIANG) 开源的 [teleprompter](https://github.com/KURO-LIANG/teleprompter) 原项目，本仓库的 Web 提词器、语音跟随、多端同步与 Android 壳基础都来自上游。
- 感谢 **大肥鱼** 的协助。
- 感谢 sherpa-onnx 等开源项目提供的本地语音识别能力。

## License

MIT（沿用上游项目许可）。原项目版权归原作者所有。
