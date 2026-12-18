import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import dgram from 'node:dgram'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const isDev = process.argv.includes('--dev')
const PORT = Number(process.env.PORT || 3000) || 3000
const DIST_DIR = path.join(__dirname, 'dist')
// 与 Android LanDiscovery.java / EmbeddedServer.java 保持一致
const DISCOVERY_PORT = 41234
const DISCOVERY_REQUEST = 'TELEPROMPTER_DISCOVER_V1'
const DISCOVERY_RESPONSE_PREFIX = 'TELEPROMPTER_HOST_V1 '

const rooms = new Map()

function getLocalIP() {
  const bad = /(vethernet|vmware|virtualbox|vbox|hyper-v|wsl|docker|loopback|tailscale|zerotier|bluetooth|tap|tun)/i
  const goodName = /(wi-?fi|wlan|wireless|无线|以太网|ethernet|^en|^eth)/i
  let best = null
  let fallback = null
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const iface of list || []) {
      if (iface.family !== 'IPv4' || iface.internal) continue
      if (iface.address.startsWith('169.254.')) continue
      if (!fallback) fallback = iface.address
      const priv = /^192\.168\./.test(iface.address)
        || /^10\./.test(iface.address)
        || /^172\.(1[6-9]|2\d|3[01])\./.test(iface.address)
      const score = (bad.test(name) ? 0 : 4) + (priv ? 2 : 0) + (goodName.test(name) ? 2 : 0)
      if (!best || score > best.score) best = { address: iface.address, score }
    }
  }
  return best ? best.address : (fallback || 'localhost')
}

function getOrCreateRoom(code) {
  let room = rooms.get(code)
  if (!room) {
    room = {
      code,
      master: null,
      clients: new Set()
    }
    rooms.set(code, room)
  }
  return room
}

function roomBroadcast(room, msg, exclude) {
  const data = JSON.stringify(msg)
  for (const client of room.clients) {
    if (client !== exclude && client.readyState === 1) {
      client.send(data)
    }
  }
}

function sendTo(client, msg) {
  if (client && client.readyState === 1) {
    client.send(JSON.stringify(msg))
  }
}

function parseRoomCode(req) {
  try {
    const url = new URL(req.url, 'http://localhost')
    return url.searchParams.get('room') || 'default'
  } catch {
    return 'default'
  }
}

const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8'
}

function serveStatic(req, res) {
  const parsed = new URL(req.url, 'http://localhost')
  let filePath = path.resolve(DIST_DIR, '.' + (parsed.pathname === '/' ? '/index.html' : parsed.pathname))
  // 防目录穿越：解析后必须仍在 dist 目录内
  if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Forbidden')
    return true
  }
  const ext = path.extname(filePath)

  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': fs.statSync(filePath).size
    }
    // /wasm/*（模型/wasm 产物 ≈60MB）入库即随版本发布、内容不可变，
    // immutable 长缓存保证二次访问命中浏览器缓存（AC6）；其余路径保持现状
    if (parsed.pathname.startsWith('/wasm/')) {
      headers['Cache-Control'] = 'public, max-age=31536000, immutable'
    }
    res.writeHead(200, headers)
    if (req.method === 'HEAD') {
      res.end()
      return true
    }
    fs.createReadStream(filePath).pipe(res)
    return true
  }
  // SPA 兜底只对无扩展名的路由生效；带扩展名的静态资源缺失一律 404。
  // 否则 /wasm/models-large/*.onnx 缺失时返回 200 的 index.html，前端探测
  // 「大模型是否已下载」会误判为存在，把 HTML 当 onnx 写进虚拟 FS，
  // sherpa-onnx 创建 recognizer 时抛 C++ 异常（错误信息就是一串数字）。
  if (ext) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Not Found')
    return true
  }
  filePath = path.join(DIST_DIR, 'index.html')
  if (fs.existsSync(filePath)) {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    if (req.method === 'HEAD') {
      res.end()
      return true
    }
    fs.createReadStream(filePath).pipe(res)
    return true
  }
  return false
}

const server = http.createServer((req, res) => {
  // 局域网发现探针（Android APK 的 TCP 兜底扫描也会请求它）
  let pathname = ''
  try {
    pathname = new URL(req.url, 'http://localhost').pathname
  } catch { /* ignore */ }
  if (pathname === '/api/ping') {
    const lanIp = getLocalIP()
    const body = JSON.stringify({
      service: 'teleprompter',
      version: 1,
      ws: true,
      port: PORT,
      ip: lanIp,
      url: `http://${lanIp}:${PORT}/`
    })
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    })
    res.end(req.method === 'HEAD' ? undefined : body)
    return
  }
  if (isDev) {
    res.writeHead(200, { 'Content-Type': 'text/plain' })
    res.end('Dev mode - WebSocket only')
    return
  }
  if (!serveStatic(req, res)) {
    res.writeHead(404)
    res.end('Not Found')
  }
})

const wss = new WebSocketServer({ server })

