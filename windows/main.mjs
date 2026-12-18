// TeleHelm（提词舵）桌面端（Windows）主进程
// 连接模式与 Android 壳一致：自动发现 / 手动连接 / 本机作为主机 / 离线单机
import { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { WebSocket } from 'ws'
import { startServer } from './lib/server.mjs'
import { discoverHost, getPrimaryLocalIp, isLocalAddress } from './lib/discovery.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const APP_TITLE = 'TeleHelm · 提词舵'
const AUTO_ROOM = '1000'
const HOST_PORT_START = 3000
const HOST_PORT_TRIES = 10
const SHELL_PORT_START = 39100
const SHELL_PORT_TRIES = 10
const SMOKE = process.env.TP_SMOKE === '1'
const SMOKE_OUT = process.env.TP_SMOKE_OUT || ''
const ALLOW_MULTI = process.env.TP_ALLOW_MULTI === '1'

let win = null
let config = { mode: 'auto', manual: null }
let flowToken = 0
let hostServer = null
let shellServer = null
let lastLoadedUrl = ''
let quitting = false
const consoleMessages = []
const recentLogs = []

function rendererDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'renderer')
    : path.join(__dirname, 'renderer')
}

function configPath() {
  return path.join(app.getPath('userData'), 'config.json')
}

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`
  recentLogs.push(line)
  if (recentLogs.length > 200) recentLogs.shift()
  try {
    if (SMOKE) return
    fs.appendFileSync(path.join(app.getPath('userData'), 'desktop.log'), line + '\n')
  } catch { /* ignore */ }
}

function loadConfig() {
  try {
    const obj = JSON.parse(fs.readFileSync(configPath(), 'utf8'))
    if (obj && typeof obj === 'object') {
      config = {
        mode: ['auto', 'manual', 'host', 'offline'].includes(obj.mode) ? obj.mode : 'auto',
        manual: obj.manual && typeof obj.manual === 'object' ? obj.manual : null,
      }
    }
  } catch { /* 首次运行没有配置文件 */ }
}

function saveConfig() {
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true })
    fs.writeFileSync(configPath(), JSON.stringify(config, null, 2))
  } catch (e) {
    log(`saveConfig failed: ${e.message}`)
  }
}

// ── 地址解析（与 Android HostSpec 语义一致）──────────────────────────
function validSpec(host, port, tls) {
  if (!host || /\s/.test(host)) return null
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  return { host, port, tls: !!tls }
}

function parseHostSpec(raw) {
  let s = String(raw == null ? '' : raw).trim()
  if (!s) return null
  if (/^(wss?|https?):\/\//i.test(s)) {
    let u
    try { u = new URL(s) } catch { return null }
    const tls = u.protocol === 'wss:' || u.protocol === 'https:'
    const host = u.hostname.replace(/^\[|\]$/g, '')
    const port = u.port ? Number(u.port) : (tls ? 443 : 3000)
    return validSpec(host, port, tls)
  }
  s = s.replace(/\/.*$/, '')
  let host = s
  let port = null
  const v6 = s.match(/^\[([^\]]+)\](?::(\d+))?$/)
  if (v6) {
    host = v6[1]
    port = v6[2] ? Number(v6[2]) : null
  } else if ((s.match(/:/g) || []).length === 1) {
    const i = s.lastIndexOf(':')
    const p = s.slice(i + 1)
    if (/^\d+$/.test(p)) {
      host = s.slice(0, i)
      port = Number(p)
    }
  }
  return validSpec(host, port || 3000, false)
}

function formatSpec(spec) {
  if (!spec) return ''
  return `${spec.tls ? 'https' : 'http'}://${spec.host}:${spec.port}`
}

