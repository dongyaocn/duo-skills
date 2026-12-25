#!/usr/bin/env node
// win-chrome-cdp.mjs —— 经调试端口驱动 Windows 侧 Chrome 的轻量客户端（Node ≥ 22，零依赖）。通常经 win-chrome.sh drive 调用。
// 用法：node win-chrome-cdp.mjs [--port 9334] [--match <地址前缀>] [--url <地址>] <步骤脚本文件|->
//   --match  只操作地址以它开头的页签（例：http://127.0.0.1:9713/）；不给则取第一个 http(s) 页签
//   --url    没有匹配页签时新开一个页签并打开这个地址
// 步骤脚本（文件或标准输入）是一段 async 函数体，最后 return 一个可 JSON 化的对象，驱动把它原样打印出来。可用：
//   evaluate(fn, ...args)     在页面里执行 fn 并返回结果（可返回 Promise；参数须可 JSON 化）
//   realClick(x, y)           真实鼠标点击（移动 → 按下 → 松开）
//   clickText(选择器, 文字)    真实点击「以这段文字开头」的最内层元素的中心；点到返回 true，找不到返回 false
//   shot(文件, 宽, 高)         按视口尺寸（默认 1366×768）截图落盘；视口模拟只在本次连接内有效
//   send(调试指令, 参数)       直接发调试指令（例：Page.navigate、Input.insertText、Input.dispatchKeyEvent）
//   sleep(毫秒)               等待
//   fs                       node:fs；info —— { title, url } 页签信息
// 退出码：0 成功；1 步骤出错；2 没有可用页签或参数不对；3 页面不可见（窗口被别的窗口盖住）——真实输入发不出去，
//        交给 win-chrome.sh drive 把窗口提到前台后重试。只读步骤（只用 evaluate）不受可见性影响。
// 敏感物料：口令等由步骤脚本自己用 fs 从文件读入再交给 evaluate；驱动不记录、不打印任何表达式与参数。
import fs from 'node:fs'
import path from 'node:path'

const USAGE = '用法：node win-chrome-cdp.mjs [--port 9334] [--match <地址前缀>] [--url <地址>] <步骤脚本文件|->（--help 看全部说明）'
const HEAD = fs.readFileSync(new URL(import.meta.url), 'utf-8').split('\n').slice(1, 19).map(l => l.replace(/^\/\/ ?/, '')).join('\n')
const argv = process.argv.slice(2)
const opt = { port: '9334', match: '', url: '', file: '' }
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (a === '--help' || a === '-h') {
    console.log(HEAD)
    process.exit(0)
  }
  else if (a === '--port') opt.port = argv[++i]
  else if (a === '--match') opt.match = argv[++i]
  else if (a === '--url') opt.url = argv[++i]
  else if (a === '-') opt.file = '-'
  else if (!a.startsWith('-') && !opt.file) opt.file = a
  else {
    console.error(`win-chrome-cdp.mjs：不认识的参数 ${a}。${USAGE}`)
    process.exit(2)
  }
}
if (!opt.file || !/^\d+$/.test(opt.port)) {
  console.error(`win-chrome-cdp.mjs：缺步骤脚本，或端口不是数字。${USAGE}`)
  process.exit(2)
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
const base = `http://127.0.0.1:${opt.port}`

class Hidden extends Error {}

// ---- 选页签：Windows 的 Chrome 里还有地址栏弹层、扩展页等别的目标，只认页面（type=page）----
let targets
try {
  targets = (await (await fetch(`${base}/json/list`)).json()).filter(t => t.type === 'page')
}
catch {
  console.error(`win-chrome-cdp.mjs：连不上调试端口 ${base}（先跑 win-chrome.sh ensure）`)
  process.exit(2)
}
const pick = list => (opt.match ? list.filter(t => t.url.startsWith(opt.match)) : list.filter(t => /^https?:/.test(t.url)))[0]
let target = pick(targets)
if (!target && opt.url) {
  try {
    // 新版 Chrome 要求这个接口用 PUT；新页签本身就是我们要操作的目标
    target = await (await fetch(`${base}/json/new?${encodeURIComponent(opt.url)}`, { method: 'PUT' })).json()
  }
  catch (e) {
    console.error(`win-chrome-cdp.mjs：新开页签失败：${String(e.message).slice(0, 160)}`)
    process.exit(2)
  }
  await sleep(1500)
}
if (!target) {
  console.error(`win-chrome-cdp.mjs：调试 Chrome 里没有${opt.match ? `地址以 ${opt.match} 开头的` : ''}页签；加 --url 新开一个`)
  process.exit(2)
}

const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((res, rej) => {
  ws.onopen = res
  ws.onerror = () => rej(new Error(`连不上页签的调试通道（${base}）`))
})
let seq = 0
const pending = new Map()
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id)
    pending.delete(m.id)
    if (m.error) rej(new Error(JSON.stringify(m.error)))
    else res(m.result)
  }
}
const send = (method, params = {}) => new Promise((res, rej) => {
  const id = ++seq
  pending.set(id, { res, rej })
  ws.send(JSON.stringify({ id, method, params }))
})
const evaluate = async (fn, ...args) => {
  const r = await send('Runtime.evaluate', { expression: `(${fn.toString()})(${args.map(a => JSON.stringify(a)).join(',')})`, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails))
  return r.result.value
}