wss.on('connection', (ws, req) => {
  const roomCode = parseRoomCode(req)
  const room = getOrCreateRoom(roomCode)

  room.clients.add(ws)

  // 谁先连谁当主控；房间当前没有主控时，下一个连接者直接顶替为主控
  // （否则房间会一直无主，所有人都卡在从显端）
  const isFirstClient = !room.master
  if (isFirstClient) {
    room.master = ws
    sendTo(ws, { type: 'role', role: 'master' })
  } else {
    sendTo(ws, { type: 'role', role: 'slave' })
    if (room.master && room.master.readyState === 1) {
      sendTo(room.master, { type: 'syncRequest', message: 'New slave connected' })
    }
  }

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString())

      switch (msg.type) {
        case 'claimMaster': {
          const currentMaster = room.master
          if (ws === currentMaster) {
            sendTo(ws, { type: 'role', role: 'master' })
            break
          }
          if (!currentMaster || currentMaster.readyState !== 1) {
            room.master = ws
            sendTo(ws, { type: 'role', role: 'master' })
            roomBroadcast(room, { type: 'masterChanged' }, ws)
            break
          }
          // 强制接管：旧主控仍在连接时也要能交接。先让旧主控推一份最新状态
          // （此时旧主控还是 master，它发的 sync 才会被广播；接管方也还是
          // slave，才会应用），短暂延迟后再切换角色，避免接管方拿到旧画面。
          sendTo(currentMaster, { type: 'syncRequest', message: 'Takeover requested' })
          clearTimeout(room.takeoverTimer)
          room.takeoverTarget = ws
          room.takeoverTimer = setTimeout(() => {
            if (room.master !== currentMaster || room.takeoverTarget !== ws) return
            if (!room.clients.has(ws) || ws.readyState !== 1) return
            room.master = ws
            sendTo(ws, { type: 'role', role: 'master' })
            sendTo(currentMaster, { type: 'role', role: 'slave' })
            roomBroadcast(room, { type: 'masterChanged' }, ws)
            room.takeoverTarget = null
          }, 250)
          break
        }

        case 'releaseMaster': {
          // 主控主动"切换为从机"：把主控权交给房间内其他在线设备
          if (ws !== room.master) break
          const candidates = [...room.clients].filter((c) => c !== ws && c.readyState === 1)
          if (!candidates.length) {
            // 房间里没有别的设备可接：保持主控，避免无主房间
            sendTo(ws, { type: 'role', role: 'master' })
            break
          }
          const next = candidates[0]
          room.master = next
          sendTo(next, { type: 'role', role: 'master' })
          sendTo(ws, { type: 'role', role: 'slave' })
          roomBroadcast(room, { type: 'masterChanged' }, next)
          break
        }

        case 'sync':
          if (ws === room.master) {
            roomBroadcast(room, { type: 'sync', data: msg.data }, ws)
          }
          break

        case 'play':
          if (ws === room.master) {
            roomBroadcast(room, { type: 'play', isPlaying: msg.isPlaying }, ws)
          }
          break

        case 'scroll':
          // 主控滚动进度（0..1，按可滚范围归一）：从显端按自身屏幕尺寸换算偏移量，
          // 解决"主控手动回退/前进，从机不动"的问题
          if (ws === room.master && typeof msg.progress === 'number' && isFinite(msg.progress)) {
            roomBroadcast(room, { type: 'scroll', progress: msg.progress }, ws)
          }
          break

        case 'fontSize':
          // 主控「从机字号（远程）」滑块：只下发给从机，主控自己的字号不受影响
          if (ws === room.master && typeof msg.size === 'number' && isFinite(msg.size)) {
            roomBroadcast(room, { type: 'fontSize', size: msg.size }, ws)
          }
          break

        case 'voice':
          // 主控麦克风图标远程开关从显端的语音自动识别（从机用本机麦克风）
          if (ws === room.master) {
            roomBroadcast(room, { type: 'voice', enabled: !!msg.enabled }, ws)
          }
          break

        case 'prompting':
          // 主控开始/停止提词：从机据此进入提词模式并自动尝试全屏；countdown 同步倒计时显示
          if (ws === room.master) {
            roomBroadcast(room, { type: 'prompting', active: !!msg.active, countdown: !!msg.countdown }, ws)
          }
          break

        case 'requestState':
          if (room.master && room.master.readyState === 1) {
            sendTo(room.master, {
              type: 'syncRequest',
              message: 'Client requesting state'
            })
          }
          break
      }
    } catch (e) {
      // ignore invalid messages
    }
  })

  ws.on('close', () => {
    room.clients.delete(ws)
    if (room.takeoverTarget === ws) {
      clearTimeout(room.takeoverTimer)
      room.takeoverTarget = null
    }
    if (ws === room.master) {
      room.master = null
      clearTimeout(room.takeoverTimer)
      room.takeoverTarget = null
      roomBroadcast(room, { type: 'masterDisconnected' })
    }
    if (room.clients.size === 0) {
      rooms.delete(roomCode)
    }
  })
})

server.listen(PORT, '0.0.0.0', () => {
  const ip = getLocalIP()
  console.log(`\n  TeleHelm Server\n`)
  console.log(`  Local:   http://localhost:${PORT}`)
  console.log(`  Network: http://${ip}:${PORT}`)
  console.log(`\n  Open the Network URL on your iPad/mobile to connect.\n`)
})

// UDP 发现应答：Android App 启动时广播 TELEPROMPTER_DISCOVER_V1，
// 电脑上运行的 Node 服务端也能被自动发现并作为主机。
const discovery = dgram.createSocket({ type: 'udp4', reuseAddr: true })
discovery.on('message', (msg, rinfo) => {
  if (msg.toString().trim() !== DISCOVERY_REQUEST) return
  const reply = Buffer.from(DISCOVERY_RESPONSE_PREFIX + PORT)
  discovery.send(reply, rinfo.port, rinfo.address, (err) => {
    if (err) console.error(`[discovery] reply failed: ${err.message}`)
  })
})
discovery.on('error', (err) => {
  console.error(`[discovery] ${err.message}`)
})
discovery.bind(DISCOVERY_PORT, () => {
  try {
    discovery.setBroadcast(true)
  } catch { /* ignore */ }
  console.log(`  Discovery UDP: ${DISCOVERY_PORT}`)
})

function shutdown () {
  try { discovery.close() } catch { /* ignore */ }
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 1000).unref()
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
