#!/usr/bin/env node
/**
 * Build a DSH plugin-index format 1 document for this repository.
 *
 * The index pins one immutable Git commit. Run this after the code commit is
 * pushed, then commit the generated index.json and push it. The index may point
 * at an older code commit; it does not need to point at the commit that adds
 * index.json itself.
 *
 * Usage:
 *   node scripts/build-index.mjs --repo https://github.com/OWNER/REPO --commit <40-hex-sha>
 *   GITHUB_REPOSITORY=OWNER/REPO GITHUB_SHA=<40-hex-sha> node scripts/build-index.mjs
 *
 * Optional: --published <unix-seconds>  (defaults to SOURCE_DATE_EPOCH or now)
 *           --out <path>                (defaults to ./index.json)
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'))

function usage(message) {
  if (message) console.error(`build-index: ${message}`)
  console.error('用法：node scripts/build-index.mjs --repo <https://github.com/OWNER/REPO> --commit <40位小写提交哈希> [--published <Unix秒>] [--out <路径>]')
  console.error('也可用环境变量 GITHUB_REPOSITORY=OWNER/REPO 和 GITHUB_SHA（适合 GitHub Actions）。')
  process.exit(message ? 2 : 0)
}

const args = process.argv.slice(2)
const options = {}
for (let i = 0; i < args.length; i += 1) {
  const name = args[i]
  if (name === '--help' || name === '-h') usage()
  if (!['--repo', '--commit', '--published', '--out'].includes(name)) usage(`未知参数 ${name}`)
  const value = args[i + 1]
  if (value === undefined || value.startsWith('--')) usage(`${name} 缺少值`)
  options[name.slice(2)] = value
  i += 1
}

// Accept a full repo URL or the OWNER/REPO form GitHub Actions provides.
let repoInput = options.repo || process.env.GITHUB_REPOSITORY || ''
if (repoInput && !repoInput.includes('://')) repoInput = `https://github.com/${repoInput}`
if (!repoInput) usage('缺少 --repo（或 GITHUB_REPOSITORY）')

let repoUrl
try {
  repoUrl = new URL(repoInput)
} catch {
  usage('--repo 必须是绝对 HTTPS Git 仓库 URL，例如 https://github.com/OWNER/REPO')
}
if (repoUrl.protocol !== 'https:' || repoUrl.username || repoUrl.password || repoUrl.search || repoUrl.hash) {
  usage('--repo 必须是干净的 HTTPS 地址（无凭据、查询串或片段）')
}
if (repoUrl.hostname !== 'github.com') usage('目前只支持 https://github.com/OWNER/REPO 形式的仓库地址')
const parts = repoUrl.pathname.split('/').filter(Boolean)
if (parts.length !== 2 || parts[1].endsWith('.git') && parts[1].length <= 4) usage('--repo 必须指向仓库根目录，例如 https://github.com/OWNER/REPO')
const owner = parts[0]
const repoName = parts[1].endsWith('.git') ? parts[1].slice(0, -4) : parts[1]
if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repoName)) usage('仓库地址中的 owner/repo 含不支持的字符')
const repositoryUrl = `https://github.com/${owner}/${repoName}`
const gitUrl = repositoryUrl + '.git'

let commit = (options.commit || process.env.GITHUB_SHA || '').trim().toLowerCase()
if (!/^[0-9a-f]{40}$/.test(commit)) usage('--commit（或 GITHUB_SHA）必须是 40 位十六进制 Git 提交哈希；请先提交代码并 push。')

let published
if (options.published !== undefined) published = Number(options.published)
else if (process.env.SOURCE_DATE_EPOCH) published = Number(process.env.SOURCE_DATE_EPOCH)
else published = Math.floor(Date.now() / 1000)
if (!Number.isInteger(published) || published < 0 || published >= 1e11) usage('--published 必须是非负整数 Unix 秒时间戳')

if (typeof pkg.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(pkg.version)) {
  throw new Error('package.json 的 version 不是精确 SemVer')
}
if (pkg.name !== 'dsh-projectx-output-folders') throw new Error('package.json 的 name 已变更，请同步更新 scripts/build-index.mjs')
if (pkg.dsh?.bundle?.patch !== './cordis.patch.yml') throw new Error('package.json 缺少 dsh.bundle.patch 声明')

const icon = await fs.readFile(path.join(root, 'icon.svg'))
const iconData = `data:image/svg+xml;base64,${icon.toString('base64')}`
const decodedBytes = Math.floor(iconData.split(',')[1].length / 4) * 3 - (iconData.endsWith('==') ? 2 : iconData.endsWith('=') ? 1 : 0)
if (decodedBytes > 32 * 1024) throw new Error('icon.svg 超过市场索引内联图标 32 KiB 上限')

const en = {
  title: 'dsh-ProjectX Output Folders',
  description: 'Gives each new conversation its own dated projectX folder for finished files, while history, scripts and tests stay in the original workspace.',
}
const zh = {
  title: 'dsh-ProjectX 日期输出夹',
  description: '每个新对话有自己的日期+projectX 成品目录，对话记录、脚本和测试仍留在原工作区。',
}

const index = {
  format: 1,
  title: { en: 'dsh-ProjectX Output Folders', zh: 'dsh-ProjectX 日期输出夹' },
  description: {
    en: 'Self-hosted plugin index for dsh-ProjectX Output Folders.',
    zh: 'dsh-ProjectX 日期输出夹的自建插件索引。',
  },
  metadata: {
    categories: {
      productivity: { title: { en: 'Productivity', zh: '效率' } },
    },
    labels: {
      windows: { title: { en: 'Windows', zh: 'Windows' } },
      'output-folders': { title: { en: 'Output folders', zh: '输出文件夹' } },
    },
  },
  plugins: [
    {
      name: pkg.name,
      title: { en: en.title, zh: zh.title },
      description: { en: en.description, zh: zh.description },
      icon: iconData,
      author: 'ProjectX contributors',
      homepage: repositoryUrl,
      repository: { url: repositoryUrl },
      metadata: {
        category: 'productivity',
        keywords: ['dsh-plugin', 'output-folders', 'project-folders', 'deliverables', 'windows'],
        labels: ['windows', 'output-folders'],
      },
      versions: [
        {
          version: pkg.version,
          publishTimestamp: published,
          source: { type: 'git', url: gitUrl, commit },
          engines: pkg.engines?.dsh ? { dsh: pkg.engines.dsh } : {},
        },
      ],
    },
  ],
}

const out = path.resolve(root, options.out || 'index.json')

// SemVer 2.0 precedence, enough for sorting the versions this project writes.
function parseSemver(value) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(value)
  if (!match) return undefined
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ? match[4].split('.') : [],
  }
}

function comparePrerelease(left, right) {
  if (!left.length && !right.length) return 0
  if (!left.length) return 1
  if (!right.length) return -1
  const length = Math.max(left.length, right.length)
  for (let i = 0; i < length; i += 1) {
    if (left[i] === undefined) return -1
    if (right[i] === undefined) return 1
    if (left[i] === right[i]) continue
    const leftNumeric = /^\d+$/.test(left[i])
    const rightNumeric = /^\d+$/.test(right[i])
    if (leftNumeric && rightNumeric) return Number(left[i]) < Number(right[i]) ? -1 : 1
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1
    return left[i] < right[i] ? -1 : 1
  }
  return 0
}

function compareSemver(left, right) {
  const a = parseSemver(left)
  const b = parseSemver(right)
  if (!a || !b) throw new Error(`index.json 存在不是 SemVer 的版本号：${!a ? left : right}`)
  for (let i = 0; i < 3; i += 1) {
    if (a.core[i] !== b.core[i]) return a.core[i] < b.core[i] ? -1 : 1
  }
  return comparePrerelease(a.prerelease, b.prerelease)
}

// A later release usually regenerates this file from the new code commit.
// Keep older entries when they came from the same Git repository, so DSH can
// still install a pinned older version. Re-running for the same version only
// refreshes that version's commit and timestamp.
let previous
try {
  previous = JSON.parse(await fs.readFile(out, 'utf8'))
} catch (error) {
  if (error.code !== 'ENOENT') {
    throw new Error(`无法读取已有的 ${path.relative(root, out)}：${error.message}`)
  }
}
if (previous) {
  if (previous.format !== 1) throw new Error('已有 index.json 的 format 不是 1，拒绝混合写入')
  const oldEntry = previous.plugins?.find((plugin) => plugin.name === pkg.name)
  const olderVersions = (oldEntry?.versions || []).filter((version) => (
    version.version !== pkg.version
      && version.source?.type === 'git'
      && version.source?.url === gitUrl
  ))
  index.plugins[0].versions = [...olderVersions, index.plugins[0].versions[0]]
}
index.plugins[0].versions.sort((a, b) => compareSemver(b.version, a.version))

await fs.mkdir(path.dirname(out), { recursive: true })
await fs.writeFile(out, JSON.stringify(index, null, 2) + '\n', 'utf8')
console.log(`已生成 ${path.relative(root, out)}（${pkg.name}@${pkg.version}，提交 ${commit}）`)
console.log(`自建索引源（在 DSH「插件 → 发现 → 管理索引源」中添加）：${repositoryUrl}`)
console.log('提示：先推送代码提交，再将本次生成的索引文件单独提交并推送。')
