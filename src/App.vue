<template>
  <div class="app-root" :class="{ 'mode-prompting': mode === 'prompting' }">
    <div v-show="mode === 'edit'" class="sidebar">
      <ControlPanel
        :text="text"
        :fontSize="fontSize"
        :lineHeight="lineHeight"
        :remoteFontSize="remoteFontSize"
        :speed="speed"
        :isMirrored="isMirrored"
        :isFlippedV="isFlippedV"
        :greenText="greenText"
        :isConnected="ws.isConnected.value"
        :isMaster="isMaster"
        :roomCode="ws.roomCode.value"
        :slaveUrl="ws.slaveUrl.value"
        :highlightStyle="highlightStyle"
        :countdownEnabled="countdownEnabled"
        :scripts="scripts"
        :activeScriptId="activeScriptId"
        :modalVisible="modalVisible"
        :editingScript="editingScript"
        :voicePhase="voiceFollow.phase.value"
        :voiceProgress="voiceFollow.progress.value"
        :voiceError="voiceFollow.errorMessage.value"
        :voiceEngine="voiceFollow.engineMode.value"
        :voiceMicDevices="voiceFollow.micDevices.value"
        :voiceMicDeviceId="voiceFollow.micDeviceId.value"
        :voiceModelTier="voiceFollow.modelTier.value"
        @setVoiceFollowEngine="voiceFollow.setEngineMode"
        @setVoiceMicDevice="voiceFollow.setMicDevice"
        @setVoiceModelTier="voiceFollow.setModelTier"
        @toggleVoiceFollow="voiceFollow.toggle()"
        @update:fontSize="fontSize = $event"
        @update:lineHeight="lineHeight = $event"
        @update:remoteFontSize="remoteFontSize = $event"
        @update:speed="speed = $event"
        @update:isMirrored="isMirrored = $event"
        @update:isFlippedV="isFlippedV = $event"
        @update:greenText="greenText = $event"
        @claim="ws.claimMaster()"
        @releaseMaster="ws.releaseMaster()"
        @requestSync="ws.requestState()"
        @update:highlightStyle="highlightStyle = $event"
        @update:countdownEnabled="countdownEnabled = $event"
        @addScript="addScript"
        @editScript="editScript"
        @deleteScript="deleteScript"
        @startScript="startScript"
        @saveScript="saveScript"
        @closeModal="modalVisible = false"
        @joinRoom="ws.joinRoom($event)"
      />
    </div>

    <div class="main-area">
      <TeleprompterDisplay
        ref="displayRef"
        :text="text"
        :fontSize="fontSize"
        :lineHeight="lineHeight"
        :speed="speed"
        :isPlaying="isPlaying"
        :isMirrored="displayMirrored"
        :isFlippedV="displayFlippedV"
        :greenText="greenText"
        :countdown="countdown"
        :tokens="tokens"
        :highlightStyle="highlightStyle"
        :readIndex="voiceReadIndex"
        :voiceTargetIndex="voiceFollow.previewIndex.value"
        :voiceActive="voiceActive"
        :voiceDebugInfo="voiceDebugInfo"
        :lineSwipe="isMaster"
        :roleLabel="isMaster ? '主控端' : '从显端'"
        @positionSettled="voiceFollow.onManualPosition"
      />

      <div v-if="mode === 'prompting'" class="floating-controls">
        <button class="float-btn" @click.stop="togglePlay" :title="isPlaying ? '暂停' : '播放'">
          <svg v-if="isPlaying" viewBox="0 0 24 24" class="btn-icon"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" fill="currentColor"/></svg>
          <svg v-else viewBox="0 0 24 24" class="btn-icon"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>
        </button>
        <button class="float-btn" @click.stop="stopPrompting" title="停止">
          <svg viewBox="0 0 24 24" class="btn-icon"><path d="M6 6h12v12H6z" fill="currentColor"/></svg>
        </button>
        <!-- 主控专属：提词中调速（−/+）与暂停时快退/快进 -->
        <template v-if="isMaster">
          <button class="float-btn" @click.stop="changeSpeed(-1)" :title="'减速（当前 ' + speed + '）'">−</button>
          <button class="float-btn" @click.stop="changeSpeed(1)" :title="'加速（当前 ' + speed + '）'">+</button>
          <button class="float-btn" :disabled="isPlaying" @click.stop="seekLines(-5)" title="快退 5 行（暂停时可用）">⏪</button>
          <button class="float-btn" :disabled="isPlaying" @click.stop="seekLines(5)" title="快进 5 行（暂停时可用）">⏩</button>
        </template>
        <button
          class="float-btn mic-btn"
          :class="'mic-' + voiceFollow.phase.value"
          :title="micButtonTitle"
          :aria-label="micButtonTitle"
          @click.stop="voiceFollow.toggle()"
        >
          <svg viewBox="0 0 24 24" class="btn-icon"><path d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z" fill="currentColor"/></svg>
          <span v-if="voiceFollow.phase.value === 'loading'" class="mic-progress">{{ Math.round(voiceFollow.progress.value) }}%</span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, nextTick, computed, onMounted, onUnmounted } from 'vue'
