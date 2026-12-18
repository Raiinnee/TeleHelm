<template>
  <div class="control-panel">
    <div class="panel-header">
      <h2 class="panel-title">提词舵控制台</h2>
      <div class="header-actions">
        <div class="connection-status">
          <span class="status-dot" :class="{ connected: isConnected }"></span>
          <span class="status-text">
            {{ isConnected ? (isMaster ? '主控端' : '从显端') : '未连接' }}
          </span>
        </div>
        <div class="header-buttons">
          <button
            v-if="isConnected && isMaster && localUrl"
            type="button"
            class="copy-local-btn"
            :title="'复制本机访问地址：' + localUrl"
            @click="copyLocalUrl"
          >
            {{ localCopied ? '已复制' : '复制本机地址' }}
          </button>
          <button
            v-if="hasNativeBridge"
            type="button"
            class="search-host-btn"
            :disabled="searching"
            @click="searchHost"
          >
            {{ searching ? '搜索中…' : '搜索主机' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="hasNativeBridge" class="manual-ip-row">
      <input
        v-model="manualIp"
        class="manual-ip-input"
        type="text"
        inputmode="url"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        placeholder="输入 IP，如 192.168.1.100 或 IP:3000"
        @keyup.enter="connectManual"
      />
      <button
        type="button"
        class="manual-ip-btn"
        :disabled="connecting || !manualIp.trim()"
        @click="connectManual"
      >
        {{ connecting ? '连接中…' : '连接' }}
      </button>
    </div>

    <div class="panel-body">
      <ScriptList
        :scripts="scripts"
        :activeScriptId="activeScriptId"
        :isMaster="isMaster"
        @add="$emit('addScript')"
        @edit="$emit('editScript', $event)"
        @delete="$emit('deleteScript', $event)"
        @start="$emit('startScript', $event)"
      />

      <ScriptModal
        :visible="modalVisible"
        :script="editingScript"
        @save="$emit('saveScript', $event)"
        @close="$emit('closeModal')"
      />

      <div class="control-group">
        <div class="label-row">
          <label class="control-label">字号</label>
          <span class="control-value">{{ fontSize }}px</span>
        </div>
        <input
          type="range"
          class="slider"
          :value="fontSize"
          min="16"
          max="200"
          step="2"
          @input="$emit('update:fontSize', Number($event.target.value))"
        />
      </div>

      <div class="control-group">
        <div class="label-row">
          <label class="control-label">行间距</label>
          <span class="control-value">{{ Number(lineHeight).toFixed(2) }}×</span>
        </div>
        <input
          type="range"
          class="slider"
          :value="lineHeight"
          min="1"
          max="2.5"
          step="0.05"
          @input="$emit('update:lineHeight', Number($event.target.value))"
        />
      </div>

      <div v-if="isMaster" class="control-group">
        <div class="label-row">
          <label class="control-label">从机字号（远程）</label>
          <span class="control-value">{{ remoteFontSize }}px</span>
        </div>
        <input
          type="range"
          class="slider"
          :value="remoteFontSize"
          min="16"
          max="200"
          step="2"
          @input="$emit('update:remoteFontSize', Number($event.target.value))"
        />
      </div>

      <div class="control-group">
        <div class="label-row">
          <label class="control-label">滚动速度</label>
          <span class="control-value">{{ speed }}</span>
        </div>
        <input
          type="range"
          class="slider"
          :value="speed"
          min="1"
          max="100"
          step="1"
          @input="$emit('update:speed', Number($event.target.value))"
        />
      </div>

      <div class="control-group toggles">
        <label class="toggle-item">
          <input type="checkbox" :checked="isMirrored" @change="$emit('update:isMirrored', $event.target.checked)" />
          <span>左右镜像</span>
        </label>
        <label class="toggle-item">
          <input type="checkbox" :checked="isFlippedV" @change="$emit('update:isFlippedV', $event.target.checked)" />
          <span>上下镜像</span>
        </label>
        <label class="toggle-item">
          <input type="checkbox" :checked="greenText" @change="$emit('update:greenText', $event.target.checked)" />
          <span>绿色字体</span>
        </label>
        <label class="toggle-item">
          <input type="checkbox" :checked="countdownEnabled" @change="$emit('update:countdownEnabled', $event.target.checked)" />
          <span>3 秒倒计时</span>
        </label>
      </div>

      <div class="control-group">
        <div class="label-row">
          <label class="control-label">语音跟随</label>
          <label class="toggle-item">
            <!-- Vue 3.5 下 checkbox + @click.prevent 会导致 :checked 补丁不渲染勾选，改用 @change（原生翻转先行，phase 补丁随后对齐） -->
            <input
              type="checkbox"
              :checked="voicePhase !== 'off'"
              @change="$emit('toggleVoiceFollow')"
            />
            <span>启用</span>
          </label>
        </div>
        <div class="voice-engine-row">
          <select
            class="voice-engine-select"
            :value="voiceEngine"
            :disabled="voicePhase === 'loading'"
            @change="$emit('setVoiceFollowEngine', $event.target.value)"
          >
            <option value="webspeech">浏览器识别（推荐，需联网）</option>
            <option value="local">本地离线识别（47MB 模型）</option>
          </select>
        </div>
        <div v-if="voiceMicDevices.length" class="voice-engine-row">
          <select
            class="voice-engine-select"
            :value="voiceMicDeviceId"
            @change="$emit('setVoiceMicDevice', $event.target.value)"
          >
            <option value="">收音设备：系统默认</option>
            <option v-for="d in voiceMicDevices" :key="d.deviceId" :value="d.deviceId">{{ d.label }}</option>
          </select>
        </div>
        <!-- 本地模型档位（4b 阶段）：仅本地引擎时显示；large 档为离线可选下载，
             未下载时 worker initError 会提示先运行 scripts/fetch-model-large.sh -->
        <div v-if="voiceEngine === 'local'" class="voice-engine-row">
          <select
            class="voice-engine-select"
            :value="voiceModelTier"
            :disabled="voicePhase === 'loading'"
            @change="$emit('setVoiceModelTier', $event.target.value)"
          >
            <option value="small">本地模型：小（47MB，加载快）</option>
            <option value="large">本地模型：大（190MB，更准，需先下载）</option>
          </select>
        </div>
        <div class="voice-status" :class="{ active: voicePhase === 'listening', ready: voicePhase === 'ready', error: voicePhase === 'error' }">
          {{ voiceStatusText }}
        </div>
      </div>

      <div class="control-group">
        <label class="control-label">高亮样式</label>
        <div class="style-selector">
          <label class="style-option" :class="{ active: highlightStyle === 'green' }">
            <input type="radio" value="green" :checked="highlightStyle === 'green'" @change="$emit('update:highlightStyle', 'green')" />
            <span>绿灯模式</span>
          </label>
          <label class="style-option" :class="{ active: highlightStyle === 'fade' }">
            <input type="radio" value="fade" :checked="highlightStyle === 'fade'" @change="$emit('update:highlightStyle', 'fade')" />
            <span>渐隐模式</span>
          </label>
          <label class="style-option" :class="{ active: highlightStyle === 'dim' }">
            <input type="radio" value="dim" :checked="highlightStyle === 'dim'" @change="$emit('update:highlightStyle', 'dim')" />
            <span>暗化模式</span>
          </label>
          <label class="style-option" :class="{ active: highlightStyle === 'none' }">
            <input type="radio" value="none" :checked="highlightStyle === 'none'" @change="$emit('update:highlightStyle', 'none')" />
            <span>无</span>
          </label>
        </div>
      </div>

      <div v-if="isConnected && isMaster && slaveUrl" class="room-info">
        <label class="control-label">房间码</label>
        <div class="room-code">{{ roomCode }}</div>
        <label class="control-label" style="margin-top:6px">从显端访问地址</label>
        <div class="room-url" :class="{ copied }" @click="copyUrl">{{ copied ? '复制成功' : slaveUrl }}</div>
      </div>

      <div v-if="isConnected && isMaster" class="claim-section">
        <button class="btn btn-claim" @click="$emit('releaseMaster')">
          切换为从机
        </button>
      </div>

      <div v-if="isConnected" class="join-section">
        <label class="control-label">加入房间</label>
        <div class="join-row">
          <input v-model="joinCode" type="number" class="join-input" placeholder="输入4位房间号" @keyup.enter="doJoin" />
          <button class="btn btn-join" @click="doJoin">加入</button>
        </div>
      </div>

      <div v-if="isConnected && !isMaster" class="room-info">
        <label class="control-label">当前房间</label>
        <div class="room-code">{{ roomCode }}</div>
      </div>

      <div v-if="isConnected && !isMaster" class="claim-section">
        <button class="btn btn-claim" @click="$emit('requestSync')">
          请求同步
        </button>
        <button class="btn btn-claim" style="margin-top:8px" @click="$emit('claim')">
          接管控制权
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import ScriptList from './ScriptList.vue'
import ScriptModal from './ScriptModal.vue'

const props = defineProps({
  text: { type: String, default: '' },
  fontSize: { type: Number, default: 64 },
  lineHeight: { type: Number, default: 1.4 },
  remoteFontSize: { type: Number, default: 64 },
  speed: { type: Number, default: 5 },
  isMirrored: { type: Boolean, default: false },
  isFlippedV: { type: Boolean, default: false },
  greenText: { type: Boolean, default: false },
  isConnected: { type: Boolean, default: false },
  isMaster: { type: Boolean, default: true },
  roomCode: { type: String, default: '' },
  slaveUrl: { type: String, default: '' },
  scripts: { type: Array, default: () => [] },
  activeScriptId: { type: String, default: null },
  modalVisible: { type: Boolean, default: false },
  editingScript: { type: Object, default: null },
  highlightStyle: { type: String, default: 'none' },
  countdownEnabled: { type: Boolean, default: true },
  voicePhase: { type: String, default: 'off' },
  voiceProgress: { type: Number, default: 0 },
  voiceError: { type: String, default: '' },
  voiceEngine: { type: String, default: 'webspeech' },
  voiceModelTier: { type: String, default: 'small' },
  voiceMicDevices: { type: Array, default: () => [] },
  voiceMicDeviceId: { type: String, default: '' }
})

const emit = defineEmits(['update:text', 'update:fontSize', 'update:lineHeight', 'update:remoteFontSize', 'update:speed', 'update:isMirrored', 'update:isFlippedV', 'update:greenText', 'update:countdownEnabled', 'start', 'claim', 'releaseMaster', 'requestSync', 'update:highlightStyle', 'addScript', 'editScript', 'deleteScript', 'startScript', 'saveScript', 'closeModal', 'joinRoom', 'toggleVoiceFollow', 'setVoiceFollowEngine', 'setVoiceModelTier', 'setVoiceMicDevice'])

// 语音跟随状态文案（R6：未启用 / 加载中 x% / 监听中 / 错误原因 + 重试提示）
const voiceStatusText = computed(() => {
  switch (props.voicePhase) {
    case 'loading':
      return `加载中 ${Math.round(props.voiceProgress)}%（再次点击可取消）`
    case 'ready':
      return '已就绪，进入提词自动开始监听'
    case 'listening':
      return '监听中'
    case 'error':
      return `${props.voiceError || '语音跟随出错'} · 点击开关重试`
    default:
      return '未启用'
  }
})

const copied = ref(false)
const localCopied = ref(false)
const localUrl = ref('')
const joinCode = ref('')
let copyTimer = null
let localCopyTimer = null

// 本机局域网访问地址（带端口）：优先从原生壳传入的 web 参数获取，其次询问同源服务端 /api/ping
async function resolveLocalUrl() {
  try {
    if (new URLSearchParams(window.location.search).get('offline') === '1') return
  } catch { /* ignore */ }
  let candidate = ''
  try {
    const web = new URLSearchParams(window.location.search).get('web')
    if (web) {
      const u = new URL(web)
      if (u.protocol === 'http:' || u.protocol === 'https:') candidate = u.origin + '/'
    }
  } catch { /* ignore */ }
  if (!candidate) {
    try {
      const res = await fetch('/api/ping', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        if (data && typeof data.url === 'string') candidate = data.url
        else if (data && data.ip && data.port) candidate = `http://${data.ip}:${data.port}/`
      }
    } catch { /* ignore */ }
  }
  if (!candidate) {
    try { candidate = window.location.origin + '/' } catch { /* ignore */ }
  }
  localUrl.value = candidate
}

// 局域网 http 页面不是安全上下文，Clipboard API 可能不可用，回退 execCommand
async function copyText(text) {
  if (!text) return false
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

// Android App 内置页面 / Windows 桌面端才有原生发现桥接；普通浏览器不显示搜索/手动输入
function getNativeBridge() {
  if (typeof window === 'undefined') return null
  if (window.TeleHelmDesktop
    && typeof window.TeleHelmDesktop.searchHost === 'function'
    && typeof window.TeleHelmDesktop.connectHost === 'function') {
    return window.TeleHelmDesktop
  }
  if (window.location.hostname === 'teleprompter.local'
    && window.TeleHelmAndroid
    && typeof window.TeleHelmAndroid.searchHost === 'function'
    && typeof window.TeleHelmAndroid.connectHost === 'function') {
    return window.TeleHelmAndroid
  }
  return null
}
const hasNativeBridge = !!getNativeBridge()
const searching = ref(false)
const connecting = ref(false)
const manualIp = ref('')
let searchTimer = null
let connectTimer = null

function searchHost() {
  if (searching.value) return
  const bridge = getNativeBridge()
  if (!bridge) return
  searching.value = true
  bridge.searchHost()
  clearTimeout(searchTimer)
  // 原生搜索完成没有回调：页面会切换/刷新，若仍停留在本页则几秒后恢复按钮
  searchTimer = setTimeout(() => { searching.value = false }, 6000)
}

function connectManual() {
  if (connecting.value) return
  const value = manualIp.value.trim()
  if (!value) return
  const bridge = getNativeBridge()
  if (!bridge) return
  connecting.value = true
  bridge.connectHost(value)
  clearTimeout(connectTimer)
  connectTimer = setTimeout(() => { connecting.value = false }, 6000)
}

function copyUrl() {
  copyText(props.slaveUrl).then((ok) => {
    if (!ok) return
    copied.value = true
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => { copied.value = false }, 1500)
  })
}

function copyLocalUrl() {
  copyText(localUrl.value).then((ok) => {
    if (!ok) return
    localCopied.value = true
    clearTimeout(localCopyTimer)
    localCopyTimer = setTimeout(() => { localCopied.value = false }, 1500)
  })
}

function doJoin() {
  const code = String(joinCode.value).trim()
  if (!code) return
  emit('joinRoom', code)
  joinCode.value = ''
}

onMounted(() => {
  resolveLocalUrl()
})

onUnmounted(() => {
  clearTimeout(searchTimer)
  clearTimeout(connectTimer)
  clearTimeout(copyTimer)
  clearTimeout(localCopyTimer)
})
</script>

<style scoped>
.control-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #141414;
  color: #e0e0e0;
  overflow-y: auto;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 20px;
  border-bottom: 1px solid #2a2a2a;
  flex-shrink: 0;
}

.header-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}

