import { promises as fs } from 'node:fs'
import path from 'node:path'

/** 判断 target 是否位于 root 内；allowEqual 控制是否允许两者为同一路径。 */
export function isPathInside(root, target, allowEqual = true) {
  const rel = path.relative(path.resolve(root), path.resolve(target))
  if (rel === '') return allowEqual
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)
}

async function lstatOrNull(target) {
  try {
    return await fs.lstat(target)
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return null
    throw error
  }
}

/**
 * 把用户给的相对目标规范化。只允许核心输出目录内部的普通相对路径，
 * 拒绝绝对路径、盘符、冒号、NUL 以及最终逃出目录的 `..`。
 */
export function normalizeRelativeTarget(input) {
  if (typeof input !== 'string') throw new Error('target 必须是字符串')
  const trimmed = input.trim()
  if (!trimmed) throw new Error('target 不能为空')
  if (trimmed.includes('\0') || trimmed.includes(':')) {
    throw new Error(`target 不能包含冒号或 NUL：${input}`)
  }
  const slashed = trimmed.replaceAll('\\', '/')
  if (slashed.startsWith('/') || /^[A-Za-z]:/.test(slashed)) {
    throw new Error(`target 必须是核心输出目录内的相对路径：${input}`)
  }
  const normalized = path.posix.normalize(slashed)
  if (
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith('../') ||
    path.posix.isAbsolute(normalized)
  ) {
    throw new Error(`target 越出核心输出目录：${input}`)
  }
  return normalized.split('/').join(path.sep)
}

export function defaultTargetName(sourceReal) {
  const base = path.basename(sourceReal)
  if (!base || base === '.' || base === '..') throw new Error(`无法从源路径得出目标文件名：${sourceReal}`)
  return base
}

function validateItems(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) {
    throw new Error('items 必须是包含 1–50 项的数组')
  }
  return items.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`items[${index}] 必须是对象`)
    }
    if (typeof item.source !== 'string' || !item.source.trim()) {
      throw new Error(`items[${index}].source 必须是非空字符串`)
    }
    if (item.target !== undefined && typeof item.target !== 'string') {
      throw new Error(`items[${index}].target 必须是字符串`)
    }
    return {
      source: item.source.trim(),
      target: item.target === undefined ? undefined : normalizeRelativeTarget(item.target),
    }
  })
}

async function validateTree(sourcePath) {
  const stat = await fs.lstat(sourcePath)
  if (stat.isSymbolicLink()) throw new Error(`源路径不能包含符号链接：${sourcePath}`)
  if (stat.isFile()) return
  if (!stat.isDirectory()) throw new Error(`只支持普通文件或目录：${sourcePath}`)
  const names = await fs.readdir(sourcePath)
  for (const name of names) await validateTree(path.join(sourcePath, name))
}

function checkSignal(signal) {
  if (signal?.aborted) {
    const error = new Error('交付已取消')
    error.name = 'AbortError'
    throw error
  }
}

async function copyEntry(sourcePath, destinationPath, state, overwrite, signal) {
  checkSignal(signal)
  const sourceStat = await fs.lstat(sourcePath)
  if (sourceStat.isSymbolicLink()) throw new Error(`源路径不能包含符号链接：${sourcePath}`)
  const existing = await lstatOrNull(destinationPath)

  if (sourceStat.isDirectory()) {
    if (existing) {
      if (existing.isSymbolicLink()) throw new Error(`拒绝写入符号链接目标：${destinationPath}`)
      if (!existing.isDirectory()) throw new Error(`目标已存在同名文件，无法放入目录：${destinationPath}`)
    } else {
      await fs.mkdir(destinationPath, { recursive: true })
    }
    const names = (await fs.readdir(sourcePath)).sort()
    for (const name of names) {
      await copyEntry(path.join(sourcePath, name), path.join(destinationPath, name), state, overwrite, signal)
    }
    return
  }

  if (!sourceStat.isFile()) throw new Error(`只支持普通文件或目录：${sourcePath}`)
  if (existing) {
    if (existing.isSymbolicLink()) throw new Error(`拒绝写入符号链接目标：${destinationPath}`)
    if (!existing.isFile()) throw new Error(`目标已存在同名目录，无法写入文件：${destinationPath}`)
    if (!overwrite) throw new Error(`目标已存在：${destinationPath}；覆盖请设 overwrite:true`)
  }
  await fs.mkdir(path.dirname(destinationPath), { recursive: true })
  await fs.copyFile(sourcePath, destinationPath)
  state.files += 1
  state.bytes += sourceStat.size
}

