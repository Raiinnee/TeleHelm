// 局域网主机发现（与 server.js / Android LanDiscovery.java 协议一致）
//   1) UDP 41234 广播 TELEPROMPTER_DISCOVER_V1，主机回 TELEPROMPTER_HOST_V1 <port>
//   2) 广播被拦截时回退：扫描当前 /24 网段的 3000 端口 GET /api/ping
import dgram from 'node:dgram'
import http from 'node:http'
import os from 'node:os'

export const DISCOVERY_PORT = 41234
export const DISCOVERY_REQUEST = 'TELEPROMPTER_DISCOVER_V1'
export const DISCOVERY_RESPONSE_PREFIX = 'TELEPROMPTER_HOST_V1 '
export const HTTP_PORT = 3000

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number)
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
}

function intToIpv4(n) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
}

/** 列出本机所有 IPv4 网卡信息。 */
export function listIPv4Interfaces() {
  const out = []
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family !== 'IPv4') continue
      out.push({
        name,
        address: ni.address,
        netmask: ni.netmask,
        internal: ni.internal,
      })
    }
  }
  return out
}

/** 本机所有 IPv4 地址（含 127.0.0.1）。 */
export function isLocalAddress(ip) {
  if (!ip) return false
  if (ip === '127.0.0.1' || ip === 'localhost') return true
  return listIPv4Interfaces().some((ni) => ni.address === ip)
}

/** 当前设备局域网 IPv4：优先常见物理网卡 + 私网地址，排除虚拟网卡。 */
export function getPrimaryLocalIp() {
  const bad = /(vethernet|vmware|virtualbox|vbox|hyper-v|wsl|docker|loopback|tailscale|zerotier|bluetooth|tap|tun|npcap|teredo|isatap)/i
  const goodName = /(wi-?fi|wlan|wireless|无线|以太网|ethernet|^en|^eth|^本地连接)/i
  let best = null
  let fallback = null
  for (const ni of listIPv4Interfaces()) {
    if (ni.internal) continue
    if (ni.address.startsWith('169.254.')) continue
    if (!fallback) fallback = ni.address
    const priv = /^192\.168\./.test(ni.address) || /^10\./.test(ni.address) || /^172\.(1[6-9]|2\d|3[01])\./.test(ni.address)
    const score = (bad.test(ni.name) ? 0 : 4) + (priv ? 2 : 0) + (goodName.test(ni.name) ? 2 : 0)
    if (!best || score > best.score) best = { address: ni.address, score }
  }
  return best ? best.address : fallback
}

function broadcastAddresses() {
  const result = new Set()
  for (const ni of listIPv4Interfaces()) {
    if (ni.internal || !ni.netmask) continue
    const addr = ipv4ToInt(ni.address)
    const mask = ipv4ToInt(ni.netmask)
    const bcast = (addr | (~mask >>> 0)) >>> 0
    // 跳过 /31、/32 这种没有广播地址的网段
    if (bcast !== addr) result.add(intToIpv4(bcast))
  }
  return [...result]
}

function parsePort(raw) {
  if (!raw) return -1
  const first = String(raw).trim().split(/\s+/)[0]
  const port = Number(first)
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : -1
}

function discoverUdp({ timeoutMs = 700, ignoreLocalPort = 0, ignoreLocal = false } = {}) {
  return new Promise((resolve) => {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    let finished = false
    let sendTimer = null
    let deadlineTimer = null
    const finish = (result) => {
      if (finished) return
      finished = true
      if (sendTimer) clearInterval(sendTimer)
      if (deadlineTimer) clearTimeout(deadlineTimer)
      try { socket.close() } catch { /* ignore */ }
      resolve(result)
    }
    socket.on('error', () => finish(null))
    socket.on('message', (buf, rinfo) => {
      const text = buf.toString('utf8').trim()
      if (!text.startsWith(DISCOVERY_RESPONSE_PREFIX)) return
      const port = parsePort(text.slice(DISCOVERY_RESPONSE_PREFIX.length))
      if (port <= 0) return
      if (ignoreLocal && ignoreLocalPort > 0 && port === ignoreLocalPort && isLocalAddress(rinfo.address)) return
      finish({ host: rinfo.address, port, tls: false })
    })
    deadlineTimer = setTimeout(() => finish(null), timeoutMs)
    socket.bind(() => {
      try { socket.setBroadcast(true) } catch { /* ignore */ }
      const targets = ['255.255.255.255', ...broadcastAddresses()]
      const send = () => {
        if (finished) return
        for (const target of targets) {
          try {
            socket.send(DISCOVERY_REQUEST, DISCOVERY_PORT, target, () => {})
          } catch { /* 某块网卡不允许广播时继续其它网卡 */ }
        }
      }
      send()
      sendTimer = setInterval(send, 220)
    })
  })
}

