#!/usr/bin/env node
/**
 * Release checks for the dsh-ProjectX Output Folders repository.
 *
 * Usage:
 *   node scripts/verify-release.mjs                  # package + tests
 *   node scripts/verify-release.mjs --skip-tests     # fast metadata checks
 *   node scripts/verify-release.mjs --require-index  # also require index.json
 *   node scripts/verify-release.mjs --help
 *
 * The script is read-only. It does not need network access or a GitHub token.
 */
import { promises as fs } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('用法：node scripts/verify-release.mjs [--skip-tests] [--require-index]')
  process.exit(0)
}
const allowed = new Set(['--skip-tests', '--require-index'])
const unknown = argv.filter((arg) => !allowed.has(arg))
if (unknown.length) {
  console.error(`verify-release: 未知参数 ${unknown.join(', ')}`)
  process.exit(2)
}
const skipTests = argv.includes('--skip-tests')
const requireIndex = argv.includes('--require-index')

const errors = []
const warnings = []
const checks = []
const fail = (message) => errors.push(message)
const warn = (message) => warnings.push(message)
const ok = (message) => checks.push(message)

async function statFile(relative) {
  try {
    return await fs.stat(path.join(root, relative))
  } catch {
    return undefined
  }
}

async function exists(relative) {
  return Boolean(await statFile(relative))
}

async function readJson(relative) {
  return JSON.parse(await fs.readFile(path.join(root, relative), 'utf8'))
}

function isHttpsUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:'
  } catch {
    return false
  }
}

function isSafeRuntimeFile(relative) {
  if (typeof relative !== 'string' || !relative.startsWith('./') || relative.includes('\\')) return false
  return !relative.split('/').some((part) => part === '..' || part === '')
}

const pkg = await readJson('package.json')

