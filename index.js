import { promises as fs } from 'node:fs'
import path from 'node:path'
import z from '@deepseek-ai/schemastery'
import { PROJECT_PATTERN, dateStamp, projectFolderName, nextSequence } from './lib/naming.js'
import { publishItems } from './lib/publish.js'

export const name = 'projectx-output-folders'
export const inject = ['systemPrompt', 'storageDomain', 'workingDirectory', 'tools']

export const Config = z.object({
  root: z.string()
    .default('')
    .description('核心输出文件夹的根目录。留空时不会创建任何文件夹；请填写绝对路径，例如 E:\\AI work。')
    .volatile(),
})

const TABLE = 'sessions'
const CONTEXT_NAME = 'projectx-output-folders:folder'
const DOMAIN_SPEC = {
  name: 'date_project_output',
  version: 1,
  tables: {
    sessions: { valueSchema: { parse: validateRecord } },
  },
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

const SETTLED_EVENT_TYPES = new Set([
  'turn/end',
  'step/start',
  'step/end',
  'user/message',
  'assistant/message',
  'tool/call',
  'tool/result',
  'system/message',
  'assistant/attempt',
  'request/header',
])

async function isUnusedFirstTurn(session) {
  if (!session || typeof session.readEvents !== 'function') return false
  let events
  try {
    events = await session.readEvents()
  } catch {
    return false
  }
  if (!Array.isArray(events)) return false
  let starts = 0
  for (const event of events) {
    const type = event?.type
    if (type === 'turn/start') {
      starts += 1
      if (starts > 1 || event.data?.turn !== 1) return false
      continue
    }
    if (SETTLED_EVENT_TYPES.has(type)) return false
  }
  return starts === 1
}

function validateRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('projectx-output-folders 会话记录不是对象')
  }
  if (raw.state === 'pending') {
    if (raw.createdAt !== undefined && typeof raw.createdAt !== 'string') {
      throw new Error('projectx-output-folders pending 记录的 createdAt 无效')
    }
    return raw.createdAt === undefined ? { state: 'pending' } : { state: 'pending', createdAt: raw.createdAt }
  }
  if (raw.state === 'assigned') {
    if (typeof raw.folderName !== 'string' || !PROJECT_PATTERN.test(raw.folderName)) {
      throw new Error('projectx-output-folders 已分配记录的 folderName 无效')
    }
    if (typeof raw.path !== 'string' || !path.isAbsolute(raw.path)) {
      throw new Error('projectx-output-folders 已分配记录的 path 必须是绝对路径')
    }
    if (path.basename(raw.path) !== raw.folderName) {
      throw new Error('projectx-output-folders 已分配记录的目录名与路径不一致')
    }
    if (raw.createdAt !== undefined && typeof raw.createdAt !== 'string') {
      throw new Error('projectx-output-folders 已分配记录的 createdAt 无效')
    }
    if (raw.allocatedAt !== undefined && typeof raw.allocatedAt !== 'string') {
      throw new Error('projectx-output-folders 已分配记录的 allocatedAt 无效')
    }
    return raw
  }
  throw new Error('projectx-output-folders 会话记录缺少有效的 state')
}

function folderContext(folderPath) {
  const folder = path.resolve(folderPath)
  return [
    '## 核心输出目录（projectx-output-folders）',
    `本会话的核心输出目录是：${folder}`,
    '- 最终交付物（成品报告、文档、代码成品、图片、数据等）只保存到这个目录；对话回复、脚本、依赖、测试文件、草稿和中间文件留在原工作目录，不要切换工作目录。',
    '- 纯文本成品可以用文件读写工具直接写入上述目录。脚本或二进制成品先生成在工作区，再用 deliver_output 工具发布，例如：{"items":[{"source":"outputs/report.docx","target":"report.docx"}],"overwrite":false}；target 省略时沿用源文件名。',
    '- 不要用终端、PowerShell 或 Python 直接往核心输出目录写文件（Windows 沙箱不授予这些进程写权限），也不要重新创建该目录。',
    '- deliver_output 默认拒绝覆盖已有目标；更新成品请显式传 overwrite:true。发布后用文件工具确认输出目录里已有成品，并在最终答复列出实际文件的绝对路径。',
  ].join('\n')
}

function failedContext(reason) {
  return [
    '## 核心输出目录（不可用）',
    `projectx-output-folders 未能初始化本会话的核心输出目录：${reason}`,
    '不要声称已把交付物写入核心输出目录；请在最终答复中说明这个情况。原工作目录仍可正常使用。',
  ].join('\n')
}