.header-buttons {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
}

.copy-local-btn {
  padding: 4px 10px;
  border: 1px solid #2f5a8f;
  border-radius: 999px;
  background: #16263a;
  color: #7fb8ff;
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
}

.copy-local-btn:active {
  background: #1d3350;
}

.search-host-btn {
  padding: 4px 10px;
  border: 1px solid #2f6b45;
  border-radius: 999px;
  background: #1c2a20;
  color: #4ade80;
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
}

.search-host-btn:active {
  background: #24382a;
}

.search-host-btn:disabled {
  opacity: 0.55;
  cursor: default;
}

.manual-ip-row {
  display: flex;
  gap: 8px;
  padding: 0 20px 14px;
  flex-shrink: 0;
}

.manual-ip-input {
  flex: 1;
  min-width: 0;
  padding: 7px 10px;
  border: 1px solid #333;
  border-radius: 8px;
  background: #1e1e1e;
  color: #e0e0e0;
  font-size: 13px;
  outline: none;
}

.manual-ip-input:focus {
  border-color: #2f6b45;
}

.manual-ip-input::placeholder {
  color: #666;
}

.manual-ip-btn {
  flex-shrink: 0;
  padding: 0 14px;
  border: 1px solid #2f6b45;
  border-radius: 8px;
  background: #1c2a20;
  color: #4ade80;
  font-size: 13px;
  cursor: pointer;
  touch-action: manipulation;
}