// ---------------------------------------------------------------------------
// npm / DSH package manifest
// ---------------------------------------------------------------------------
if (!/^[a-z0-9][a-z0-9._-]*$/.test(pkg.name || '')) fail('package.json name 不是合法的 npm 包名')
if (pkg.name !== 'dsh-projectx-output-folders') fail('package.json name 与公开文档、索引生成器不一致')
if (typeof pkg.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(pkg.version)) fail('package.json version 不是精确 SemVer')
if (pkg.private === true) fail('发布前必须移除 package.json 的 private:true')
if (pkg.license !== 'MIT') fail('package.json license 必须是 MIT')
if (pkg.type !== 'module') fail('package.json type 必须是 module')
if (!Array.isArray(pkg.keywords) || !pkg.keywords.includes('dsh-plugin')) fail('package.json keywords 应包含 dsh-plugin')
if (pkg.scripts?.test !== 'node --test') fail('package.json scripts.test 应保留为 node --test')
if (typeof pkg.scripts?.['verify:release'] !== 'string') fail('package.json 缺少 scripts["verify:release"]')
if (!pkg.peerDependencies?.['@deepseek-ai/schemastery']) fail('缺少 peerDependencies["@deepseek-ai/schemastery"]')
if (!pkg.engines?.dsh) fail('缺少 engines.dsh 兼容范围')
if (pkg.dsh?.bundle?.patch !== './cordis.patch.yml') fail('缺少 dsh.bundle.patch')
if (pkg.dsh?.client?.platform !== 'web') fail('缺少 dsh.client.platform=web')
if (!Array.isArray(pkg.dsh?.client?.inject) || !pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-settings')) fail('dsh.client.inject 缺少 ui-settings（配置表单需要）')
if (!pkg.dsh?.client?.inject?.includes('@deepseek-ai/dsh-client-ui-plugin-manager')) fail('dsh.client.inject 缺少 ui-plugin-manager')
if (pkg.dependencies && Object.values(pkg.dependencies).some((value) => String(value).startsWith('link:'))) fail('dependencies 中不能保留本地 link: 协议')
if (pkg.repository?.url && !isHttpsUrl(pkg.repository.url)) fail('repository.url 必须是 HTTPS 地址')
if (!pkg.repository?.url) warn('package.json 尚未填写 GitHub repository/homepage；创建仓库并首次 push 后补齐（未完成前不建议发 npm）')

for (const name of ['index.js', 'client.js', 'icon.svg', 'cordis.patch.yml', 'README.md', 'LICENSE', 'locale/en.json', 'locale/zh.json']) {
  if (!(await exists(name))) fail(`缺少发布文件 ${name}`)
}
for (const target of ['./index.js', './client.js', './icon.svg', './locale/*.json', './cordis.patch.yml', './package.json']) {
  if (!pkg.exports || !Object.values(pkg.exports).includes(target)) fail(`exports 缺少 ${target}`)
}
for (const target of Object.values(pkg.exports || {})) {
  if (typeof target !== 'string' || !target.startsWith('./') || target.includes('*')) continue
  if (!isSafeRuntimeFile(target)) fail(`exports 路径不安全：${target}`)
  else if (!(await exists(target.slice(2)))) fail(`exports 指向不存在的文件：${target}`)
}
const requiredFiles = ['index.js', 'client.js', 'icon.svg', 'lib', 'locale', 'cordis.patch.yml', 'README.md', 'LICENSE']
if (!Array.isArray(pkg.files)) fail('package.json 缺少 files 白名单')
else {
  for (const entry of requiredFiles) if (!pkg.files.includes(entry)) fail(`files 缺少 ${entry}`)
  for (const entry of pkg.files) if (entry === 'node_modules' || entry === '.env' || entry === '*.local') fail(`files 不应包含 ${entry}`)
}

const patch = await fs.readFile(path.join(root, 'cordis.patch.yml'), 'utf8').catch(() => '')
if (!patch.includes('id: projectx-output-folders')) fail('cordis.patch.yml 缺少插件 id')
if (!patch.includes('name: dsh-projectx-output-folders')) fail('cordis.patch.yml 缺少包名')
if (/^\s*config\s*:/m.test(patch)) fail('cordis.patch.yml 不应写死根目录；默认值必须为空，由用户在插件页配置')
ok('manifest / exports / files / cordis.patch.yml')

// ---------------------------------------------------------------------------
// License, locales, and artwork
// ---------------------------------------------------------------------------
const license = await fs.readFile(path.join(root, 'LICENSE'), 'utf8').catch(() => '')
if (!license.includes('MIT License')) fail('LICENSE 缺少 MIT License 正文')
if (!license.includes('ProjectX Output Folders contributors')) warn('LICENSE 的版权行尚未填写正式作者名')

for (const language of ['en', 'zh']) {
  let locale
  try {
    locale = await readJson(`locale/${language}.json`)
  } catch {
    fail(`locale/${language}.json 不是合法 JSON`)
    continue
  }
  for (const field of ['title', 'description']) {
    if (typeof locale?.meta?.[field] !== 'string' || !locale.meta[field].trim()) fail(`locale/${language}.json 缺少 meta.${field}`)
  }
  if (locale?.meta?.detail && !(await exists(locale.meta.detail.replace(/^\.\//, '')))) fail(`locale/${language}.json 的 meta.detail 指向不存在的文件`)
}

const icon = await fs.readFile(path.join(root, 'icon.svg')).catch(() => Buffer.alloc(0))
if (icon.length > 256 * 1024) fail('icon.svg 超过插件清单 256 KiB 上限')
if (!icon.includes(Buffer.from('<svg')) || !icon.includes(Buffer.from('xmlns="http://www.w3.org/2000/svg"'))) fail('icon.svg 缺少 SVG 命名空间')
if (icon.toString('utf8').includes('data:image/svg+xml;base64,')) fail('icon.svg 不应内嵌索引图标')
if (icon.length + Math.ceil(icon.length / 3) * 4 > 32 * 1024) fail('icon.svg base64 后可能超过市场索引 32 KiB 上限')
ok('LICENSE / locale / icon')

// ---------------------------------------------------------------------------
// Static syntax checks
// ---------------------------------------------------------------------------
const nodeEnv = process.versions.electron ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env
for (const file of ['index.js', 'client.js', 'lib/naming.js', 'lib/publish.js', 'scripts/build-index.mjs', 'scripts/verify-release.mjs']) {
  const result = spawnSync(process.execPath, ['--check', file], { cwd: root, env: nodeEnv, encoding: 'utf8' })
  if (result.status !== 0) fail(`语法检查失败 ${file}：${(result.stderr || result.stdout || '').trim()}`)
}
ok('JavaScript 语法检查')

// ---------------------------------------------------------------------------
// Self-hosted plugin-market index (generated after the code commit exists)
// ---------------------------------------------------------------------------
let index
try {
  index = await readJson('index.json')
  ok('index.json 已存在')
} catch {
  if (requireIndex) fail('缺少 index.json；请先提交并推送代码，再运行 node scripts/build-index.mjs --repo https://github.com/OWNER/REPO --commit <40位提交哈希>')
  else warn('index.json 尚未生成（仓库还没有 GitHub 远端/首次提交）；发布索引时运行 npm run build:index')
}

if (index) {
  if (index.format !== 1) fail('index.json format 必须是 1')
  if (!index.title?.en || !index.title?.zh) fail('index.json title 需要 en 和 zh')
  if (!Array.isArray(index.plugins) || index.plugins.length === 0) fail('index.json plugins 为空')
  const entry = index.plugins?.find((item) => item.name === pkg.name)
  if (!entry) fail(`index.json 未列出 ${pkg.name}`)
  else {
    if (entry.icon && !(entry.icon.startsWith('data:image/svg+xml;base64,') || isHttpsUrl(entry.icon))) fail('索引条目 icon 必须是内联 SVG 或绝对 HTTPS URL')
    if (entry.icon?.startsWith('data:image/svg+xml;base64,')) {
      const encoded = entry.icon.slice('data:image/svg+xml;base64,'.length)
      if (Buffer.from(encoded, 'base64').length > 32 * 1024) fail('index.json 内联 icon 超过 32 KiB')
    }
    if (!isHttpsUrl(entry.homepage)) fail('index.json 条目 homepage 必须是 HTTPS')
    if (!isHttpsUrl(entry.repository?.url)) fail('index.json 条目 repository.url 必须是 HTTPS')
    if (!Array.isArray(entry.versions) || entry.versions.length === 0) fail('index.json 条目没有版本')
    const version = entry.versions?.find((item) => item.version === pkg.version)
    if (!version) fail(`index.json 不含当前版本 ${pkg.version}`)
    else {
      if (!Number.isSafeInteger(version.publishTimestamp) || version.publishTimestamp < 0) fail('index.json 版本缺少合法 publishTimestamp')
      if (version.source?.type !== 'git') fail('index.json 版本的 source.type 必须是 git')
      if (!isHttpsUrl(version.source?.url) || !version.source.url.endsWith('.git')) fail('index.json Git source.url 必须是 HTTPS 且以 .git 结尾')
      if (!/^[0-9a-f]{40}$/.test(version.source?.commit || '')) fail('index.json Git commit 必须是 40 位小写哈希')
      if (version.engines?.dsh !== pkg.engines?.dsh) warn('index.json 的 engines.dsh 与当前 package.json 不同（可能是较旧但兼容的版本）')
    }
    const indexRepo = String(entry.homepage || '').replace(/\.git$/, '').replace(/\/$/, '')
    if (pkg.repository?.url && indexRepo !== pkg.repository.url.replace(/\/$/, '')) warn('package.json repository.url 与 index.json homepage 不一致')
  }
}

// ---------------------------------------------------------------------------
// Unit tests
// ---------------------------------------------------------------------------
if (!skipTests) {
  const result = spawnSync(process.execPath, ['--test'], { cwd: root, env: nodeEnv, stdio: 'inherit' })
  if (result.status !== 0) fail(`node --test 失败（退出码 ${result.status}）`)
  else ok('node --test')
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
for (const line of checks) console.log(`  ✓ ${line}`)
for (const line of warnings) console.warn(`  ! ${line}`)
for (const line of errors) console.error(`  ✗ ${line}`)
if (errors.length) {
  console.error(`\n发布校验失败：${errors.length} 个错误，${warnings.length} 个提醒。`)
  process.exit(1)
}
console.log(`\n发布校验通过：${pkg.name}@${pkg.version}（${warnings.length} 个提醒）。`)