import ControlPanel from './components/ControlPanel.vue'
import TeleprompterDisplay from './components/TeleprompterDisplay.vue'
import { useWebSocket } from './composables/useWebSocket.js'
import { useVoiceFollow } from './composables/useVoiceFollow.js'

const text = ref('')
const fontSize = ref(64)
const lineHeight = ref(1.4) // 行间距倍数（主控设置，同步到从机）
const remoteFontSize = ref(64) // 主控：远程给从机设的字号（从机自己字号仍本地可调）
const speed = ref(5)
const isPlaying = ref(false)
const isMirrored = ref(false)
const isFlippedV = ref(false) // 上下镜像（只作用于从显端）
const greenText = ref(false)
const mode = ref('edit')
const countdown = ref(0)
const countdownEnabled = ref(true) // 3 秒倒计时开关（主控设置，同步到从机）
const highlightStyle = ref('none')
const scripts = ref([])
const activeScriptId = ref(null)
const modalVisible = ref(false)
const editingScript = ref(null)
const displayRef = ref(null)
let countdownTimer = null

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

const ws = useWebSocket()

// 镜像只作用于从显端：主控勾选后自己屏幕保持正常，只有从机显示水平翻转
const displayMirrored = computed(() => (ws.role.value === 'slave' ? isMirrored.value : false))
const displayFlippedV = computed(() => (ws.role.value === 'slave' ? isFlippedV.value : false))
// 离线/未连接（role === ''）也按主控处理，保证 APK 内置包单机可用
const isMaster = computed(() => ws.role.value !== 'slave')

// 从显端接管为主控时切回本地滚动驱动，别再去追旧的主控进度目标
watch(() => ws.role.value, (r) => {
  if (r === 'master') displayRef.value?.clearRemoteScroll?.()
})

ws.onSync((data) => {
  if (ws.role.value !== 'master') {
    text.value = data.text || ''
    speed.value = data.speed || 5
    isMirrored.value = data.isMirrored || false
    isFlippedV.value = data.isFlippedV || false
    if (data.highlightStyle) highlightStyle.value = data.highlightStyle
    if (data.countdownEnabled !== undefined) countdownEnabled.value = !!data.countdownEnabled
    if (typeof data.lineHeight === 'number' && isFinite(data.lineHeight)) lineHeight.value = data.lineHeight
    greenText.value = data.greenText || false
    if (data.isPlaying !== undefined) {
      isPlaying.value = data.isPlaying
    }
    if (data.scripts) {
      scripts.value = data.scripts
    }
    if (data.activeScriptId !== undefined) {
      activeScriptId.value = data.activeScriptId
    }
    if (data.isPlaying && mode.value !== 'prompting') {
      mode.value = 'prompting'
      tryFullscreenForSlave() // 中途加入/状态同步进入提词时也尝试全屏
    }
    // 主控下发的「从机字号」：从机套用到自己的显示字号
    if (data.remoteFontSize != null) {
      remoteFontSize.value = data.remoteFontSize
      fontSize.value = data.remoteFontSize
    }
    // 文本变更会触发组件内部 watch 把滚动归零，所以等 nextTick 后再落进度
    if (data.scrollProgress != null) {
      nextTick(() => displayRef.value?.setRemoteScrollProgress(data.scrollProgress))
    }
  }
})

ws.onPlay((playing) => {
  if (ws.role.value !== 'master') {
    isPlaying.value = playing
  }
})

// 主控远程设置从机字号
ws.onFontSize((size) => {
  if (ws.role.value !== 'master' && typeof size === 'number' && isFinite(size)) {
    remoteFontSize.value = size
    fontSize.value = size
  }
})