.manual-ip-btn:active {
  background: #24382a;
}

.manual-ip-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.panel-title {
  font-size: 18px;
  font-weight: 600;
  color: #f0f0f0;
}

.connection-status {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #888;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #555;
  flex-shrink: 0;
}

.status-dot.connected {
  background: #4ade80;
  box-shadow: 0 0 6px rgba(74, 222, 128, 0.5);
}

.panel-body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  flex: 1;
  overflow-y: auto;
}

.control-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.control-label {
  font-size: 13px;
  font-weight: 500;
  color: #999;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.control-value {
  font-size: 13px;
  color: #4a9eff;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.text-input {
  width: 100%;
  padding: 12px;
  background: #1e1e1e;
  border: 1px solid #333;
  border-radius: 8px;
  color: #e0e0e0;
  font-size: 14px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  line-height: 1.6;
  resize: vertical;
  transition: border-color 0.2s;
}

.text-input:focus {
  outline: none;
  border-color: #4a9eff;
}

.text-input:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.text-input::placeholder {
  color: #555;
}

.slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 6px;
  background: #2a2a2a;
  border-radius: 3px;
  outline: none;
}

.slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #4a9eff;
  cursor: pointer;
  border: 2px solid #141414;
  box-shadow: 0 0 8px rgba(74, 158, 255, 0.3);
}