/**
 * 把一个或多个工作区内的交付物复制到已分配的输出目录。
 * 先全部校验再开始复制，避免部分发布或路径逃逸。
 */
export async function publishItems({ workspaceDir, outputDir, items, overwrite = false, signal }) {
  if (typeof overwrite !== 'boolean') throw new Error('overwrite 必须是布尔值')
  if (typeof workspaceDir !== 'string' || typeof outputDir !== 'string') {
    throw new Error('缺少工作目录或核心输出目录')
  }
  const requested = validateItems(items)
  const workspaceReal = await fs.realpath(workspaceDir)
  const outputReal = await fs.realpath(outputDir)
  const outputStat = await fs.stat(outputReal)
  if (!outputStat.isDirectory()) throw new Error(`核心输出目录不是目录：${outputDir}`)
  const workspaceStat = await fs.stat(workspaceReal)
  if (!workspaceStat.isDirectory()) throw new Error(`工作目录不是目录：${workspaceDir}`)

  const plan = []
  const seen = new Set()
  for (const [index, item] of requested.entries()) {
    checkSignal(signal)
    const requestedSource = path.isAbsolute(item.source)
      ? path.resolve(item.source)
      : path.resolve(workspaceReal, item.source)
    let sourceReal
    try {
      sourceReal = await fs.realpath(requestedSource)
    } catch (error) {
      if (error?.code === 'ENOENT') throw new Error(`源路径不存在：${item.source}`)
      throw error
    }
    if (!isPathInside(workspaceReal, sourceReal, false)) {
      throw new Error(`源路径必须位于当前工作区内：${item.source}`)
    }
    if (isPathInside(outputReal, sourceReal, true)) {
      throw new Error(`源路径不能来自核心输出目录：${item.source}`)
    }
    const sourceStat = await fs.stat(sourceReal)
    if (sourceStat.isDirectory() && isPathInside(sourceReal, outputReal, true)) {
      throw new Error(`不能复制包含核心输出目录的文件夹：${item.source}`)
    }
    const targetRel = item.target ?? defaultTargetName(sourceReal)
    const destination = path.resolve(outputReal, targetRel)
    if (!isPathInside(outputReal, destination, false)) {
      throw new Error(`目标越出核心输出目录：${item.target ?? targetRel}`)
    }
    const key = process.platform === 'win32' ? destination.toLowerCase() : destination
    if (seen.has(key)) throw new Error(`多个交付物指向同一目标：${targetRel}`)
    seen.add(key)

    // 从核心输出目录到目标逐级检查，拒绝借道符号链接。
    let cursor = outputReal
    const segments = targetRel.split(path.sep).filter(Boolean)
    for (const [segmentIndex, segment] of segments.entries()) {
      cursor = path.join(cursor, segment)
      const stat = await lstatOrNull(cursor)
      if (!stat) break
      if (stat.isSymbolicLink()) throw new Error(`拒绝写入符号链接目标：${targetRel}`)
      const isLeaf = segmentIndex === segments.length - 1
      if (!isLeaf && !stat.isDirectory()) {
        throw new Error(`目标路径中的上级不是目录：${targetRel}`)
      }
    }
    const destinationStat = await lstatOrNull(destination)
    if (destinationStat && !overwrite) {
      throw new Error(`目标已存在：${targetRel}；覆盖请设 overwrite:true`)
    }
    if (destinationStat) {
      if (sourceStat.isDirectory() && !destinationStat.isDirectory()) {
        throw new Error(`目标已存在同名文件，无法放入目录：${targetRel}`)
      }
      if (sourceStat.isFile() && !destinationStat.isFile()) {
        throw new Error(`目标已存在同名目录，无法写入文件：${targetRel}`)
      }
    }
    await validateTree(sourceReal)
    plan.push({
      index,
      source: item.source,
      sourceReal,
      sourceStat,
      targetRel,
      destination,
      overwritten: Boolean(destinationStat),
    })
  }

  const results = []
  for (const entry of plan) {
    checkSignal(signal)
    const state = { files: 0, bytes: 0 }
    await copyEntry(entry.sourceReal, entry.destination, state, overwrite, signal)
    results[entry.index] = {
      source: entry.source,
      destination: entry.destination,
      type: entry.sourceStat.isDirectory() ? 'directory' : 'file',
      files: state.files,
      bytes: state.bytes,
      overwritten: entry.overwritten,
    }
  }
  return { folder: outputDir, items: results }
}
