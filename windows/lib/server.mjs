// Windows 桌面端内置服务端：静态页面 + WebSocket 房间 + UDP 发现应答
// 逻辑与仓库根目录 server.js 保持一致，改成可编程启停（Electron 主进程内直接调用）。
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import dgram from 'node:dgram'
import { WebSocketServer } from 'ws'
import { getPrimaryLocalIp } from './discovery.mjs'

const DISCOVERY_PORT = 41234
const DISCOVERY_REQUEST = 'TELEPROMPTER_DISCOVER_V1'
const DISCOVERY_RESPONSE_PREFIX = 'TELEPROMPTER_HOST_V1 '

const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
}

function createStaticHandler(distDir) {
  const root = path.resolve(distDir)
  const sendFile = (req, res, filePath) => {
    const stat = fs.statSync(filePath)
    const ext = path.extname(filePath).toLowerCase()
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
    }
    if (req.url && req.url.startsWith('/wasm/')) {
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

  return function serveStatic(req, res) {
    let parsed
    try {
      parsed = new URL(req.url, 'http://localhost')
    } catch {
      return false
    }
    let filePath = path.resolve(root, '.' + (parsed.pathname === '/' ? '/index.html' : parsed.pathname))
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Forbidden')
      return true
    }
    const ext = path.extname(filePath)
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return sendFile(req, res, filePath)
    }
    // 带扩展名的缺失资源一律 404，避免 SPA fallback 把 index.html 当成 onnx/wasm 返回
    if (ext) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Not Found')
      return true
    }
    filePath = path.join(root, 'index.html')
    if (fs.existsSync(filePath)) return sendFile(req, res, filePath)
    return false
  }
}

function attachWebSocket(server, state) {
  const rooms = new Map()

  const getOrCreateRoom = (code) => {
    let room = rooms.get(code)
    if (!room) {
      room = { code, master: null, clients: new Set() }
      rooms.set(code, room)
    }
    return room
  }
  const sendTo = (client, msg) => {
    if (client && client.readyState === 1) client.send(JSON.stringify(msg))
  }
  const roomBroadcast = (room, msg, exclude) => {
    const data = JSON.stringify(msg)
    for (const client of room.clients) {
      if (client !== exclude && client.readyState === 1) client.send(data)
    }
  }
  const parseRoomCode = (req) => {
    try {
      return new URL(req.url, 'http://localhost').searchParams.get('room') || 'default'
    } catch {
      return 'default'
    }
  }

  const wss = new WebSocketServer({ server })
  state.wss = wss

  wss.on('connection', (ws, req) => {
    const roomCode = parseRoomCode(req)
    const room = getOrCreateRoom(roomCode)
    room.clients.add(ws)

    if (!room.master) {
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
            if (ws !== room.master) break
            const candidates = [...room.clients].filter((c) => c !== ws && c.readyState === 1)
            if (!candidates.length) {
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
            if (ws === room.master) roomBroadcast(room, { type: 'sync', data: msg.data }, ws)
            break
          case 'play':
            if (ws === room.master) roomBroadcast(room, { type: 'play', isPlaying: msg.isPlaying }, ws)
            break
          case 'scroll':
            if (ws === room.master && typeof msg.progress === 'number' && isFinite(msg.progress)) {
              roomBroadcast(room, { type: 'scroll', progress: msg.progress }, ws)
            }
            break
          case 'fontSize':
            if (ws === room.master && typeof msg.size === 'number' && isFinite(msg.size)) {
              roomBroadcast(room, { type: 'fontSize', size: msg.size }, ws)
            }
            break
          case 'voice':
            if (ws === room.master) roomBroadcast(room, { type: 'voice', enabled: !!msg.enabled }, ws)
            break
          case 'prompting':
            if (ws === room.master) roomBroadcast(room, { type: 'prompting', active: !!msg.active, countdown: !!msg.countdown }, ws)
            break
          case 'requestState':
            if (room.master && room.master.readyState === 1) {
              sendTo(room.master, { type: 'syncRequest', message: 'Client requesting state' })
            }
            break
        }
      } catch {
        // 无效消息忽略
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
      if (room.clients.size === 0) rooms.delete(roomCode)
    })
  })
}