// ── 页面提示（toast）与输入弹窗（注入页面，不依赖 window.prompt）──────
function showToast(text) {
  if (!win || win.isDestroyed()) return
  const payload = JSON.stringify(String(text))
  win.webContents.executeJavaScript(`(() => {
    try {
      const id = '__tp_toast'
      let el = document.getElementById(id)
      if (!el) {
        el = document.createElement('div')
        el.id = id
        el.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:99998;background:rgba(20,20,20,.92);color:#e8e8e8;border:1px solid #333;border-radius:999px;padding:8px 18px;font:14px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.45);max-width:80vw;text-align:center;pointer-events:none;transition:opacity .25s'
        document.body.appendChild(el)
      }
      el.textContent = ${payload}
      el.style.opacity = '1'
      clearTimeout(window.__tpToastTimer)
      window.__tpToastTimer = setTimeout(() => { el.style.opacity = '0' }, 4000)
    } catch (e) {}
  })()`).catch(() => {})
}

function promptOnPage(title, placeholder, initial) {
  if (!win || win.isDestroyed()) return Promise.resolve(null)
  const titleJson = JSON.stringify(String(title))
  const phJson = JSON.stringify(String(placeholder || ''))
  const initJson = JSON.stringify(String(initial || ''))
  return win.webContents.executeJavaScript(`new Promise((resolve) => {
    const old = document.getElementById('__tp_prompt')
    if (old) old.remove()
    const mask = document.createElement('div')
    mask.id = '__tp_prompt'
    mask.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif'
    const box = document.createElement('div')
    box.style.cssText = 'background:#1c1c1e;border:1px solid #333;border-radius:12px;padding:20px;width:420px;max-width:90vw;color:#eee;box-shadow:0 12px 40px rgba(0,0,0,.5)'
    const label = document.createElement('div')
    label.style.cssText = 'font-size:15px;margin-bottom:12px'
    label.textContent = ${titleJson}
    const input = document.createElement('input')
    input.id = '__tp_prompt_input'
    input.type = 'text'
    input.placeholder = ${phJson}
    input.value = ${initJson}
    input.style.cssText = 'width:100%;box-sizing:border-box;padding:9px 10px;border-radius:8px;border:1px solid #444;background:#111;color:#eee;font-size:14px;outline:none'
    const row = document.createElement('div')
    row.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;margin-top:16px'
    const mkBtn = (text, bg) => {
      const b = document.createElement('button')
      b.textContent = text
      b.style.cssText = 'padding:7px 16px;border-radius:8px;border:1px solid #3a3a3c;background:' + bg + ';color:#eee;font-size:14px;cursor:pointer'
      return b
    }
    const cancel = mkBtn('取消', '#2c2c2e')
    const ok = mkBtn('确定', '#2563eb')
    row.appendChild(cancel); row.appendChild(ok)
    box.appendChild(label); box.appendChild(input); box.appendChild(row); mask.appendChild(box)
    document.body.appendChild(mask)
    const done = (v) => { try { mask.remove() } catch (e) {} resolve(v) }
    ok.onclick = () => done(input.value)
    cancel.onclick = () => done(null)
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); done(input.value) }
      if (e.key === 'Escape') { e.preventDefault(); done(null) }
    })
    setTimeout(() => { try { input.focus(); input.select() } catch (e) {} }, 0)
  })`).catch(() => null)
}

// ── 内置页面地址构造 ────────────────────────────────────────────────
function buildBuiltInUrl(base, { offline = false, ws = null, web = null } = {}) {
  const u = new URL('/index.html', base)
  u.searchParams.set('room', AUTO_ROOM)
  if (offline) u.searchParams.set('offline', '1')
  if (ws) u.searchParams.set('ws', ws)
  if (web) u.searchParams.set('web', web)
  return u.toString()
}

async function loadUrl(url) {
  if (!win || win.isDestroyed()) return
  lastLoadedUrl = url
  log(`loadURL ${url}`)
  try {
    await win.loadURL(url)
  } catch (e) {
    if (!/ERR_ABORTED/.test(String(e && e.message))) log(`loadURL failed: ${e && e.message}`)
  }
}

// ── 服务端生命周期 ─────────────────────────────────────────────────
async function stopHostServer() {
  if (!hostServer) return
  const s = hostServer
  hostServer = null
  try { await s.stop() } catch (e) { log(`host stop: ${e.message}`) }
  log(`host server stopped (port ${s.port})`)
}

