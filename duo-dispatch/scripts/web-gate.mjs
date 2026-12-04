#!/usr/bin/env node
// duo-dispatch 前端静态闸门（零 token）：验收前、实施方提交前都先跑，过不了直接打回（见 duo-dispatch SKILL.md「静态闸门」节）。
// 查三样：
//   ① 组件来源——改动到的 .vue 里，模板用到的每个组件都要有来源（本文件 import / 本文件定义 / 全局组件 / Element Plus / 图标）；
//   ② 规则清单——把简报里能脚本化的硬要求列成「路径 :: 期望 :: 正则」（期望写 >=N 或 =N），一行一条；
//   ③ 卫生——git diff --check，以及新增行里的 console.log / debugger。
// 用法：node web-gate.mjs --worktree <仓库目录> --base <基线提交> [--rules <规则文件>] [--paths a.vue,b.vue] [--allow A,B]
//   不给 --paths 时只查「<基线> → 工作区」之间改动到的 .vue 文件；--allow 列出不当作组件解析的名字。
// 退出码：0 通过；1 不通过；2 用法或环境错误。退出码看脚本本身，不接管道。
// 适用：Vue + Element Plus 前端项目（node ≥18，零依赖）；规则清单示例见同目录 web-gate.example.txt。
// 由来：plan-044 工单 11 第 1 轮，矩阵组件没 import、整块不渲染，两个审查轴与 20 条离线断言都没发现，只有真浏览器看出来（2026-12-04）。
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

const USAGE = '用法：node web-gate.mjs --worktree <仓库目录> --base <基线提交> [--rules <规则文件>] [--paths a.vue,b.vue] [--allow A,B]'
const opt = {}
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i]
  if (!a.startsWith('--')) {
    console.error(USAGE)
    process.exit(2)
  }
  opt[a.slice(2)] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true
}
const W = opt.worktree
const BASE = opt.base
if (!W || !BASE || !fs.existsSync(path.join(W, 'package.json'))) {
  console.error(USAGE)
  process.exit(2)
}