const RESULT_ITEM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['source', 'destination', 'type', 'files', 'bytes', 'overwritten'],
  properties: {
    source: { type: 'string' },
    destination: { type: 'string' },
    type: { type: 'string', enum: ['file', 'directory'] },
    files: { type: 'integer' },
    bytes: { type: 'integer' },
    overwritten: { type: 'boolean' },
  },
}

const DELIVER_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['folder', 'items'],
  properties: {
    folder: { type: 'string' },
    items: { type: 'array', items: RESULT_ITEM_SCHEMA },
  },
}

function formatDelivery(value) {
  const lines = [`已交付 ${value.items.length} 项到核心输出目录：${value.folder}`]
  for (const item of value.items) {
    const size = item.type === 'directory'
      ? `${item.files} 个文件，${item.bytes} 字节`
      : `${item.bytes} 字节`
    lines.push(`- ${item.overwritten ? '已覆盖' : '已复制'} ${item.source} → ${item.destination}（${size}）`)
  }
  return lines.join('\n')
}

const DELIVER_OUTPUT_TOOL = {
  name: 'deliver_output',
  description: '把当前工作区中的一个或多个最终交付物（文件或目录）复制到本会话的核心输出目录（插件所配置根目录下的 YYYYMMDDprojectX）。对话、脚本、测试和中间文件不要发布。默认不覆盖已有目标；发布前会校验全部路径。',
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: ['items'],
    properties: {
      items: {
        type: 'array',
        minItems: 1,
        maxItems: 50,
        description: '要发布的成品列表。source 相对当前工作区，或为该工作区内的绝对路径。',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['source'],
          properties: {
            source: { type: 'string', minLength: 1, description: '工作区内的成品文件或目录；不允许符号链接。' },
            target: { type: 'string', minLength: 1, description: '可选，核心输出目录内的相对目标路径；省略则使用源名称。' },
          },
        },
      },
      overwrite: {
        type: 'boolean',
        default: false,
        description: '是否允许覆盖已存在的同名成品。',
      },
    },
  },
  output: {
    schema: DELIVER_OUTPUT_SCHEMA,
    render: (_args, value) => [{ type: 'text', text: formatDelivery(value) }],
  },
}

function configuredRoot(config) {
  const field = config?.root
  const raw = typeof field === 'string' ? field : field?.get?.()
  return typeof raw === 'string' ? raw.trim() : ''
}