async function stopShellServer() {
  if (!shellServer) return
  const s = shellServer
  shellServer = null
  try { await s.stop() } catch (e) { log(`shell stop: ${e.message}`) }
}

async function ensureShellServer() {
  if (shellServer) return shellServer
  // 固定端口区间：origin 稳定，localStorage（模型档位等）可跨启动保留
  shellServer = await startServer({
    distDir: rendererDir(),
    host: '127.0.0.1',
    port: SHELL_PORT_START,
    tryNext: SHELL_PORT_TRIES,
    discovery: false,
    enableWebSocket: false,
  })
  log(`shell server started on 127.0.0.1:${shellServer.port}`)
  return shellServer
}

async function loadOfflinePage(token, note) {
  const shell = await ensureShellServer()
  if (token !== flowToken) return
  await loadUrl(buildBuiltInUrl(`http://127.0.0.1:${shell.port}`, { offline: true }))
  if (note) showToast(note)
}

async function startHostAndLoad(token, automatic) {
  await stopHostServer()
  let srv
  try {
    srv = await startServer({
      distDir: rendererDir(),
      host: '0.0.0.0',
      port: HOST_PORT_START,
      tryNext: HOST_PORT_TRIES,
      discovery: true,
      enableWebSocket: true,
    })
  } catch (e) {
    log(`start host failed: ${e.message}`)
    if (token === flowToken) {
      await loadOfflinePage(token, `启动服务端失败，已回退离线模式：${e.message}`)
    }
    return
  }
  if (token !== flowToken) {
    await srv.stop()
    return
  }
  hostServer = srv
  const ip = getPrimaryLocalIp() || '127.0.0.1'
  const web = `http://${ip}:${srv.port}`
  const localWs = `ws://127.0.0.1:${srv.port}`
  log(`host server listening on 0.0.0.0:${srv.port}, web=${web}`)
  await loadUrl(buildBuiltInUrl(`http://127.0.0.1:${srv.port}`, { ws: localWs, web }))
  showToast((automatic ? '未发现局域网主机，已在本机启动服务端：' : '本机已作为主机启动：') + web)
}

async function loadSlave(spec, token, note) {
  await stopHostServer()
  let sh
  try {
    sh = await ensureShellServer()
  } catch (e) {
    log(`shell server failed: ${e.message}`)
    showToast(`本地页面服务启动失败：${e.message}`)
    return
  }
  if (token !== flowToken) return
  const wsUrl = `${spec.tls ? 'wss' : 'ws'}://${spec.host}:${spec.port}`
  const webUrl = `${spec.tls ? 'https' : 'http'}://${spec.host}:${spec.port}`
  await loadUrl(buildBuiltInUrl(`http://127.0.0.1:${sh.port}`, { ws: wsUrl, web: webUrl }))
  showToast(`${note || '已连接主机'} ${spec.host}:${spec.port}`)
  log(`slave mode -> ${wsUrl}`)
}

async function applyMode(mode, opts = {}) {
  const token = ++flowToken
  config.mode = mode
  saveConfig()
  rebuildMenus()
  log(`applyMode ${mode}`)
  if (mode === 'offline') {
    await stopHostServer()
    await loadOfflinePage(token, '离线单机模式')
    return
  }
  if (mode === 'manual') {
    if (!config.manual) {
      showToast('还没有设置过主机地址，请输入 IP 或地址')
      if (!opts.noPrompt) promptManualConnect()
      return
    }
    await loadSlave(config.manual, token, '正在连接主机')
    return
  }
  if (mode === 'host') {
    await startHostAndLoad(token, false)
    return
  }
  // auto：先发现，发现不到就本机作为主机
  showToast('正在检测局域网主机…')
  let host = null
  try { host = await discoverHost({}) } catch (e) { log(`discover failed: ${e.message}`) }
  if (token !== flowToken) return
  if (host) {
    await loadSlave({ host: host.host, port: host.port, tls: !!host.tls }, token, '已发现主机')
  } else {
    await startHostAndLoad(token, true)
  }
}