// 主控滚动进度下行（从显端按自身可滚范围换算，平滑追进度）
ws.onScroll((progress) => {
  if (ws.role.value !== 'master') {
    displayRef.value?.setRemoteScrollProgress(progress)
  }
})

// 主控开始/停止提词：从机跟着进入提词模式并自动尝试全屏
ws.onPrompting((active, withCountdown) => {
  if (ws.role.value === 'master') return
  if (active) {
    mode.value = 'prompting'
    tryFullscreenForSlave()
    if (withCountdown) startSlaveCountdown()
    else { clearCountdown(); countdown.value = 0 }
  } else {
    clearCountdown()
    countdown.value = 0
    exitFullscreen()
    mode.value = 'edit'
  }
})

ws.onDisconnected(() => {
  isPlaying.value = false
})

ws.onSyncRequest(() => {
  if (ws.role.value === 'master') {
    syncState()
  }
})

function syncState() {
  if (ws.role.value === 'master' && ws.isConnected.value) {
    ws.sendSync({
      text: text.value,
      speed: speed.value,
      isPlaying: isPlaying.value,
      isMirrored: isMirrored.value,
      isFlippedV: isFlippedV.value,
      greenText: greenText.value,
      highlightStyle: highlightStyle.value,
      countdownEnabled: countdownEnabled.value,
      lineHeight: lineHeight.value,
      scripts: scripts.value,
      activeScriptId: activeScriptId.value,
      remoteFontSize: remoteFontSize.value,
      scrollProgress: displayRef.value?.getScrollProgress?.() ?? 0
    })
  }
}

// ── 滚动位置同步（主控 → 从显）──────────────────────────────────────
// 主控每 100ms 推一次归一化进度（0..1），从显端不再硬跳，而是在自己的动画帧里
// 平滑追这个目标（见 TeleprompterDisplay.setRemoteScrollProgress），并关闭自身
// 的时间推进，避免「本地推进 + 远端覆盖」互相打架造成卡顿。
let scrollSyncTimer = null
let lastSentProgress = -1

function pushScrollNow(force) {
  if (ws.role.value !== 'master' || !ws.isConnected.value) return
  const p = displayRef.value?.getScrollProgress?.()
  if (typeof p !== 'number' || !isFinite(p)) return
  if (!force && lastSentProgress >= 0 && Math.abs(p - lastSentProgress) < 0.0002) return
  lastSentProgress = p
  ws.sendScroll(p)
}

function tickScrollSync() {
  pushScrollNow(false)
}

onMounted(() => {
  scrollSyncTimer = setInterval(tickScrollSync, 50)
})

onUnmounted(() => {
  clearInterval(scrollSyncTimer)
  scrollSyncTimer = null
})

function broadcastScripts() {
  if (ws.role.value === 'master' && ws.isConnected.value) {
    ws.sendSync({
      speed: speed.value,
      isPlaying: isPlaying.value,
      isMirrored: isMirrored.value,
      isFlippedV: isFlippedV.value,
      greenText: greenText.value,
      highlightStyle: highlightStyle.value,
      countdownEnabled: countdownEnabled.value,
      lineHeight: lineHeight.value,
      scripts: scripts.value,
      activeScriptId: activeScriptId.value,
      text: text.value
    })
  }
}

function tokenizeText(value) {
  const tokens = []
  let i = 0
  while (i < value.length) {
    const ch = value[i]
    if (ch === '\n') {
      tokens.push({ text: '\n', clean: '', br: true })
      i++
    } else if (/[\u4e00-\u9fff]/.test(ch)) {
      tokens.push({ text: ch, clean: ch, br: false })
      i++
    } else if (/\s/.test(ch)) {
      let ws = ''
      while (i < value.length && /\s/.test(value[i]) && value[i] !== '\n') {
        ws += value[i]
        i++
      }
      tokens.push({ text: ws, clean: '', br: false })
    } else {
      let word = ''
      // 词段仅连续 ASCII 词字符（\w）：遇到全角标点、重音字母（é）等非 \w
      // 字符即断词，落入下方单字符兜底（clean=''）。否则 Monday，today
      // 会合并成不可匹配的长 token，识别侧 "monday" 永远无法命中。
      while (i < value.length && /[\w]/.test(value[i])) {
        word += value[i]
        i++
      }
      if (!word) { word = value[i]; i++ }
      const clean = word.replace(/[^\w\u4e00-\u9fff]/g, '').toLowerCase()
      tokens.push({ text: word, clean, br: false })
    }
  }
  return tokens
}