.toggles {
  flex-direction: row;
  flex-wrap: wrap;
  gap: 10px 20px;
}

.toggle-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  cursor: pointer;
  color: #ccc;
}

.toggle-item input[type="checkbox"] {
  width: 18px;
  height: 18px;
  accent-color: #4a9eff;
  cursor: pointer;
}

.voice-engine-row {
  margin-top: 8px;
}

.voice-engine-select {
  width: 100%;
  padding: 6px 8px;
  background: #1a1a1a;
  border: 1px solid #333;
  border-radius: 6px;
  color: #ccc;
  font-size: 12px;
  cursor: pointer;
}

.voice-engine-select:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.voice-engine-select:focus {
  outline: none;
  border-color: #4a9eff;
}

.voice-status {
  font-size: 12px;
  line-height: 1.5;
  color: #888;
  word-break: break-all;
}

.voice-status.ready {
  color: #4a9eff;
}

.voice-status.active {
  color: #4ade80;
}

.voice-status.error {
  color: #f87171;
}

.control-actions {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 8px;
}

.btn {
  width: 100%;
  padding: 14px 20px;
  border: none;
  border-radius: 10px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-start {
  background: #4a9eff;
  color: #fff;
}

.btn-start:hover {
  background: #3a8eef;
  box-shadow: 0 4px 16px rgba(74, 158, 255, 0.3);
}

.btn-start:active {
  transform: scale(0.98);
}

.claim-section {
  padding-top: 12px;
  border-top: 1px solid #2a2a2a;
}

.btn-claim {
  background: transparent;
  color: #4a9eff;
  border: 1px solid #4a9eff;
}

.btn-claim:hover {
  background: rgba(74, 158, 255, 0.1);
}

.room-info {
  padding: 12px 14px;
  background: rgba(74, 158, 255, 0.06);
  border: 1px solid rgba(74, 158, 255, 0.2);
  border-radius: 8px;
  margin-bottom: 4px;
}

.room-code {
  font-size: 20px;
  font-weight: 700;
  color: #4a9eff;
  letter-spacing: 0.1em;
  font-variant-numeric: tabular-nums;
  margin-top: 4px;
}

.room-url {
  font-size: 12px;
  color: #999;
  word-break: break-all;
  margin-top: 4px;
  cursor: pointer;
  transition: color 0.2s;
}

.room-url:hover {
  color: #ccc;
}

.room-url.copied {
  color: #4ade80;
  cursor: default;
}

.join-section {
  padding: 12px 14px;
  background: rgba(74, 158, 255, 0.04);
  border: 1px solid rgba(74, 158, 255, 0.12);
  border-radius: 8px;
}

.join-row {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}

.join-input {
  flex: 1;
  padding: 8px 12px;
  background: #1e1e1e;
  border: 1px solid #333;
  border-radius: 8px;
  color: #e0e0e0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  -moz-appearance: textfield;
}

.join-input::-webkit-outer-spin-button,
.join-input::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.join-input:focus {
  outline: none;
  border-color: #4a9eff;
}

.join-input::placeholder {
  color: #555;
}

.btn-join {
  padding: 8px 16px;
  background: #4a9eff;
  color: #fff;
  border: none;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.2s;
}

.btn-join:hover {
  background: #3a8eef;
}

.style-selector {
  display: flex;
  gap: 6px;
}

.style-option {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 8px 6px;
  background: #1e1e1e;
  border: 1px solid #333;
  border-radius: 8px;
  font-size: 12px;
  color: #888;
  cursor: pointer;
  transition: all 0.2s;
}

.style-option.active {
  border-color: #4a9eff;
  color: #4a9eff;
  background: rgba(74, 158, 255, 0.08);
}

.style-option input[type="radio"] {
  display: none;
}

.mic-status {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.mic-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #555;
  flex-shrink: 0;
}

.mic-dot.active {
  background: #ef4444;
  box-shadow: 0 0 6px rgba(239, 68, 68, 0.5);
  animation: mic-pulse 1.5s infinite;
}

.mic-text {
  font-size: 12px;
  color: #888;
}

@keyframes mic-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

.speech-error {
  padding: 10px 14px;
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.3);
  border-radius: 8px;
  color: #f87171;
  font-size: 13px;
  line-height: 1.4;
}
</style>