async function searchHost() {
  const token = ++flowToken
  const wasHost = !!hostServer
  const selfPort = hostServer ? hostServer.port : -1
  config.mode = 'auto'
  saveConfig()
  rebuildMenus()
  showToast('正在搜索局域网主机…')
  log(`searchHost wasHost=${wasHost} selfPort=${selfPort}`)
  let host = null
  try {
    host = await discoverHost({ ignoreLocalPort: selfPort, ignoreLocal: wasHost })
  } catch (e) {
    log(`searchHost discovery failed: ${e.message}`)
  }
  if (token !== flowToken) return
  const isSelf = !!host && wasHost && host.port === selfPort
    && (isLocalAddress(host.host) || host.host === '127.0.0.1')
  if (host && !isSelf) {
    await loadSlave({ host: host.host, port: host.port, tls: !!host.tls }, token, '已发现主机')
  } else if (wasHost && hostServer) {
    showToast('未发现其它主机，本机继续作为主机')
  } else {
    await startHostAndLoad(token, true)
  }
}

function connectManual(input) {
  const spec = parseHostSpec(input)
  if (!spec) {
    showToast('地址格式不对，请输入 IP、IP:端口 或 http(s)://地址')
    return
  }
  config.mode = 'manual'
  config.manual = spec
  saveConfig()
  rebuildMenus()
  const token = ++flowToken
  loadSlave(spec, token, '正在连接主机')
}

async function promptManualConnect() {
  if (!win || win.isDestroyed()) return
  const current = config.manual ? formatSpec(config.manual) : ''
  const value = await promptOnPage('连接到主机（IP、IP:端口 或 http(s)://地址）', '192.168.1.100 或 192.168.1.100:3000', current)
  if (value == null) return
  connectManual(value)
}

// ── 菜单 ──────────────────────────────────────────────────────────
function connectionMenuItems() {
  return [
    {
      label: '自动（发现局域网主机，没有则本机启动服务端）',
      type: 'radio',
      checked: config.mode === 'auto',
      click: () => { applyMode('auto') },
    },
    {
      label: '手动连接…',
      type: 'radio',
      checked: config.mode === 'manual',
      click: () => { promptManualConnect() },
    },
    {
      label: '本机作为主机',
      type: 'radio',
      checked: config.mode === 'host',
      click: () => { applyMode('host') },
    },
    {
      label: '离线单机',
      type: 'radio',
      checked: config.mode === 'offline',
      click: () => { applyMode('offline') },
    },
    { type: 'separator' },
    { label: '搜索局域网主机', click: () => { searchHost() } },
  ]
}

