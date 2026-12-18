<p align="center">
  <img src="build/icon.png" width="96" height="96" alt="TeleHelm 图标" />
</p>

# TeleHelm（提词舵）Windows 桌面端

基于 Electron 的 Windows 壳，把 Web 提词器（`../dist`）与本机服务端打进一个桌面应用，功能与 Android 壳对齐：

- **自动**（默认）：启动时先探测同机/局域网里的 TeleHelm 主机（先查本机 `127.0.0.1:3000`，再 UDP `41234` 广播，再回退扫描当前 `/24` 网段的 `3000` 端口 `/api/ping`）。发现主机就连接它；没有则在本机启动内置服务端（端口 `3000`，被占用时顺延到 `3009`）。
- **手动连接**：菜单「连接模式 → 手动连接…」或控制面板的「手动输入 IP」输入 `IP`、`IP:端口`、`http(s)://地址`、`ws(s)://地址`。
- **本机作为主机**：立即在 `0.0.0.0:3000` 启动内置服务端（HTTP 静态页面 + WebSocket 房间 + UDP 41234 发现应答），其它设备浏览器打开 `http://<本机局域网IP>:3000` 即可加入。
- **离线单机**：不联网、不启动服务端，只在本机提词。

自动模式所有设备固定加入房间 `1000`，先连上的成为主控，其余自动成为从显；控制面板提供「搜索主机」按钮，右键页面或菜单栏可随时切换连接模式。

## 为什么页面从本机加载

连接远程主机时，页面由本机回环地址（`http://127.0.0.1:39100/index.html`）提供，再通过 `?ws=ws://<主机>:<端口>&web=http://<主机>:<端口>` 参数连到远端 WebSocket——与 Android 壳的「内置页面 + ws 参数」一致。这样页面始终处于安全上下文，**语音跟随（麦克风 `getUserMedia`）在连接局域网 HTTP 主机时也能正常使用**。

## 语音跟随

完全本地离线：`sherpa-onnx` WASM + 中英双语 streaming zipformer（int8）模型随 `renderer/wasm/` 分发，无云端 API。首次开启需要加载约 47MB 模型（本地回环加载很快）。需在 Electron 首次弹出的系统权限里允许使用麦克风（应用已自动放行 `media` 权限请求）。

## 界面与快捷键

| 操作 | 说明 |
|---|---|
| 菜单「连接模式」 | 自动 / 手动连接… / 本机作为主机 / 离线单机 / 搜索局域网主机 |
| 控制面板「搜索主机」 | 找到其它主机就切过去，没找到则保持/启动本机服务端 |
| 控制面板「手动输入 IP」 | 输入地址后点击「连接」 |
| 右键页面 | 编辑菜单（剪切/复制/粘贴）+ 连接模式切换 + 刷新/全屏/开发者工具 |
| F11 | 全屏 |
| F5 / Ctrl+R | 刷新页面 |

## 构建

前置：Node.js 22+、pnpm。

```powershell
# 1) 构建前端（仓库根目录）
cd telehelm
pnpm install
pnpm run build

# 2) 安装桌面端依赖并运行/打包
cd windows
pnpm install
pnpm start          # 开发运行（先复制 ../dist 到 ./renderer 再启动 Electron）
pnpm run dist       # 打包 NSIS 安装包 + 便携 exe（输出到 windows/release）
```

离线/网络较慢时下载 Electron 与 builder 二进制可设镜像：

```powershell
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
```

产物：

- `release/TeleHelm-1.1.0-setup.exe` — NSIS 安装包（x64）
- `release/TeleHelm-1.1.0-portable.exe` — 免安装便携版（x64）
- `release/win-unpacked/` — 解包后的可执行目录

首次作为主机启动时 Windows 防火墙会询问是否允许 `TeleHelm.exe` 访问网络，需允许（至少专用网络），其它设备才能发现并连接到本机。

## 目录结构

```
windows/
├── main.mjs                    # Electron 主进程（窗口标题 TeleHelm · 提词舵）：连接模式状态机、菜单、权限、窗口
├── preload.cjs                 # contextBridge：暴露 window.TeleHelmDesktop
├── lib/
│   ├── server.mjs              # 内置 HTTP + WebSocket 房间 + UDP 发现应答（可启停）
│   └── discovery.mjs           # 局域网发现：本机探测 / UDP 广播 / /24 TCP 扫描
├── scripts/prepare-renderer.mjs # 复制 ../dist → ./renderer
├── scripts/make-icon.py        # 生成 build/icon.ico（需要 Pillow）
├── build/icon.ico              # 应用图标
├── renderer/                   # 构建产物副本（打包时作为 extraResources）
└── release/                    # electron-builder 输出
```

## 冒烟自检（开发用）

```powershell
$env:TP_SMOKE = '1'; $env:TP_MODE = 'host'; $env:TP_SMOKE_OUT = 'smoke.json'
$env:TP_SMOKE_ASR = '1'; $env:TP_SMOKE_SHOT = 'shot.png'
.\node_modules\electron\dist\electron.exe . --user-data-dir=..\_ud
```

`TP_SMOKE=1` 时应用会在页面加载后收集页面状态、WebSocket 角色、本地 ASR 引擎初始化结果并退出，写到 `TP_SMOKE_OUT`。

## 数据目录

配置保存在 `%APPDATA%\TeleHelm\config.json`（连接模式、手动主机地址），日志在 `%APPDATA%\TeleHelm\desktop.log`。菜单「帮助 → 打开数据目录」可直接打开。