function listenWithFallback(server, host, startPort, tryNext) {
  const attempts = startPort === 0 ? 1 : Math.max(1, tryNext)
  return new Promise((resolve, reject) => {
    let attempt = 0
    const tryListen = () => {
      const port = startPort === 0 ? 0 : startPort + attempt
      const onError = (err) => {
        server.off('listening', onListening)
        if (err.code === 'EADDRINUSE' && attempt < attempts - 1) {
          attempt += 1
          tryListen()
        } else {
          reject(err)
        }
      }
      const onListening = () => {
        server.off('error', onError)
        resolve(server.address().port)
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(port, host)
    }
    tryListen()
  })
}

/**
 * 启动内置服务端。
 * @param {object} opts
 * @param {string} opts.distDir 前端构建产物目录（dist / renderer）
 * @param {string} [opts.host] 监听地址，默认 0.0.0.0
 * @param {number} [opts.port] 起始端口，默认 3000
 * @param {number} [opts.tryNext] 端口被占用时依次顺延的次数，默认 10
 * @param {boolean} [opts.discovery] 是否应答 UDP 41234 局域网发现，默认 true
 * @param {boolean} [opts.enableWebSocket] 是否启用 WebSocket 房间，默认 true
 */
export async function startServer({
  distDir,
  host = '0.0.0.0',
  port = 3000,
  tryNext = 10,
  discovery = true,
  enableWebSocket = true,
} = {}) {
  if (!distDir || !fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(`前端构建产物不存在：${distDir}（请先执行 npm run build）`)
  }
  const state = { wss: null, actualPort: 0 }
  const serveStatic = createStaticHandler(distDir)

  const server = http.createServer((req, res) => {
    let pathname = ''
    try {
      pathname = new URL(req.url, 'http://localhost').pathname
    } catch { /* ignore */ }
    if (pathname === '/api/ping') {
      const lanIp = getPrimaryLocalIp() || '127.0.0.1'
      const body = JSON.stringify({
        service: 'teleprompter',
        version: 1,
        ws: enableWebSocket,
        port: state.actualPort,
        ip: lanIp,
        url: `http://${lanIp}:${state.actualPort}/`
      })
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      })
      res.end(req.method === 'HEAD' ? undefined : body)
      return
    }
    if (!serveStatic(req, res)) {
      res.writeHead(404)
      res.end('Not Found')
    }
  })

  const actualPort = await listenWithFallback(server, host, port, tryNext)
  state.actualPort = actualPort

  if (enableWebSocket) attachWebSocket(server, state)

  // UDP 发现应答（与 Android / server.js 协议一致）
  let udp = null
  if (discovery) {
    try {
      udp = dgram.createSocket({ type: 'udp4', reuseAddr: true })
      udp.on('message', (msg, rinfo) => {
        if (msg.toString().trim() !== DISCOVERY_REQUEST) return
        const reply = Buffer.from(DISCOVERY_RESPONSE_PREFIX + actualPort)
        udp.send(reply, rinfo.port, rinfo.address, () => {})
      })
      udp.on('error', () => {
        try { udp.close() } catch { /* ignore */ }
        udp = null
      })
      udp.bind(DISCOVERY_PORT, () => {
        try { udp.setBroadcast(true) } catch { /* ignore */ }
      })
    } catch {
      udp = null
    }
  }

  return {
    port: actualPort,
    host,
    /** 本机访问地址 */
    url: `http://127.0.0.1:${actualPort}`,
    stop() {
      return new Promise((resolve) => {
        let done = false
        const finish = () => {
          if (done) return
          done = true
          resolve()
        }
        if (udp) {
          try { udp.close() } catch { /* ignore */ }
          udp = null
        }
        if (state.wss) {
          for (const client of state.wss.clients) {
            try { client.terminate() } catch { /* ignore */ }
          }
          try { state.wss.close() } catch { /* ignore */ }
          state.wss = null
        }
        try { server.closeAllConnections?.() } catch { /* ignore */ }
        try {
          server.close(finish)
        } catch {
          finish()
        }
        const t = setTimeout(finish, 800)
        t.unref?.()
      })
    },
  }
}