function buildAppMenu() {
  return Menu.buildFromTemplate([
    {
      label: '连接模式',
      submenu: connectionMenuItems(),
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', role: 'undo' },
        { label: '重做', role: 'redo' },
        { type: 'separator' },
        { label: '剪切', role: 'cut' },
        { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' },
        { label: '全选', role: 'selectAll' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { label: '刷新', role: 'reload' },
        { label: '全屏', role: 'togglefullscreen' },
        { label: '开发者工具', role: 'toggleDevTools' },
        { type: 'separator' },
        { label: '放大', role: 'zoomIn' },
        { label: '缩小', role: 'zoomOut' },
        { label: '重置缩放', role: 'resetZoom' },
      ],
    },
    {
      label: '帮助',
      submenu: [
        { label: '使用说明', click: () => showHelp() },
        { label: '打开数据目录', click: () => { shell.openPath(app.getPath('userData')) } },
        { type: 'separator' },
        { label: '退出', role: 'quit' },
      ],
    },
  ])
}

function rebuildMenus() {
  if (!app.isReady()) return
  Menu.setApplicationMenu(buildAppMenu())
}

function showHelp() {
  const ip = getPrimaryLocalIp() || '127.0.0.1'
  const port = hostServer ? hostServer.port : HOST_PORT_START
  dialog.showMessageBox(win, {
    type: 'info',
    title: 'TeleHelm 提词舵 · 使用说明',
    message: '连接模式（菜单「连接模式」或页面内「搜索主机 / 手动输入 IP」）',
    detail: [
      '自动：发现局域网里的主机就连接；没有则本机启动服务端（端口 3000，被占用时顺延到 3009）。',
      '本机作为主机：立即启动内置服务端，其它设备浏览器打开 http://' + ip + ':' + port + ' 即可加入。',
      '手动连接：输入 IP、IP:端口 或 http(s)://地址，连接远程主机（页面从本机加载，语音跟随可正常用麦克风）。',
      '离线单机：不联网、不启动服务端，只在本机提词。',
      '',
      '自动模式下所有设备固定加入房间 1000，先连上的成为主控，其余自动成为从显。',
      '语音跟随完全本地运行（sherpa-onnx WASM），首次开启需要加载约 47MB 模型。',
      '鼠标右键页面也可切换连接模式；F11 全屏。',
    ].join('\n'),
    buttons: ['确定'],
  })
}

// ── 窗口 ──────────────────────────────────────────────────────────
function setupPermissions() {
  const ses = session.defaultSession
  const allowed = new Set(['media', 'audioCapture', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen'])
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(allowed.has(permission))
  })
  ses.setPermissionCheckHandler((webContents, permission) => allowed.has(permission))
}

function createWindow() {
  const smokeHeight = SMOKE ? Number(process.env.TP_SMOKE_HEIGHT) : 0
  win = new BrowserWindow({
    width: 1360,
    height: smokeHeight >= 600 ? smokeHeight : 860,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0a0a0a',
    title: APP_TITLE,
    show: false,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  })
  win.once('ready-to-show', () => { if (win) win.show() })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  win.webContents.on('console-message', (event, level, message, line, sourceId) => {
    let lvl = level
    let msg = message
    let src = sourceId
    if (typeof message !== 'string') {
      lvl = event.level === 'error' ? 3 : event.level === 'warning' ? 2 : 0
      msg = event.message
      src = event.sourceId
    }
    consoleMessages.push({ level: lvl, message: msg, source: src })
    if (consoleMessages.length > 300) consoleMessages.shift()
    if (lvl >= 2) log(`console[${lvl}] ${msg} (${src})`)
  })

  win.webContents.on('did-fail-load', (event, code, desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3) {
      log(`did-fail-load ${code} ${desc} ${url}`)
      showToast(`页面加载失败：${desc}`)
    }
  })

  win.webContents.on('render-process-gone', (event, details) => {
    log(`render-process-gone ${JSON.stringify(details)}`)
  })

  win.webContents.on('context-menu', (event, params) => {
    const template = []
    if (params.isEditable || params.selectionText) {
      if (params.isEditable) {
        template.push({ label: '撤销', role: 'undo', enabled: params.editFlags.canUndo })
        template.push({ label: '重做', role: 'redo', enabled: params.editFlags.canRedo })
        template.push({ type: 'separator' })
        template.push({ label: '剪切', role: 'cut', enabled: params.editFlags.canCut })
      }
      template.push({ label: '复制', role: 'copy', enabled: params.editFlags.canCopy })
      if (params.isEditable) template.push({ label: '粘贴', role: 'paste', enabled: params.editFlags.canPaste })
      template.push({ label: '全选', role: 'selectAll', enabled: params.editFlags.canSelectAll })
      template.push({ type: 'separator' })
    }
    template.push({ label: '连接模式', submenu: connectionMenuItems() })
    template.push({ type: 'separator' })
    template.push({ label: '刷新页面', role: 'reload' })
    template.push({ label: '全屏', role: 'togglefullscreen' })
    template.push({ label: '开发者工具', role: 'toggleDevTools' })
    Menu.buildFromTemplate(template).popup({ window: win })
  })

  win.on('closed', () => { win = null })

  rebuildMenus()
}