const sh = (cmd, argv) => execFileSync(cmd, argv, { cwd: W, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const read = rel => fs.readFileSync(path.join(W, rel), 'utf8')
const pascal = name => name.split('-').map(s => (s ? s[0].toUpperCase() + s.slice(1) : s)).join('')
const lineCount = text => text.split('\n').length

let files = opt.paths
  ? String(opt.paths).split(',').map(s => s.trim()).filter(Boolean)
  : sh('git', ['diff', '--name-only', BASE]).split('\n').map(s => s.trim()).filter(s => s.endsWith('.vue'))
files = files.filter(f => fs.existsSync(path.join(W, f)))

/** 全局组件：unplugin 生成的声明 + app.component('名字') + Element Plus 图标（main.ts 逐个注册） */
function globalNames() {
  const names = new Set(['Transition', 'TransitionGroup', 'KeepAlive', 'Teleport', 'Suspense', 'Component', 'RouterView', 'RouterLink', 'ClientOnly'])
  for (const rel of ['src/types/components.d.ts', 'components.d.ts']) {
    if (!fs.existsSync(path.join(W, rel))) {
      continue
    }
    const text = read(rel)
    const start = text.indexOf('interface GlobalComponents')
    if (start < 0) {
      continue
    }
    const stop = text.indexOf('\n  }', start)
    for (const m of text.slice(start, stop > start ? stop : undefined).matchAll(/^\s*([A-Z][\w]*)\s*:/gm)) {
      names.add(m[1])
    }
  }
  try {
    for (const line of sh('grep', ['-rhoE', 'app\\.component\\(\\s*[\'"][A-Za-z-]+[\'"]', 'src']).split('\n')) {
      const m = line.match(/['"]([A-Za-z-]+)['"]$/)
      if (m) {
        names.add(pascal(m[1]))
      }
    }
  }
  catch {
    // src 下没有命名注册时 grep 退出码为 1
  }
  let icons = 0
  try {
    const req = createRequire(path.join(W, 'package.json'))
    const dir = path.dirname(req.resolve('@element-plus/icons-vue/package.json'))
    for (const rel of ['dist/types/components/index.d.ts', 'dist/index.js', 'dist/index.mjs', 'dist/es/index.mjs', 'dist/types/index.d.ts']) {
      const p = path.join(dir, rel)
      if (!fs.existsSync(p)) {
        continue
      }
      const text = fs.readFileSync(p, 'utf8')
      for (const m of text.matchAll(/as\s+([A-Z][\w]*)/g)) {
        names.add(m[1])
      }
      for (const block of text.matchAll(/export\s*\{([^}]*)\}/g)) {
        for (const id of block[1].split(',')) {
          if (/^[A-Za-z_$][\w$]*$/.test(id.trim())) {
            names.add(id.trim())
          }
        }
      }
      break
    }
  }
  catch {
    // 没装图标包就不算图标
  }
  icons = names.size
  return { names, size: icons }
}

/** 本文件里能当组件用的名字：import 进来的（含改名）、本文件 const/let/var 定义的 */
function fileSources(src) {
  const names = new Set()
  const open = /^<template[^>]*>/m.exec(src)
  let script = src
  if (open) {
    script = src.slice(0, open.index) + src.slice(src.lastIndexOf('</template>') + 11)
  }
  script = script.replace(/import\s+type\s+[^;]*?from\s+['"][^'"]+['"]/g, '')
  for (const m of script.matchAll(/import\s+([A-Za-z_$][\w$]*)\s+from\s+['"]/g)) {
    names.add(m[1])
  }
  for (const m of script.matchAll(/import\s+([A-Za-z_$][\w$]*)?\s*,?\s*\{([^}]*)\}\s*from\s+['"]/g)) {
    if (m[1]) {
      names.add(m[1])
    }
    for (const spec of m[2].split(',')) {
      const parts = spec.trim().split(/\s+as\s+/)
      if (parts[0] && !/^type\b/.test(parts[0])) {
        names.add((parts[1] || parts[0]).trim())
      }
    }
  }
  for (const m of script.matchAll(/(?:const|let|var)\s+([A-Z][\w$]*)\s*=/g)) {
    names.add(m[1])
  }
  return names
}

let failed = false
const section = (title, ok) => console.log(`闸门${title}：${ok ? 'PASS' : 'FAIL'}`)

// ① 组件来源
const globals = globalNames()
const allow = new Set(String(opt.allow || '').split(',').map(s => s.trim()).filter(Boolean))
const unresolved = []
for (const file of files) {
  const src = read(file)
  const open = /^<template[^>]*>/m.exec(src)
  if (!open) {
    continue
  }
  const tpl = src.slice(open.index, src.lastIndexOf('</template>'))
  const tplStart = lineCount(src.slice(0, open.index))
  const sources = fileSources(src)
  for (const m of tpl.matchAll(/<([A-Za-z][\w-]*)(?=[\s/>])/g)) {
    const raw = m[1]
    if (!/[A-Z-]/.test(raw)) {
      continue // 全小写且无连字符：原生标签
    }
    const name = pascal(raw)
    if (name.length > 2 && name.startsWith('El')) {
      continue // Element Plus 组件
    }
    if (globals.names.has(name) || sources.has(name) || allow.has(name)) {
      continue
    }
    unresolved.push({ file, line: tplStart + lineCount(tpl.slice(0, m.index)) - 1, name })
  }
}
section('① 组件来源', unresolved.length === 0)
for (const u of unresolved) {
  console.log(`  ${u.file}:${u.line}  <${u.name}> 没有来源（未 import、未在本文件定义、不在全局组件里）`)
}
failed = failed || unresolved.length > 0

// ② 规则清单
const results = []
if (opt.rules) {
  const rows = fs.readFileSync(String(opt.rules), 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))
  for (const row of rows) {
    const parts = row.split(' :: ').map(s => s.trim())
    if (parts.length !== 3) {
      console.error(`规则格式不对（应为「路径 :: 期望 :: 正则」）：${row}`)
      process.exit(2)
    }
    const [file, expect, pattern] = parts
    const spec = /^(>=?|=)(\d+)$/.exec(expect)
    if (!spec) {
      console.error(`期望写法不对（应为 >=N 或 =N）：${row}`)
      process.exit(2)
    }
    let count = 0
    let text = ''
    if (fs.existsSync(path.join(W, file))) {
      text = read(file)
    }
    try {
      count = (text.match(new RegExp(pattern, 'g')) || []).length
    }
    catch (error) {
      console.error(`正则写错：${row}（${error.message}）`)
      process.exit(2)
    }
    const target = Number(spec[2])
    const ok = spec[1] === '>=' ? count >= target : count === target
    results.push({ file, expect, pattern, count, ok })
  }
}
section('② 规则清单', results.every(r => r.ok))
for (const r of results.filter(r => !r.ok)) {
  console.log(`  ${r.file}  期望 ${r.expect}  实际 ${r.count}  /${r.pattern}/`)
}
failed = failed || results.some(r => !r.ok)

// ③ 卫生
const hygiene = []
try {
  sh('git', ['diff', '--check', BASE])
}
catch (error) {
  hygiene.push(`git diff --check 有报告：${String(error.stdout || '').trim().split('\n').slice(0, 5).join('；')}`)
}
let added = ''
try {
  added = sh('git', ['diff', '-U0', BASE, '--', '*.vue', '*.ts', '*.js'])
    .split('\n')
    .filter(l => l.startsWith('+') && !l.startsWith('+++'))
    .join('\n')
}
catch {
  // 取不到改动就当没有新增行
}
for (const m of added.matchAll(/^\+.*\b(?:console\.log\(|debugger\b).*$/gm)) {
  hygiene.push(`新增调试残留：${m[0].slice(1).trim().slice(0, 120)}`)
}
section('③ 卫生', hygiene.length === 0)
for (const h of hygiene) {
  console.log(`  ${h}`)
}
failed = failed || hygiene.length > 0

console.log(`汇总：检查 ${files.length} 个 .vue；全局组件 ${globals.size} 个（含图标）；规则 ${results.length} 条（不过 ${results.filter(r => !r.ok).length} 条）`)
console.log(failed ? '结论：FAIL（闸门不通过，退出码 1）' : '结论：PASS（退出码 0）')
process.exit(failed ? 1 : 0)