export function apply(ctx, config = {}) {
  const logger = ctx.logger

  function report(level, message, error) {
    const line = `[projectx-output-folders] ${message}${error === undefined ? '' : `：${errorMessage(error)}`}`
    try {
      const write = logger?.[level] ?? logger?.info
      if (typeof write === 'function') write.call(logger, line)
      else console.error(line)
    } catch {
      // 日志失败不能影响对话本身。
    }
  }

  const opening = ctx.storageDomain.open(DOMAIN_SPEC)
  const ready = opening.then(
    (domain) => domain,
    (error) => {
      report('error', '打开会话存储域失败', error)
      return undefined
    },
  )
  ctx.effect(
    () => () => {
      return opening
        .then((domain) => domain.close())
        .catch((error) => {
          report('warn', '关闭会话存储域失败', error)
        })
    },
    'projectx-output-folders.storage',
  )

  async function getTable() {
    const domain = await ready
    if (!domain) throw new Error('projectx-output-folders 的会话存储不可用')
    return domain.table(TABLE)
  }

  const cache = new Map()
  const failures = new Map()
  const inflight = new Map()
  const registrations = new Map()
  let allocationTail = Promise.resolve()

  function withAllocationLock(task) {
    const run = allocationTail.then(task, task)
    allocationTail = run.then(() => undefined, () => undefined)
    return run
  }

  function rememberSequence(maximum, date, candidate, root) {
    if (!candidate || typeof candidate !== 'object') return maximum
    if (candidate.state !== 'assigned') return maximum
    if (typeof candidate.path !== 'string') return maximum
    if (path.resolve(path.dirname(path.resolve(candidate.path))).toLowerCase() !== root.toLowerCase()) return maximum
    const match = typeof candidate.folderName === 'string' ? PROJECT_PATTERN.exec(candidate.folderName) : null
    if (!match || match[1] !== date) return maximum
    const sequence = Number.parseInt(match[2], 10)
    return Number.isSafeInteger(sequence) && sequence > maximum ? sequence : maximum
  }

  async function allocateFolder(when) {
    return withAllocationLock(async () => {
      const rawRoot = configuredRoot(config)
      if (!rawRoot) {
        throw new Error('尚未配置核心输出文件夹的根目录。请打开「插件」→「dsh-ProjectX 日期输出夹」，填写根目录（例如 E:\\AI work）后再发送消息。')
      }
      if (!path.isAbsolute(rawRoot)) {
        throw new Error('核心输出文件夹的根目录必须是绝对路径，例如 E:\\AI work。请在插件设置中修改。')
      }
      const root = path.resolve(rawRoot)
      const date = dateStamp(when)
      await fs.mkdir(root, { recursive: true })
      const directoryEntries = await fs.readdir(root, { withFileTypes: true })
      let maximum = nextSequence(directoryEntries.map((entry) => entry.name), when) - 1

      const table = await getTable()
      if (typeof table.entries === 'function') {
        try {
          for (const entry of table.entries()) {
            const record = Array.isArray(entry) ? entry[1] : entry?.value
            maximum = rememberSequence(maximum, date, record, root)
          }
        } catch (error) {
          report('warn', '读取已分配序号失败，仅使用目录扫描结果', error)
        }
      }
      for (const assignment of cache.values()) maximum = rememberSequence(maximum, date, assignment, root)

      for (;;) {
        const sequence = maximum + 1
        const folderName = projectFolderName(when, sequence)
        const folderPath = path.join(root, folderName)
        try {
          await fs.mkdir(folderPath)
          return { folderName, path: folderPath }
        } catch (error) {
          if (error?.code === 'EEXIST') {
            maximum = sequence
            continue
          }
          throw error
        }
      }
    })
  }

  async function ensureOutputFolder(assignment) {
    const folder = assignment.path
    try {
      let before
      try {
        before = await fs.lstat(folder)
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error
      }
      if (before) {
        if (before.isSymbolicLink()) throw new Error('该路径是符号链接')
        if (!before.isDirectory()) throw new Error('同名路径不是目录')
      } else {
        await fs.mkdir(folder, { recursive: true })
      }
      const after = await fs.lstat(folder)
      if (after.isSymbolicLink() || !after.isDirectory()) throw new Error('该路径不是普通目录')
    } catch (error) {
      throw new Error(`无法创建或访问核心输出目录 ${folder}：${errorMessage(error)}`)
    }
  }

  function registerWritableRoot(session, folderPath) {
    const existing = registrations.get(session.id)
    if (existing?.path === folderPath) return
    const policy = typeof ctx.get === 'function' ? ctx.get('sandboxPolicy') : undefined
    if (!policy || typeof policy.registerWritableRoot !== 'function') return
    try {
      const dispose = policy.registerWritableRoot(session, folderPath)
      if (existing) {
        try {
          existing.dispose()
        } catch {
          // 旧注册已失效时忽略。
        }
        registrations.delete(session.id)
      }
      if (typeof dispose === 'function') registrations.set(session.id, { path: folderPath, dispose })
    } catch (error) {
      report('warn', `无法把核心输出目录登记为可写根目录（${folderPath}）`, error)
    }
  }

  ctx.effect(
    () => () => {
      for (const registration of registrations.values()) {
        try {
          registration.dispose()
        } catch {
          // 插件卸载阶段忽略释放异常。
        }
      }
      registrations.clear()
    },
    'projectx-output-folders.writable-roots',
  )

  async function prepareSession(agent) {
    const session = agent?.session
    const sessionId = session?.id
    if (!sessionId) return undefined
    if (session.header?.origin !== undefined) return undefined
    const pending = inflight.get(sessionId)
    if (pending) return pending

    const job = (async () => {
      const table = await getTable()
      const raw = table.get(sessionId)
      let record = raw === undefined ? undefined : validateRecord(raw)
      if (!record) {
        // 插件安装前已经创建、但从未发过消息的空白会话不会再次触发
        // agent/created。这类会话在第一条消息开始组装时，日志里恰好只有
        // 这一轮的 turn/start 以及会话初始化事件。只接纳这种会话；
        // 有历史的旧会话、子代理、旁支和回溯都不会被误分配。
        if (!(await isUnusedFirstTurn(session))) return undefined
        record = { state: 'pending', createdAt: new Date().toISOString() }
        await table.put(sessionId, record)
      }

      let assignment = cache.get(sessionId)
      if (!assignment) {
        if (record.state === 'assigned') {
          assignment = { folderName: record.folderName, path: record.path, state: 'assigned' }
        } else {
          const created = record.createdAt ? new Date(record.createdAt) : new Date()
          const when = Number.isNaN(created.getTime()) ? new Date() : created
          assignment = { ...(await allocateFolder(when)), state: 'assigned' }
          try {
            await table.put(sessionId, {
              state: 'assigned',
              folderName: assignment.folderName,
              path: assignment.path,
              ...(record.createdAt === undefined ? {} : { createdAt: record.createdAt }),
              allocatedAt: new Date().toISOString(),
            })
          } catch (error) {
            try {
              await fs.rmdir(assignment.path)
            } catch {
              // 新目录若已非空则不删除。
            }
            throw error
          }
        }
        cache.set(sessionId, assignment)
      }

      await ensureOutputFolder(assignment)
      registerWritableRoot(session, assignment.path)
      failures.delete(sessionId)
      return assignment
    })()
      .catch((error) => {
        report('error', `准备核心输出目录失败（session=${sessionId}）`, error)
        failures.set(sessionId, errorMessage(error))
        return undefined
      })
      .finally(() => {
        inflight.delete(sessionId)
      })
    inflight.set(sessionId, job)
    return job
  }

  function sessionContext(agent) {
    const sessionId = agent?.session?.id
    if (!sessionId) return ''
    try {
      const assignment = cache.get(sessionId)
      if (assignment) return folderContext(assignment.path)
      if (failures.has(sessionId)) return failedContext(failures.get(sessionId))
      return ''
    } catch (error) {
      return failedContext(errorMessage(error))
    }
  }

  ctx.systemPrompt.context({
    name: CONTEXT_NAME,
    order: ctx.systemPrompt.getContextOrder('WORKING_DIRECTORY') + 1,
    required: true,
    interpolate: false,
    text: ({ agent }) => sessionContext(agent),
  })

  ctx.on('agent/created', async ({ agent, source }) => {
    let sessionId
    try {
      if (source !== 'startup') return
      const session = agent?.session
      sessionId = session?.id
      if (!sessionId || session.header?.origin !== undefined) return
      const table = await getTable()
      if (table.get(sessionId) !== undefined) return
      await table.put(sessionId, { state: 'pending', createdAt: new Date().toISOString() })
    } catch (error) {
      report('error', `登记新会话失败${sessionId ? `（session=${sessionId}）` : ''}`, error)
      if (sessionId) failures.set(sessionId, `登记新会话失败：${errorMessage(error)}`)
    }
  })

  ctx.on(
    'system-prompt/assemble',
    async (_assembly, context, next) => {
      const agent = context?.agent
      if (agent?.session?.id && !context.signal?.aborted && agent.session.header?.origin === undefined) {
        await prepareSession(agent)
      }
      return next()
    },
    { prepend: true },
  )

  ctx.tools.register({
    ...DELIVER_OUTPUT_TOOL,
    async execute(args, exec) {
      const agent = exec?.agent
      const session = agent?.session
      if (!session?.id) throw new Error('deliver_output 只能在带会话上下文的普通对话中调用')
      const assignment = await prepareSession(agent)
      if (!assignment) {
        const reason = failures.get(session.id)
        throw new Error(reason
          ? `核心输出目录不可用：${reason}`
          : '当前会话没有核心输出目录；只有新创建的普通顶层会话才有，子代理、旁支或插件安装前的旧会话不能发布。')
      }
      if (exec.signal?.aborted) {
        const error = new Error('交付已取消')
        error.name = 'AbortError'
        throw error
      }
      if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('deliver_output 参数必须是对象')
      if (args.overwrite !== undefined && typeof args.overwrite !== 'boolean') {
        throw new Error('overwrite 必须是布尔值')
      }
      let workspaceDir
      try {
        workspaceDir = ctx.workingDirectory.get(session)
      } catch {
        workspaceDir = undefined
      }
      if (typeof workspaceDir !== 'string' || !workspaceDir) workspaceDir = session.header?.cwd
      if (typeof workspaceDir !== 'string' || !workspaceDir) throw new Error('无法确定当前会话的工作目录')
      try {
        return await publishItems({
          workspaceDir,
          outputDir: assignment.path,
          items: args.items,
          overwrite: args.overwrite === true,
          signal: exec.signal,
        })
      } catch (error) {
        if (error?.name === 'AbortError') throw error
        throw new Error(`发布到核心输出目录失败：${errorMessage(error)}`)
      }
    },
  })
}