const tokens = computed(() => tokenizeText(text.value))

// ── 语音跟随（design.md §6）：状态仅本地，不进 syncState/broadcastScripts（AC8）──
const voiceFollow = useVoiceFollow()

// 主控点击麦克风图标（voiceFollow 开关状态变化）时，把开关指令同步到房间，
// 从显端自动开启/关闭本机的语音识别（从机用自己的麦克风识别，文本不互传）
watch(() => voiceFollow.enabled.value, (on) => {
  if (ws.role.value === 'master' && ws.isConnected.value) {
    ws.sendVoice(!!on)
  }
})

// 从显端收到主控的语音开关指令：按当前 phase 做幂等开关
ws.onVoice((enabled) => {
  if (ws.role.value === 'master') return
  const p = voiceFollow.phase.value
  const isOn = p !== 'off' && p !== 'error'
  if (enabled && !isOn) {
    voiceFollow.toggle() // off → startUp；error → 复位重试
  } else if (!enabled && p !== 'off') {
    voiceFollow.toggle() // shutdown
  }
})

watch(tokens, (v) => voiceFollow.setTokens(v))

// 提词模式 + 引擎 listening/ready 时接管滚动与高亮；error/off 保持 false → 回退时间滚动（AC5）
const voiceActive = computed(() => {
  if (mode.value !== 'prompting') return false
  const p = voiceFollow.phase.value
  return p === 'listening' || p === 'ready'
})

// 高亮通道（effectiveReadIndex = max 钩子）：未启用语音时恒为 0，与改动前行为一致。
// 高亮与滚动目标均取 preview 层（最新鲜的语音位置估计，单调不回退）；
// 确认层 matchedIndex 只作匹配基准与调试显示（prompter 三层位置分离）
const voiceReadIndex = computed(() => {
  if (!voiceActive.value) return 0
  const idx = Math.max(voiceFollow.matchedIndex.value, voiceFollow.previewIndex.value)
  return idx > 0 ? idx : 0
})

// 调试面板语音行：phase off 时为 null（Display 完全不渲染，零影响）
const voiceDebugInfo = computed(() => {
  if (voiceFollow.phase.value === 'off') return null
  const isLocal = voiceFollow.engineMode.value === 'local'
  return {
    engine: voiceFollow.engineMode.value,
    text: voiceFollow.lastRecognized.value,
    matchedIndex: voiceFollow.matchedIndex.value,
    previewIndex: voiceFollow.previewIndex.value,
    followState: voiceFollow.followState.value,
    followConfidence: voiceFollow.followConfidence.value != null ? voiceFollow.followConfidence.value.toFixed(2) : null,
    micLevel: isLocal && voiceFollow.micLevel.value != null ? voiceFollow.micLevel.value.toFixed(2) : null
  }
})

const micButtonTitle = computed(() => {
  const p = voiceFollow.phase.value
  if (p === 'loading') return `语音引擎加载中 ${Math.round(voiceFollow.progress.value)}%，点击取消`
  if (p === 'listening') return '语音监听中，点击关闭语音跟随'
  if (p === 'ready') return '语音已就绪，点击关闭语音跟随'
  if (p === 'error') return `${voiceFollow.errorMessage.value || '语音跟随出错'}，点击重试`
  return '开启语音跟随'
})

// 提词启停联动（startPrompting/stopPrompting 与主从同步切模式都经由 mode 变化）
watch(mode, (m) => {
  if (m === 'prompting') {
    voiceFollow.beginPrompting()
  } else {
    voiceFollow.endPrompting()
  }
})

function addScript() {
  editingScript.value = null
  modalVisible.value = true
}

function editScript(id) {
  editingScript.value = scripts.value.find(s => s.id === id) || null
  modalVisible.value = true
}

function deleteScript(id) {
  scripts.value = scripts.value.filter(s => s.id !== id)
  if (activeScriptId.value === id) {
    activeScriptId.value = null
    text.value = ''
  }
  broadcastScripts()
}

function saveScript({ id, title, text: scriptText }) {
  if (id) {
    const script = scripts.value.find(s => s.id === id)
    if (script) {
      script.title = title
      script.text = scriptText
    }
  } else {
    scripts.value.push({
      id: generateId(),
      title,
      text: scriptText
    })
  }
  broadcastScripts()
}