// ── 冒烟自检（仅 TP_SMOKE=1 时启用，用于构建验证）────────────────────
async function evalPageInfo() {
  try {
    return await win.webContents.executeJavaScript(`(async () => {
      let modelHead = null
      try {
        const r = await fetch('/wasm/models/encoder.int8.onnx', { method: 'HEAD' })
        modelHead = { status: r.status, type: r.headers.get('content-type'), length: r.headers.get('content-length') }
      } catch (e) { modelHead = { error: String(e) } }
      return {
        href: location.href,
        title: document.title,
        isSecureContext: window.isSecureContext,
        micApi: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
        hasDesktopBridge: !!(window.TeleHelmDesktop && typeof window.TeleHelmDesktop.searchHost === 'function'),
        hasSearchButton: !!document.querySelector('.search-host-btn'),
        hasManualIpInput: !!document.querySelector('.manual-ip-input'),
        copyLocalText: ((document.querySelector('.copy-local-btn') || {}).textContent || '').trim(),
        copyLocalTitle: (document.querySelector('.copy-local-btn') || {}).getAttribute ? document.querySelector('.copy-local-btn').getAttribute('title') : null,
        playRole: ((document.querySelector('.play-role') || {}).textContent || '').trim(),
        hasLineHeightControl: [...document.querySelectorAll('.control-label')].some((el) => el.textContent.includes('行间距')),
        hasCountdownToggle: [...document.querySelectorAll('.toggle-item')].some((el) => el.textContent.includes('3 秒倒计时')),
        statusText: ((document.querySelector('.status-text') || {}).textContent || '').trim(),
        modelHead,
        bodyText: (document.body.innerText || '').slice(0, 200),
      }
    })()`)
  } catch (e) {
    return { error: String(e) }
  }
}

async function runSmoke() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  await wait(2500)
  let info = await evalPageInfo()

  // TP_SMOKE_ACTION=lineheight：验证行间距滑块确实作用于提示词正文
  let afterSearch = null
  if (process.env.TP_SMOKE_ACTION === 'lineheight') {
    await win.webContents.executeJavaScript(`(() => {
      const input = [...document.querySelectorAll('.slider')].find((el) => el.max === '2.5')
      if (input) {
        input.value = '2'
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
    })()`)
    await wait(400)
    afterSearch = await win.webContents.executeJavaScript(`(() => {
      const content = document.querySelector('.teleprompter-content')
      const txt = document.querySelector('.teleprompter-text')
      return {
        contentLineHeight: content ? getComputedStyle(content).lineHeight : null,
        textLineHeight: txt ? getComputedStyle(txt).lineHeight : null,
        contentFontSize: content ? getComputedStyle(content).fontSize : null,
      }
    })()`)
    log(`smoke lineheight ${JSON.stringify(afterSearch)}`)
  }
  if (process.env.TP_SMOKE_ACTION === 'search') {
    try {
      await win.webContents.executeJavaScript('window.TeleHelmDesktop.searchHost()')
    } catch (e) { log(`smoke search invoke failed: ${e}`) }
    await wait(5000)
    afterSearch = await evalPageInfo()
    log(`smoke after search href=${lastLoadedUrl} hostPort=${hostServer ? hostServer.port : null}`)
  }

  let wsRole = null
  let wsError = null
  try {
    if (lastLoadedUrl) {
      const u = new URL(lastLoadedUrl)
      if (u.searchParams.get('offline') !== '1') {
        const wsParam = u.searchParams.get('ws')
        const wsUrl = wsParam
          ? `${wsParam}${wsParam.includes('?') ? '&' : '?'}room=${AUTO_ROOM}`
          : `${u.origin.replace(/^http/, 'ws')}/?room=${AUTO_ROOM}`
        wsRole = await new Promise((resolve) => {
          let done = false
          const sock = new WebSocket(wsUrl)
          const timer = setTimeout(() => {
            if (done) return
            done = true
            try { sock.terminate() } catch { /* ignore */ }
            resolve('timeout')
          }, 3000)
          sock.on('message', (raw) => {
            try {
              const m = JSON.parse(raw.toString())
              if (m.type === 'role' && !done) {
                done = true
                clearTimeout(timer)
                try { sock.close() } catch { /* ignore */ }
                resolve(m.role)
              }
            } catch { /* ignore */ }
          })
          sock.on('error', (err) => {
            if (done) return
            done = true
            clearTimeout(timer)
            wsError = String(err && err.message)
            resolve('error')
          })
        })
      }
    }
  } catch (e) {
    wsError = String(e)
  }

  let asr = null
  if (process.env.TP_SMOKE_ASR === '1') {
    try {
      asr = await win.webContents.executeJavaScript(`new Promise((resolve) => {
        const w = new Worker('/asr-worker.js')
        const prog = []
        const t = setTimeout(() => { try { w.terminate() } catch (e) {}; resolve({ status: 'timeout', progress: prog.slice(-5) }) }, 120000)
        w.onmessage = (e) => {
          const m = e.data || {}
          if (m.type === 'progress') { prog.push(m.percent); if (prog.length > 30) prog.shift(); return }
          if (m.type === 'ready') { clearTimeout(t); try { w.terminate() } catch (err) {}; resolve({ status: 'ready', progress: prog.slice(-5) }) }
          if (m.type === 'initError') { clearTimeout(t); try { w.terminate() } catch (err) {}; resolve({ status: 'initError', message: m.message, progress: prog.slice(-5) }) }
        }
        w.onerror = (e) => { clearTimeout(t); try { w.terminate() } catch (err) {}; resolve({ status: 'workerError', message: (e && e.message) || 'error' }) }
        w.postMessage({ type: 'init', tier: 'small', hotwords: '' })
      })`)
    } catch (e) {
      asr = { status: 'exception', message: String(e) }
    }
  }

  const result = {
    when: new Date().toISOString(),
    screenshot: null,
    mode: config.mode,
    hostPort: hostServer ? hostServer.port : null,
    shellPort: shellServer ? shellServer.port : null,
    lastLoadedUrl,
    info,
    afterSearch,
    wsRole,
    wsError,
    asr,
    consoleMessages: consoleMessages.slice(-60),
    logs: recentLogs.slice(-80),
  }
  if (process.env.TP_SMOKE_SHOT) {
    try {
      const image = await win.webContents.capturePage()
      fs.writeFileSync(process.env.TP_SMOKE_SHOT, image.toPNG())
      result.screenshot = process.env.TP_SMOKE_SHOT
    } catch (e) {
      result.screenshot = `failed: ${e}`
    }
  }
  try {
    if (SMOKE_OUT) fs.writeFileSync(SMOKE_OUT, JSON.stringify(result, null, 2))
    else console.log(JSON.stringify(result, null, 2))
  } catch (e) {
    console.error('smoke write failed', e)
  }
  app.exit(0)
}

