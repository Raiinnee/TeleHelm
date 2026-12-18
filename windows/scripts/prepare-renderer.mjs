// 把 ../dist 复制到 windows/renderer，供 Electron 打包与本地运行使用
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const winDir = path.resolve(__dirname, '..')
const src = path.resolve(winDir, '..', 'dist')
const dst = path.join(winDir, 'renderer')

if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error(`找不到前端构建产物：${src}，请先在仓库根目录执行 npm run build`)
  process.exit(1)
}

fs.rmSync(dst, { recursive: true, force: true })
fs.cpSync(src, dst, {
  recursive: true,
  filter: (file) => {
    const base = path.basename(file)
    // 调试用临时页面不随桌面包分发
    return !base.startsWith('__worker_repro')
  },
})

const count = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .reduce((n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1), 0)
console.log(`renderer 已准备：${dst}（${count(dst)} 个文件）`)