function startScript(id) {
  if (ws.role.value === 'slave') return // 从显端不能本地发起提词
  const script = scripts.value.find(s => s.id === id)
  if (!script) return
  activeScriptId.value = id
  text.value = script.text
  startPrompting()
  if (ws.role.value === 'master' && ws.isConnected.value) {
    syncState()
  }
}

// 字号不在同步字段里：主控/从机各自调整，互不影响
watch([speed, isMirrored, isFlippedV, greenText, highlightStyle, countdownEnabled, lineHeight, text], () => {
  if (ws.role.value === 'master') syncState()
})

// 从机字号（远程）：主控拖这个滑块只影响从机，主控自己的 fontSize 不变
watch(remoteFontSize, (val) => {
  if (ws.role.value === 'master' && ws.isConnected.value) {
    ws.sendFontSize(val)
  }
})

watch(isPlaying, (val) => {
  if (ws.role.value === 'master' && ws.isConnected.value) {
    ws.sendPlay(val)
    // 播放/暂停切换那一刻强制对齐一次滚动位置（暂停后拖拽/回退同步依赖这条）
    pushScrollNow(true)
  }
})

function clearCountdown() {
  if (countdownTimer) {
    clearInterval(countdownTimer)
    countdownTimer = null
  }
}

// 从显端跟随主控同步开始倒计时显示（不驱动播放，播放仍由主控 play 消息驱动）
function startSlaveCountdown() {
  clearCountdown()
  countdown.value = 3
  countdownTimer = setInterval(() => {
    countdown.value--
    if (countdown.value <= 0) {
      clearCountdown()
      countdown.value = 0
    }
  }, 1000)
}

async function startPrompting() {
  mode.value = 'prompting'
  isPlaying.value = false
  // 通知从机：进入提词模式并尝试全屏；倒计时开启时同步标志，让从机同时显示倒计时
  if (ws.role.value === 'master') ws.sendPrompting(true, countdownEnabled.value)

  nextTick(() => {
    displayRef.value?.resetScroll()
  })

  if (window.innerWidth < 768) {
    await enterFullscreen().catch(() => {})
    lockLandscape()
  }

  clearCountdown()
  if (!countdownEnabled.value) {
    countdown.value = 0
    isPlaying.value = true
    return
  }
  countdown.value = 3
  countdownTimer = setInterval(() => {
    countdown.value--
    if (countdown.value <= 0) {
      clearCountdown()
      isPlaying.value = true
    }
  }, 1000)
}

function stopPrompting() {
  clearCountdown()
  countdown.value = 0
  isPlaying.value = false
  exitFullscreen()
  mode.value = 'edit'
  if (ws.role.value === 'master') ws.sendPrompting(false)
}

function enterFullscreen() {
  const el = document.documentElement
  try {
    if (el.requestFullscreen) return Promise.resolve(el.requestFullscreen())
    if (el.webkitRequestFullscreen) {
      const r = el.webkitRequestFullscreen()
      return r && r.then ? r : Promise.resolve()
    }
  } catch (e) {
    return Promise.reject(e)
  }
  return Promise.resolve()
}

// 从机进入提词时自动请求全屏：无用户手势可能被浏览器拒绝（NotAllowedError），
// 此时挂一次性的 pointerdown 监听，等用户下一次触屏时立刻再试一次
let slaveFsRetryBound = false
function tryFullscreenForSlave() {
  enterFullscreen()
    .then(() => lockLandscape())
    .catch(() => {
      if (slaveFsRetryBound) return
      slaveFsRetryBound = true
      const retry = () => {
        slaveFsRetryBound = false
        enterFullscreen().then(() => lockLandscape()).catch(() => {})
      }
      document.addEventListener('pointerdown', retry, { capture: true, once: true })
    })
}

function lockLandscape() {
  try {
    if (screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(() => {})
    }
  } catch (e) {}
}

function exitFullscreen() {
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen()
    }
    if (screen.orientation && screen.orientation.unlock) {
      screen.orientation.unlock()
    }
  } catch (e) {}
}

function togglePlay() {
  isPlaying.value = !isPlaying.value
}

