import path from 'node:path'

export const PROJECT_PATTERN = /^(\d{8})project(\d+)$/

/** 本地时区的 YYYYMMDD；目录名使用创建会话当天的日期。 */
export function dateStamp(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) throw new TypeError('无效的日期')
  const year = String(d.getFullYear()).padStart(4, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}${month}${day}`
}

export function projectFolderName(date, sequence) {
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new RangeError('projectX 的 X 必须是从 1 开始的正整数')
  }
  return `${dateStamp(date)}project${sequence}`
}

/** 给定目录名列表与日期，返回下一个未使用的当日顺序号。 */
export function nextSequence(names, date = new Date()) {
  const stamp = dateStamp(date)
  let max = 0
  for (const name of names) {
    if (typeof name !== 'string') continue
    const match = PROJECT_PATTERN.exec(path.basename(name))
    if (!match || match[1] !== stamp) continue
    const sequence = Number.parseInt(match[2], 10)
    if (Number.isSafeInteger(sequence) && sequence > max) max = sequence
  }
  return max + 1
}
