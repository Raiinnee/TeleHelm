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
> 感谢 **大肥鱼** 的协助。本仓库在原版基础上，按个人使用需求做了一些扩展，详见 [本分支改动](#本分支改动)。

## 界面预览

<p align="center"><a href="docs/screenshots/control-panel.jpg"><img src="docs/screenshots/control-panel.jpg" width="200" alt="控制面板" /></a>&nbsp;&nbsp;<a href="docs/screenshots/prompting.png"><img src="docs/screenshots/prompting.png" width="460" alt="提词与远程控屏" /></a></p>

<p align="center"><sub>左：主控端控制面板　右：主控端与从显端同步提词（点击图片查看大图）</sub></p>

## 特性功能亮点

- 🎙 **语音跟随**：读哪里跟哪里，本地离线识别，说了才走、停顿即停，口误/错字容错
- 📡 **远程控屏**：主控端改文案/调速度/翻页，从显端实时同步；支持滚动进度同步、快进快退、远程从机字号、角色接管
- 🔗 **多端互助**：4 位房间码配对；自动发现模式下局域网内任意设备可作主机，其余自动成为从显
- 🖥 **三端齐备**：Web / Docker、Android APK、Windows 桌面端，可混用组网
- 🎬 **现场友好**：左右/上下镜像、绿色字体、多种高亮样式、3 秒倒计时、全屏提词
- 🎨 **体验细节**：文案列表管理、行间距调节、3 秒倒计时开关（主从同步）、一键复制本机访问地址、待机画面显示主控端/从显端、拖拽调速、深色滚动条

### 核心

| 功能 | 说明 |
|------|------|
| ⭐ 文案同步 | 主控端管理多段文案，从显端自动同步显示 |
| ⭐ 语音跟随 | 识别匹配已读内容，说了才走、停顿即停；口误/错字容错；拖拽后从新位置继续 |
| 提词滚动 | 字号 16–200px，滚动速度 1–100，自动平滑滚动 |
| 滚动同步高亮 | 已读变色、当前字高亮；高亮样式可选 绿灯 / 渐隐 / 暗化 / 无 |
| 3 秒倒计时 | 开始提词前 3→2→1 倒计时（60vh 大字号） |

### 显示与同步

| 功能 | 说明 |
|------|------|
| 镜像模式 | 左右镜像 / 上下镜像（仅作用于从显端），适配提词器反射镜 |
| 绿色字体 | 高对比度绿色文字 |
| 房间码配对 | 4 位数字房间码；从显端输入房间码或带 `?room=` 加入，不同房间互不干扰 |
| 跨设备同步 | 文本 / 速度 / 播放状态 / 滚动进度 / 高亮样式 / 镜像 / 绿色字体 / 文案列表 / 从机字号 |
| 主从角色 | 房间内首连设备为主控，后续为从显；支持接管控制权、切换为从机 |

## 操作说明

### 控制面板

| 控件 | 说明 |
|------|------|
| 文案列表 | 「+ 添加文案」新建；每条文案可编辑、删除、直接开始提词 |
| 字号 / 行间距 / 滚动速度 | 字号 16–200px；行间距 1.0–2.5×（默认 1.4）；速度 1–100 |
| 从机字号（远程） | 主控单独设置从站显示字号，两端字号各自可调 |
| 镜像 / 绿色字体 / 高亮样式 / 倒计时 | 左右镜像、上下镜像、绿色字体、高亮样式设置（镜像仅作用于从显端）；3 秒倒计时开关（开启时主从同步显示倒计时，关闭则立即开始） |
| 复制本机地址 | 一键复制 http://<本机局域网IP>:3000/，其它设备浏览器打开即可访问 |
| 语音跟随 | 开关 + 引擎选择（浏览器识别 / 本地离线识别）；本地引擎可选模型档位与收音设备 |
| 房间码 / 加入房间 | 主控显示房间码与从显访问地址（点击复制）；输入 4 位房间号加入其它房间 |
| 角色切换 | 切换为从机 / 接管控制权 / 请求同步 |
| 搜索主机 / 手动输入 IP | Android 内置页面与 Windows 桌面端显示；重新发现主机或指定主机地址 |

### 提词模式

| 操作 | 行为 |
|------|------|
| 三连击文字 | 打开/关闭调试面板（滚动进度、已读字数、语音识别/匹配位置） |
| 麦克风按钮 | 语音跟随开关：灰=关 / 黄=加载中 / 蓝=监听中 / 红=错误；点击开启或重试 |
| 鼠标拖拽 / 滚轮 / 触屏滑动 | 手动调整滚动位置，松手/停止后恢复自动滚动 |
| 主控划屏 | 一次走一行（从站连续跟手） |
| ▶ 暂停/播放 | 切换自动滚动 |
| ⏪ / ⏩ | 暂停时按行快退 / 快进（±5 行） |
| − / + | 提词中调节滚动速度（1–100，同步到从站） |
| ■ 停止 | 退出提词，返回编辑模式 |

### 连接模式

| 模式 | 行为 |
|------|------|
| 自动（默认） | 发现局域网主机 → 连接它；没有主机 → 本机启动服务端（端口 `3000`，被占用时顺延） |
| 手动连接 | 输入 `IP`、`IP:端口`、`http(s)://地址` 或 `ws(s)://地址` 连接指定主机 |
| 本机作为主机 | 立即启动内置服务端；其它设备打开 `http://<本机局域网IP>:<端口>` 即可加入 |
| 离线单机 | 不联网、不启动服务端，只在本机提词 |

Android 长按画面切换模式；Windows 通过菜单「连接模式」或右键页面切换。自动模式下设备固定加入房间 `1000`，先连上的成为主控。

## 部署流程

### 快速开始（Web）

```bash
npm install
npm run dev        # 开发模式（Vite 5173 + WebSocket 3001）
```

```bash
npm run build      # 构建前端到 dist/
node server.js     # 生产模式（静态 + WebSocket 单端口，默认 3000，可用 PORT 覆盖）
```

其它脚本：`start.sh` / `stop.sh` 后台启停；`scripts/fetch-wasm.sh` 获取 WASM 产物；`scripts/fetch-model-large.sh` 下载大模型档位。

### Docker 部署

```bash
docker build -t telehelm .
docker run -d -p 3000:3000 --restart always --name telehelm telehelm
```

> APK / 桌面端的 UDP 广播发现需要额外映射 `-p 41234:41234/udp`；不映射时仍可通过 `3000` 端口的 `/api/ping` 发现。
>
> 语音识别的 wasm 与模型（约 62MB）随镜像分发，首次启用后浏览器会缓存。

<details>
<summary><strong>反向代理配置（Nginx / Caddy）</strong></summary>

**Nginx**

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

**Caddy 2**

```caddy
your-domain.com {
    @wasm path /wasm/*
    header @wasm Cache-Control "public, max-age=31536000, immutable"

    reverse_proxy container-name:3000
    tls your-email@example.com
}
```

> Caddy 2 自动处理证书和 WebSocket 升级。语音识别为纯 WASM SIMD 构建，不需要 COOP/COEP 响应头，请勿添加。

</details>

### Windows 桌面端

前置：Node.js 22+、pnpm。

```powershell
pnpm install && pnpm run build          # 仓库根目录，构建前端
cd windows
pnpm install
pnpm start                              # 运行
pnpm run dist                           # 打包安装包 + 便携版到 windows/release
```

- 产物：`TeleHelm-1.1.0-setup.exe`（NSIS 安装包）、`TeleHelm-1.1.0-portable.exe`（便携版）
- 构建未签名，Windows SmartScreen 可能提示，选择“更多信息 → 仍要运行”
- 首次作为主机启动时需在防火墙提示中允许 `TeleHelm.exe` 访问网络
- 详细说明见 [windows/README.md](windows/README.md)

### Android APK

`android/` 提供 Android 离线内置包源码（WebView + 内置纯 Java 服务端），构建与签名说明见 [android/README.md](android/README.md)。

## 核心技术介绍

### 客户端形态

| 形态 | 目录 | 说明 |
|------|------|------|
| Web 单服务 | `server.js` | 单端口提供静态页面 + WebSocket 房间 + 局域网发现应答 |
| Docker | `Dockerfile` | 与 Web 单服务相同，适合部署在服务器 / NAS |
| Android APK | `android/` | WebView + 内置离线前端 + 内置服务端；可作主机 / 从显 / 离线 |
| Windows 桌面端 | `windows/` | Electron + 内置服务端；安装包 / 便携版；可作主机 / 从显 / 离线 |

三端共用前端构建产物（`dist/`）和同一套 WebSocket 协议，可混用组网（如 Windows 主机 + Android 手机从显）。

### 局域网自动发现

Android 壳和 Windows 桌面端启动时自动寻找局域网内的 TeleHelm 主机：先探测本机/局域网已有服务（UDP `41234` 广播 `TELEPROMPTER_DISCOVER_V1`，主机应答端口；失败时回退扫描 `/24` 网段的 `/api/ping`）；找到则连接，找不到则本机启动内置服务端。`server.js`、Android `EmbeddedServer.java`、Windows `windows/lib/server.mjs` 实现同一套协议。

### 多设备同步

主控端打开页面自动生成 4 位房间码并显示从显地址；从显端输入房间码或通过 `?room=` 链接加入。主控端同步文本、速度、播放状态、滚动进度、高亮样式、镜像、文案列表与从机字号；从显端可请求同步、接管控制权。自动发现模式固定使用房间 `1000`。

### 语音跟随

- 完全本地离线：sherpa-onnx WASM + 中英双语 streaming zipformer（int8）模型，随站点自托管（`public/wasm/`，约 62MB），无云端 API
- 需 HTTPS / localhost / 本机回环等安全上下文才能使用麦克风；Android 壳与 Windows 桌面端已内置安全页面
- 支持浏览器识别（Web Speech API，需联网）与本地离线识别双引擎；本地引擎可选 47MB 小模型 / 190MB 大模型
- 已读位置只前进不回退，口误/复读可手动拖拽回位

### 主从远程控制

| 能力 | 说明 |
|---|---|
| 滚动进度同步 | 主控实时推送归一化进度，从站平滑跟随（暂停/播放均同步） |
| 快进/快退/调速 | 主控浮层 ⏪/⏩ 按行步进，−/+ 调速并同步到从站 |
| 从机字号 | 主控面板「从机字号（远程）」单独设置从站显示字号 |
| 样式同步 | 高亮样式、绿色字体、左右/上下镜像、文案列表同步到从站 |
| 从机全屏 | 主控开始提词时从站自动进入提词模式并尝试全屏 |
| 语音跟随远程开关 | 主控麦克风图标远程开关从站语音识别（从站使用本机麦克风） |
| 角色切换 | 任意设备可接管控制权；主控可切换为从机并自动移交主控权 |

### Windows 桌面端说明

- 连接远程主机时页面由本机回环地址提供，保持安全上下文，语音跟随可正常用麦克风
- 菜单栏：连接模式 / 编辑 / 视图 / 帮助；F11 全屏、F5 刷新；右键页面切换连接模式
- 本地 ASR 引擎、主/从连接模式已通过冒烟验证
- 详细说明见 [windows/README.md](windows/README.md)

### Android 端说明

- 前端打入 APK 的 `assets/www/`，WebView 以 `https://teleprompter.local/` 提供，离线可用且是安全上下文
- 支持长按画面切换模式、搜索主机、手动输入 IP 并记住地址
- 图标与 Windows 端一致（传统 + Android 8+ 自适应图标）
- 包名保留 `com.teleprompter.app`，当前版本 `1.7`（`versionCode 8`），应用名「提词舵」
- 详细说明见 [android/README.md](android/README.md)

### 项目结构

```
telehelm/
├── src/                    # Vue 3 前端（控制面板、提词显示、语音跟随、WebSocket）
├── public/                 # 语音识别 wasm + 模型、ASR Worker、音频采集
├── server.js               # Node HTTP + WebSocket 服务端 & 局域网发现
├── docker / Dockerfile     # 容器化部署
├── worker/                 # Cloudflare Worker 同步实现（可选）
├── scripts/                # wasm / 大模型下载脚本
├── docs/screenshots/       # README 截图
├── android/                # Android 离线内置包（WebView + Java 服务端）
└── windows/                # Windows 桌面端（Electron）
```

### 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3 + Vite 5 + sherpa-onnx WASM |
| 后端 | Node.js + WebSocket（ws）；Android 端纯 Java 等价实现 |
| 桌面端 | Electron 45 + electron-builder |
| 容器化 | Docker 多阶段构建；Nginx / Caddy 反代可选 |

## 本分支改动

| 类别 | 改动 |
|---|---|
| 🪟 Windows 桌面端 | 新增 `windows/`：Electron 包装（内置服务端、局域网发现、四种连接模式、麦克风权限、本地 ASR 可用），带图标与安装包/便携版打包配置 |
| 🤖 Android | 全新启动图标（传统 + 自适应）；新增 Windows 构建脚本 `build_apk.ps1`；版本 `1.7` |
| 🔌 原生桥接 | 控制面板支持 Android / 桌面端「搜索主机」与「手动输入 IP」；新增「复制本机地址」按钮（自动获取局域网 IP 与端口） |
| 🎛 新功能 | 行间距调节（1.0–2.5×，主从同步）；3 秒倒计时开关（开启时主从机同步显示倒计时）；待机遮罩显示「主控端 / 从显端」角色 |
| 🎨 界面优化 | 深色主题滚动条美化（细窄暗色圆角滑块），面板标题改名「提词舵控制台」 |
| 🏷 品牌更名 | 更名为 **TeleHelm · 提词舵**（页面、桌面端、Android 应用名、文档）；协议标识、Android 包名、keystore 保持兼容 |
| 🔐 数据脱敏 | 移除构建脚本中的本机 SDK 路径硬编码；扫描确认不含本机路径、密钥、手机号、设备序列号等个人数据 |
| 📚 文档整理 | 重写 README，补充截图、部署与使用说明；整理 `.gitignore` / `.dockerignore` |

## 致谢

- 感谢 [KURO-LIANG](https://github.com/KURO-LIANG) 开源的 [teleprompter](https://github.com/KURO-LIANG/teleprompter) 原项目
- 感谢 **大肥鱼** 的协助
- 感谢 sherpa-onnx 等开源项目提供的本地语音识别能力

## License

MIT（沿用上游项目许可）。原项目版权归原作者所有。