// ---- 真实输入的前提：页面可见。窗口被别的窗口盖住时（visibilityState=hidden），按下 / 松开到不了页面，只有移动事件能到 ----
const ensureVisible = async (why) => {
  let vis = await evaluate(() => document.visibilityState)
  if (vis === 'visible') return
  await send('Page.bringToFront')
  await sleep(600)
  vis = await evaluate(() => document.visibilityState)
  if (vis !== 'visible') throw new Hidden(why)
}
const realClick = async (x, y) => {
  await ensureVisible('要发真实鼠标点击')
  const base = { x: Math.round(x), y: Math.round(y), pointerType: 'mouse' }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...base, button: 'none', buttons: 0 })
  await sleep(120)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...base, button: 'left', buttons: 1, clickCount: 1 })
  await sleep(50)
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...base, button: 'left', buttons: 0, clickCount: 1 })
}
const clickText = async (selector, label) => {
  const rect = await evaluate((selector, label) => {
    const norm = el => el.textContent.trim().replace(/\s+/g, ' ')
    const cands = [...document.querySelectorAll(selector)].filter(el => norm(el).startsWith(label) && el.getClientRects().length)
    const el = cands.find(c => !cands.some(o => o !== c && c.contains(o))) || cands[0]
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    const b = el.getBoundingClientRect()
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
  }, selector, label)
  if (!rect) return false
  await realClick(rect.x, rect.y)
  return true
}
const shot = async (file, width = 1366, height = 768) => {
  await ensureVisible('要截图')
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await sleep(700)
  const r = await send('Page.captureScreenshot', { format: 'png' })
  await send('Emulation.clearDeviceMetricsOverride')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'))
  return fs.statSync(file).size
}

const body = opt.file === '-' ? fs.readFileSync(0, 'utf-8') : fs.readFileSync(opt.file, 'utf-8')
const step = new Function('evaluate', 'sleep', 'send', 'fs', 'info', 'realClick', 'clickText', 'shot', `return (async () => { ${body}\n})()`)
let code = 0
try {
  await send('Page.enable')
  const out = await step(evaluate, sleep, send, fs, { title: target.title, url: target.url }, realClick, clickText, shot)
  console.log(JSON.stringify(out ?? null))
}
catch (e) {
  if (e instanceof Hidden) {
    console.error('win-chrome-cdp.mjs：页面不可见（窗口被别的窗口盖住），真实输入发不出去——把该实例的窗口提到前台后重试（win-chrome.sh front）')
    code = 3
  }
  else {
    console.log('步骤出错：' + String(e.message).slice(0, 300))
    code = 1
  }
}
finally {
  ws.close()
}
process.exit(code)