// ── 启动 ──────────────────────────────────────────────────────────
async function bootstrap() {
  app.setAppUserModelId('com.telehelm.desktop')
  loadConfig()
  const modeOverride = process.env.TP_MODE
  if (modeOverride && ['auto', 'manual', 'host', 'offline'].includes(modeOverride)) config.mode = modeOverride
  if (process.env.TP_MANUAL_HOST) {
    const spec = parseHostSpec(process.env.TP_MANUAL_HOST)
    if (spec) config.manual = spec
  }
  setupPermissions()
  createWindow()
  log(`bootstrap mode=${config.mode} renderer=${rendererDir()} packaged=${app.isPackaged}`)
  await applyMode(config.mode, { noPrompt: true })
  if (SMOKE) runSmoke()
}

const gotLock = ALLOW_MULTI || app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
  })

  ipcMain.on('tp:search-host', () => { searchHost() })
  ipcMain.on('tp:connect-host', (event, value) => { connectManual(String(value == null ? '' : value)) })
  ipcMain.handle('tp:get-mode', () => config.mode)

  app.whenReady().then(bootstrap).catch((e) => {
    log(`bootstrap failed: ${e && e.stack || e}`)
    dialog.showErrorBox('TeleHelm 启动失败', String(e && e.message || e))
    app.quit()
  })

  app.on('before-quit', (event) => {
    if (quitting) return
    if (!hostServer && !shellServer) return
    event.preventDefault()
    quitting = true
    Promise.allSettled([stopHostServer(), stopShellServer()]).finally(() => app.quit())
  })

  app.on('window-all-closed', () => { app.quit() })
}

process.on('uncaughtException', (e) => { log(`uncaughtException: ${e && e.stack || e}`) })
process.on('unhandledRejection', (e) => { log(`unhandledRejection: ${e && e.stack || e}`) })