// 主控：提词中调速（速度本身会经 syncState 同步到从机）
function changeSpeed(delta) {
  if (ws.role.value === 'slave') return
  speed.value = Math.max(1, Math.min(100, speed.value + delta))
}

// 主控：暂停时快退/快进（按「行」步进，±5 行；随后立即把进度推给从机）
function seekLines(n) {
  if (ws.role.value === 'slave') return
  displayRef.value?.seekLines?.(n)
  pushScrollNow(true)
}
</script>

<style>
:root {
  --bg-primary: #0a0a0a;
  --bg-sidebar: #141414;
  --text-primary: #e8e8e8;
  --accent: #4a9eff;
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html, body, #app {
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--bg-primary);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

/* 深色主题滚动条：Windows Chromium 默认浅色滚动条在暗色面板上很突兀 */
::-webkit-scrollbar {
  width: 10px;
  height: 10px;
}

::-webkit-scrollbar-track {
  background: transparent;
}

::-webkit-scrollbar-thumb {
  background: #33333b;
  border-radius: 999px;
  border: 2px solid transparent;
  background-clip: content-box;
}

::-webkit-scrollbar-thumb:hover {
  background: #4a4a55;
  border: 2px solid transparent;
  background-clip: content-box;
}

::-webkit-scrollbar-thumb:active {
  background: #5d5d6b;
  border: 2px solid transparent;
  background-clip: content-box;
}

::-webkit-scrollbar-corner {
  background: transparent;
}
</style>

<style scoped>
.app-root {
  display: flex;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.sidebar {
  width: 380px;
  height: 100%;
  flex-shrink: 0;
  position: relative;
  z-index: 10;
  transition: width 0.3s ease;
}

.main-area {
  flex: 1;
  height: 100%;
  position: relative;
  overflow: hidden;
  min-width: 0;
}

.floating-controls {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  /* 底部安全区：避开 iPhone 底部横条 / 安卓手势条 */
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  /* 竖屏手机宽度放不下一行按钮时折行居中，不再超出左右安全区 */
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 10px;
  width: max-content;
  max-width: calc(100vw - 24px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px));
  padding: 0 4px;
  box-sizing: border-box;
  z-index: 50;
  pointer-events: auto;
}

.float-btn {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  border: none;
  background: rgba(30, 30, 30, 0.85);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: #fff;
  font-size: 20px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.4);
}

.float-btn:active {
  background: rgba(74, 158, 255, 0.3);
}

.float-btn:disabled {
  opacity: 0.3;
  cursor: default;
}

/* 麦克风按钮四态：灰=off / 黄=loading(含进度%) / 蓝=ready·listening / 红=error */
.mic-btn {
  position: relative;
}

.mic-btn.mic-off {
  color: #9ca3af;
}

.mic-btn.mic-loading {
  color: #eab308;
}

.mic-btn.mic-ready,
.mic-btn.mic-listening {
  color: #4a9eff;
}

.mic-btn.mic-listening {
  box-shadow: 0 0 12px rgba(74, 158, 255, 0.55);
}

.mic-btn.mic-error {
  color: #f87171;
  box-shadow: 0 0 12px rgba(239, 68, 68, 0.45);
}

.mic-progress {
  position: absolute;
  bottom: 7px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 9px;
  line-height: 1;
  color: inherit;
  font-variant-numeric: tabular-nums;
}

.btn-icon {
  width: 22px;
  height: 22px;
}

/* Tablet: 768-1023px */
@media (max-width: 1023px) {
  .app-root {
    flex-direction: column;
  }

  .sidebar {
    width: 100%;
    height: auto;
    max-height: 50vh;
    flex-shrink: 0;
  }

  .main-area {
    flex: 1;
  }
}

/* Mobile: < 768px */
@media (max-width: 767px) {
  .app-root.mode-prompting .sidebar {
    display: none;
  }

  .sidebar {
    max-height: 55vh;
  }

  .app-root:not(.mode-prompting) .main-area {
    display: none;
  }

  .app-root:not(.mode-prompting) .sidebar {
    max-height: 100vh;
  }

  /* 竖屏手机：按钮缩小 + 折行，避开左右/底部安全区 */
  .floating-controls {
    gap: 8px;
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    max-width: calc(100vw - 16px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px));
  }

  .float-btn {
    width: 44px;
    height: 44px;
    font-size: 18px;
  }

  .btn-icon {
    width: 20px;
    height: 20px;
  }
}
</style>
