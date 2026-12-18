// 预加载脚本：向页面暴露桌面端原生桥接 TeleHelmDesktop（对应 Android 的 TeleHelmAndroid）
const { contextBridge, ipcRenderer } = require('electron')

const bridge = {
  /** 搜索局域网主机：找到其它主机就切过去，找不到则保持/启动本机服务端 */
  searchHost: () => ipcRenderer.send('tp:search-host'),
  /** 手动连接主机：支持 IP、IP:端口、http(s):// 地址、ws(s):// 地址 */
  connectHost: (value) => ipcRenderer.send('tp:connect-host', String(value == null ? '' : value)),
  /** 当前连接模式：auto / manual / host / offline */
  getMode: () => ipcRenderer.invoke('tp:get-mode'),
  platform: 'windows',
}

contextBridge.exposeInMainWorld('TeleHelmDesktop', bridge)
