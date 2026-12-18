import { ref, computed, onMounted, onUnmounted } from 'vue'

function generateRoomCode() {
  return String(Math.floor(Math.random() * 9000) + 1000)
}

function getRoomCode() {
  if (typeof window === 'undefined') return ''
  const params = new URLSearchParams(window.location.search)
  let code = params.get('room')
  if (!code) {
    code = generateRoomCode()
    params.set('room', code)
    const url = new URL(window.location.href)
    url.search = params.toString()
    history.replaceState(null, '', url.toString())
  }
  return code
}

export function useWebSocket() {
  const isConnected = ref(false)
  const role = ref('')
  const roomCode = ref('')
  let ws = null
  let reconnectTimer = null
  let reconnectAttempts = 0

  const _callbacks = {
    sync: null,
    play: null,
    scroll: null,
    voice: null,
    fontSize: null,
    prompting: null,
    roleChange: null,
    masterDisconnected: null,
    syncRequest: null
  }

  const slaveUrl = computed(() => {
    if (!roomCode.value) return ''
    if (role.value !== 'master') return ''
    // APK 自动模式页面来自内置 https://teleprompter.local，
    // 其它设备可访问的地址由原生层通过 web 参数传入（http://局域网IP:端口）。
    const shareBase = new URLSearchParams(window.location.search).get('web')
    let url
    try {
      url = new URL(shareBase || window.location.href)
      if (shareBase) {
        url.searchParams.delete('ws')
        url.searchParams.delete('web')
        url.searchParams.delete('offline')
      }
    } catch (e) {
      url = new URL(window.location.href)
    }
    url.searchParams.set('room', roomCode.value)
    return url.toString()
  })

  function getWsUrl() {
    const params = new URLSearchParams(window.location.search)
    // APK 自动/手动内嵌模式：原生层通过 ws 参数指定 WebSocket 地址
    const wsOverride = params.get('ws')
    if (wsOverride) {
      const sep = wsOverride.includes('?') ? '&' : '?'
      return `${wsOverride}${sep}room=${encodeURIComponent(roomCode.value)}`
    }

    const host = window.location.hostname
    const isLocal = host === 'localhost' || host === '127.0.0.1'

    if (isLocal) {
      // dev 模式 WS 端口可由 VITE_WS_PORT 覆盖（package.json dev 脚本用 3001，避开常见 3000 冲突）
      // 生产/内置服务端则跟随当前页面端口（本机主机可能是 3001 等回退端口）
      const devPort = import.meta.env.VITE_WS_PORT || window.location.port || 3000
      return `ws://localhost:${devPort}?room=${roomCode.value}`
    }

    if (window.location.protocol === 'https:') {
      return `wss://${host}?room=${roomCode.value}`
    }

    // 生产模式静态与 WS 同端口（node server.js），跟随页面端口；无端口时回退 3000
    const port = window.location.port ? `:${window.location.port}` : ':3000'
    return `ws://${host}${port}?room=${roomCode.value}`
  }

  function connect() {
    // 离线模式（APK 内置包 / 无服务器）：?offline=1 时不连 WS，页面按主控单机运行
    try {
      if (new URLSearchParams(window.location.search).get('offline') === '1') return
    } catch (e) { /* ignore */ }
    const url = getWsUrl()

    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      return
    }

    try {
      ws = new WebSocket(url)
    } catch (e) {
      scheduleReconnect()
      return
    }

    ws.onopen = () => {
      isConnected.value = true
      reconnectAttempts = 0
    }

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data)
        switch (msg.type) {
          case 'role':
            role.value = msg.role
            if (msg.role === 'slave') {
              send({ type: 'requestState' })
            }
            _callbacks.roleChange?.(msg.role)
            break
          case 'sync':
            _callbacks.sync?.(msg.data)
            break
          case 'play':
            _callbacks.play?.(msg.isPlaying)
            break
          case 'scroll':
            _callbacks.scroll?.(msg.progress)
            break
          case 'voice':
            _callbacks.voice?.(!!msg.enabled)
            break
          case 'fontSize':
            _callbacks.fontSize?.(msg.size)
            break
          case 'prompting':
            _callbacks.prompting?.(!!msg.active, !!msg.countdown)
            break
          case 'masterDisconnected':
            _callbacks.masterDisconnected?.()
            break
          case 'masterChanged':
            role.value = 'slave'
            _callbacks.masterDisconnected?.()
            break
          case 'syncRequest':
            _callbacks.syncRequest?.()
            break
        }
      } catch (e) {
        // ignore invalid messages
      }
    }

    ws.onclose = () => {
      isConnected.value = false
      role.value = ''
      scheduleReconnect()
    }

    ws.onerror = () => {
      ws?.close()
    }
  }

  function scheduleReconnect() {
    clearTimeout(reconnectTimer)
    const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 10000)
    reconnectAttempts++
    reconnectTimer = setTimeout(connect, delay)
  }

  function send(data) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data))
    }
  }

  function sendSync(data) {
    send({ type: 'sync', data })
  }

  function sendPlay(isPlaying) {
    send({ type: 'play', isPlaying })
  }

  function sendScroll(progress) {
    send({ type: 'scroll', progress })
  }

  function sendVoice(enabled) {
    send({ type: 'voice', enabled: !!enabled })
  }

  // 主控远程设置从机字号
  function sendFontSize(size) {
    send({ type: 'fontSize', size })
  }

  // 主控开始/停止提词（从机据此进入提词模式 + 全屏；countdown=true 时从机同步显示倒计时）
  function sendPrompting(active, countdown) {
    send({ type: 'prompting', active: !!active, countdown: !!countdown })
  }

  function claimMaster() {
    send({ type: 'claimMaster' })
  }

  // 主控主动切换为从机（服务端把主控权交给房间内其他设备）
  function releaseMaster() {
    send({ type: 'releaseMaster' })
  }

  function requestState() {
    send({ type: 'requestState' })
  }

  function joinRoom(code) {
    if (!/^\d{4}$/.test(code)) return false
    clearTimeout(reconnectTimer)
    roomCode.value = code
    disconnect()
    const url = new URL(window.location.href)
    url.searchParams.set('room', code)
    history.replaceState(null, '', url.toString())
    role.value = ''
    reconnectAttempts = 0
    connect()
    return true
  }

  function disconnect() {
    clearTimeout(reconnectTimer)
    if (ws) {
      ws.onclose = null
      ws.close()
      ws = null
    }
  }

  onMounted(() => {
    roomCode.value = getRoomCode()
    connect()
  })

  onUnmounted(() => {
    disconnect()
  })

  return {
    isConnected,
    role,
    roomCode,
    slaveUrl,
    sendSync,
    sendPlay,
    sendScroll,
    sendVoice,
    sendFontSize,
    sendPrompting,
    claimMaster,
    releaseMaster,
    requestState,
    joinRoom,
    onSync: (fn) => { _callbacks.sync = fn },
    onPlay: (fn) => { _callbacks.play = fn },
    onScroll: (fn) => { _callbacks.scroll = fn },
    onVoice: (fn) => { _callbacks.voice = fn },
    onFontSize: (fn) => { _callbacks.fontSize = fn },
    onPrompting: (fn) => { _callbacks.prompting = fn },
    onRoleChange: (fn) => { _callbacks.roleChange = fn },
    onDisconnected: (fn) => { _callbacks.masterDisconnected = fn },
    onSyncRequest: (fn) => { _callbacks.syncRequest = fn }
  }
}