/** 探测单个地址的 /api/ping，是提词器服务端则返回 { host, port, tls:false }。 */
export function probeHost(host, port, { timeoutMs = 450 } = {}) {
  return new Promise((resolve) => {
    let settled = false
    const finish = (v) => {
      if (settled) return
      settled = true
      resolve(v)
    }
    let req
    try {
      req = http.request(
        {
          host,
          port,
          path: '/api/ping',
          method: 'GET',
          timeout: timeoutMs,
          agent: false,
          headers: { Connection: 'close' },
        },
        (res) => {
          let body = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            body += chunk
            if (body.length > 4096) { res.destroy(); finish(null) }
          })
          res.on('end', () => {
            if (res.statusCode === 200 && /teleprompter/i.test(body)) finish({ host, port, tls: false })
            else finish(null)
          })
          res.on('error', () => finish(null))
        }
      )
      req.on('timeout', () => { req.destroy(); finish(null) })
      req.on('error', () => finish(null))
      req.end()
    } catch {
      finish(null)
    }
  })
}

async function scanHttp(port, timeoutMs) {
  const candidates = new Set()
  const own = new Set(['127.0.0.1'])
  for (const ni of listIPv4Interfaces()) {
    own.add(ni.address)
    if (ni.internal) continue
    let addr = ipv4ToInt(ni.address)
    const mask = ipv4ToInt(ni.netmask || '255.255.255.0')
    const prefix = mask.toString(2).replace(/0+$/, '').length
    let base
    let size
    if (prefix < 24) {
      // 大网段只扫自己所在的 /24，避免一次探测几千个地址
      base = addr & 0xFFFFFF00
      size = 256
    } else if (prefix <= 30) {
      const sizeRaw = 2 ** (32 - prefix)
      base = (addr & mask) >>> 0
      size = sizeRaw
    } else {
      continue
    }
    for (let i = 1; i < size - 1; i++) {
      const ip = intToIpv4((base + i) >>> 0)
      if (!own.has(ip)) candidates.add(ip)
      if (candidates.size >= 512) break
    }
    if (candidates.size >= 512) break
  }
  const queue = [...candidates]
  if (!queue.length) return null
  const deadline = Date.now() + timeoutMs
  let found = null
  const workerCount = Math.min(48, queue.length)
  const workers = []
  for (let i = 0; i < workerCount; i++) {
    workers.push((async () => {
      while (!found && queue.length && Date.now() < deadline) {
        const ip = queue.shift()
        const remain = deadline - Date.now()
        if (remain <= 0) break
        const hit = await probeHost(ip, port, { timeoutMs: Math.min(350, remain) })
        if (hit && !found) found = hit
      }
    })())
  }
  await Promise.all(workers)
  return found
}

/**
 * 发现局域网里的提词器主机。
 * ignoreLocalPort / ignoreLocal：本机当前已在监听该端口时忽略自己的应答（“搜索主机”按钮用）。
 */
export async function discoverHost({ ignoreLocalPort = 0, ignoreLocal = false, udpTimeoutMs = 700, scanTimeoutMs = 1800 } = {}) {
  // 先看同机是否已有服务端在跑（例如手动启动的 node server.js）
  if (!(ignoreLocal && ignoreLocalPort === HTTP_PORT)) {
    const local = await probeHost('127.0.0.1', HTTP_PORT, { timeoutMs: 250 })
    if (local) return local
  }
  const udp = await discoverUdp({ timeoutMs: udpTimeoutMs, ignoreLocalPort, ignoreLocal })
  if (udp) return udp
  return await scanHttp(HTTP_PORT, scanTimeoutMs)
}
