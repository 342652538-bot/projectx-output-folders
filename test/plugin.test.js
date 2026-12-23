import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply, name, inject, Config } from '../index.js'
import { dateStamp } from '../lib/naming.js'

class MemoryTable {
  constructor(initial = new Map()) {
    this.map = initial
  }
  get(key) {
    return this.map.get(key)
  }
  async put(key, value) {
    this.map.set(key, structuredClone(value))
  }
  entries() {
    return [...this.map.entries()]
  }
}

function makeHarness({ root, config, store = new Map() }) {
  const listeners = new Map()
  const effects = []
  const tools = new Map()
  const registrations = []
  const released = []
  const logs = []
  const table = new MemoryTable(store)
  let contextDef
  let closeCount = 0
  let openCount = 0

  const policy = {
    registerWritableRoot(session, directory) {
      registrations.push({ sessionId: session.id, directory })
      return () => released.push(directory)
    },
  }
  const ctx = {
    logger: {
      info: (...args) => logs.push(['info', ...args]),
      warn: (...args) => logs.push(['warn', ...args]),
      error: (...args) => logs.push(['error', ...args]),
      debug: (...args) => logs.push(['debug', ...args]),
    },
    storageDomain: {
      async open(spec) {
        openCount += 1
        assert.equal(spec.name, 'date_project_output')
        assert.deepEqual(Object.keys(spec.tables), ['sessions'])
        return {
          table(tableName) {
            assert.equal(tableName, 'sessions')
            return table
          },
          async close() {
            closeCount += 1
          },
        }
      },
    },
    effect(factory) {
      const dispose = factory()
      if (typeof dispose === 'function') effects.push(dispose)
      return () => {}
    },
    systemPrompt: {
      getContextOrder(orderName) {
        assert.equal(orderName, 'WORKING_DIRECTORY')
        return 100
      },
      context(def) {
        contextDef = def
        return () => {}
      },
    },
    workingDirectory: {
      get(session) {
        return session.cwd
      },
    },
    tools: {
      register(tool) {
        tools.set(tool.name, tool)
        return () => {}
      },
    },
    get(service) {
      return service === 'sandboxPolicy' ? policy : undefined
    },
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(listener)
      return () => {}
    },
  }

  apply(ctx, config ?? { root })

  async function dispose() {
    for (const effect of effects.splice(0)) await effect()
  }
  async function emitCreated(agent, source = 'startup') {
    for (const listener of listeners.get('agent/created') ?? []) await listener({ agent, source })
  }
  async function assemble(agent, signal = new AbortController().signal) {
    const assembly = { sections: [] }
    const next = async () => assembly
    let result = assembly
    for (const listener of listeners.get('system-prompt/assemble') ?? []) {
      result = await listener(assembly, { agent, signal }, next)
    }
    return { assembly: result, text: contextDef.text({ agent }), contextDef }
  }

  return {
    ctx,
    table,
    store,
    logs,
    effects,
    tools,
    registrations,
    released,
    contextDef: () => contextDef,
    dispose,
    emitCreated,
    assemble,
    get closeCount() {
      return closeCount
    },
    get openCount() {
      return openCount
    },
  }
}

function makeAgent(cwd, id, origin) {
  const header = { id, cwd, isSeeded: true, ...(origin === undefined ? {} : { origin }) }
  return { id, session: { id, cwd, header } }
}

function withEvents(agent, events) {
  agent.session.readEvents = async () => events
  return agent
}

async function makeRoot(t) {
  const temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dpo-plugin-')))
  t.after(() => fs.rm(temp, { recursive: true, force: true }))
  const root = path.join(temp, 'AI work')
  const workspace = path.join(temp, 'workspace')
  await fs.mkdir(workspace, { recursive: true })
  return { temp, root, workspace }
}

async function exists(target) {
  try {
    await fs.access(target)
    return true
  } catch {
    return false
  }
}

test('插件声明名称和注入服务', () => {
  assert.equal(name, 'projectx-output-folders')
  assert.deepEqual(inject, ['systemPrompt', 'storageDomain', 'workingDirectory', 'tools'])
})

test('新普通会话懒分配：首条消息前不建目录，连续会话得到当天递增编号，子代理不分配', async (t) => {
  const { root, workspace } = await makeRoot(t)
  const store = new Map()
  const h = makeHarness({ root, store })
  t.after(() => h.dispose())
  const stamp = dateStamp(new Date())

  const agentA = makeAgent(workspace, 'session-a')
  await h.emitCreated(agentA)
  assert.deepEqual(h.table.get('session-a').state, 'pending')
  assert.equal(await exists(path.join(root, `${stamp}project1`)), false)

  const first = await h.assemble(agentA)
  const folder1 = path.join(root, `${stamp}project1`)
  assert.equal(await exists(folder1), true)
  assert.equal(h.table.get('session-a').state, 'assigned')
  assert.equal(h.table.get('session-a').path, folder1)
  assert.match(first.text, /核心输出目录/)
  assert.ok(first.text.includes(folder1))
  assert.ok(h.registrations.some((r) => r.sessionId === 'session-a' && r.directory === folder1))
  assert.equal(h.contextDef().name, 'projectx-output-folders:folder')
  assert.equal(h.contextDef().order, 101)
  assert.equal(h.contextDef().required, true)
  assert.equal(h.contextDef().interpolate, false)

  const agentB = makeAgent(workspace, 'session-b')
  await h.emitCreated(agentB)
  const second = await h.assemble(agentB)
  const folder2 = path.join(root, `${stamp}project2`)
  assert.equal(await exists(folder2), true)
  assert.ok(second.text.includes(folder2))
  assert.ok(!second.text.includes(folder1))
  assert.equal((await fs.readdir(root)).length, 2)

  // 已分配会话再次组装不消耗新编号，也不改变目录。
  const again = await h.assemble(agentA)
  assert.ok(again.text.includes(folder1))
  assert.equal((await fs.readdir(root)).length, 2)

  // 只打开还预分配、没进入首轮的空会话：不建目录。
  const blank = makeAgent(workspace, 'session-blank')
  await h.emitCreated(blank)
  assert.equal((await fs.readdir(root)).length, 2)
  assert.equal(h.table.get('session-blank').state, 'pending')

  // 子代理、旁支、回溯和非 startup 创建不登记也不建目录。
  for (const [id, origin, source] of [
    ['session-sub', 'subagent', 'startup'],
    ['session-side', 'side', 'startup'],
    ['session-rewind', 'rewind', 'startup'],
    ['session-resume', undefined, 'resume'],
  ]) {
    const agent = makeAgent(workspace, id, origin)
    await h.emitCreated(agent, source)
    const result = await h.assemble(agent)
    assert.equal(h.table.get(id), undefined)
    assert.equal(result.text, '')
  }
  assert.equal((await fs.readdir(root)).length, 2)
  assert.equal(h.logs.filter(([level]) => level === 'error').length, 0)
})

test('重启后继续使用原目录；删掉目录会重建；被删的旧编号不复用；外部已有目录会抬高序号', async (t) => {
  const { root, workspace } = await makeRoot(t)
  const store = new Map()
  const stamp = dateStamp(new Date())
  const h1 = makeHarness({ root, store })
  const a = makeAgent(workspace, 'session-a')
  await h1.emitCreated(a)
  await h1.assemble(a)
  const folderA = path.join(root, `${stamp}project1`)
  assert.equal(await exists(folderA), true)
  await h1.dispose()
  assert.equal(h1.closeCount, 1)
  assert.deepEqual(h1.released, [folderA])

  // 模拟插件重启：同一份存储、同一根目录、新上下文，不再收到 created 事件。
  const h2 = makeHarness({ root, store })
  const resumed = await h2.assemble(a)
  assert.ok(resumed.text.includes(folderA))
  assert.equal((await fs.readdir(root)).length, 1)
  assert.equal(h2.table.get('session-a').state, 'assigned')

  // 手工删除已分配目录后重新使用该会话：重建原路径，不更换编号。
  await fs.rm(folderA, { recursive: true })
  const recreated = await h2.assemble(a)
  assert.ok(recreated.text.includes(folderA))
  assert.equal(await exists(folderA), true)

  // 即使旧目录不在了，已分配记录仍占据 project1，新会话得到 project2。
  const before = path.join(root, `${stamp}project1`)
  await fs.rm(before, { recursive: true })
  const b = makeAgent(workspace, 'session-b')
  await h2.emitCreated(b)
  const second = await h2.assemble(b)
  const folderB = path.join(root, `${stamp}project2`)
  assert.ok(second.text.includes(folderB))
  assert.equal(await exists(folderA), false)
  // 恢复给 A 的旧路径，避免影响后面的序号断言。
  await fs.mkdir(folderA)

  // 外部创建的合法目录名也参与占号：project7 会让下一个新会话得到 project8。
  await fs.mkdir(path.join(root, `${stamp}project7`))
  const c = makeAgent(workspace, 'session-c')
  await h2.emitCreated(c)
  const third = await h2.assemble(c)
  assert.ok(third.text.includes(path.join(root, `${stamp}project8`)))
  await h2.dispose()

  // 工作日等无关目录不参与编号。
  const otherDay = '19990101'
  await fs.mkdir(path.join(root, `${otherDay}project99`))
  const h3 = makeHarness({ root, store })
  const d = makeAgent(workspace, 'session-d')
  await h3.emitCreated(d)
  const fourth = await h3.assemble(d)
  assert.ok(fourth.text.includes(path.join(root, `${stamp}project9`)))
  await h3.dispose()
})

test('deliver_output：发布文件/目录，默认不覆盖，可覆盖，拒绝路径逃逸与子代理调用', async (t) => {
  const { root, workspace } = await makeRoot(t)
  const h = makeHarness({ root, store: new Map() })
  t.after(() => h.dispose())
  const stamp = dateStamp(new Date())
  const folderA = path.join(root, `${stamp}project1`)
  const agentA = makeAgent(workspace, 'session-a')
  await h.emitCreated(agentA)
  await h.assemble(agentA)

  await fs.mkdir(path.join(workspace, 'work', 'bundle'), { recursive: true })
  await fs.writeFile(path.join(workspace, 'work', 'report.txt'), '第一版')
  await fs.writeFile(path.join(workspace, 'work', 'bundle', 'x.txt'), 'xxx')
  const tool = h.tools.get('deliver_output')
  assert.equal(tool.description.includes('核心输出目录'), true)
  assert.equal(tool.parameters.type, 'object')
  assert.equal(tool.output.schema.type, 'object')
  assert.equal(typeof tool.execute, 'function')

  const signal = new AbortController().signal
  const first = await tool.execute({ items: [{ source: 'work/report.txt' }] }, { agent: agentA, signal })
  assert.equal(first.folder, folderA)
  assert.equal(first.items[0].destination, path.join(folderA, 'report.txt'))
  assert.equal(first.items[0].bytes, Buffer.byteLength('第一版'))
  assert.equal(first.items[0].overwritten, false)
  assert.equal(await fs.readFile(path.join(folderA, 'report.txt'), 'utf8'), '第一版')
  const rendered = tool.output.render({}, first)
  assert.equal(rendered[0].type, 'text')
  assert.match(rendered[0].text, /已交付 1 项/)

  const dirResult = await tool.execute(
    { items: [{ source: 'work/bundle', target: 'nested/bundle' }] },
    { agent: agentA, signal },
  )
  assert.equal(dirResult.items[0].type, 'directory')
  assert.equal(dirResult.items[0].files, 1)
  assert.equal(await fs.readFile(path.join(folderA, 'nested', 'bundle', 'x.txt'), 'utf8'), 'xxx')

  await fs.writeFile(path.join(workspace, 'work', 'report.txt'), '第二版')
  await assert.rejects(
    tool.execute({ items: [{ source: 'work/report.txt' }] }, { agent: agentA, signal }),
    /目标已存在/,
  )
  assert.equal(await fs.readFile(path.join(folderA, 'report.txt'), 'utf8'), '第一版')
  const overwritten = await tool.execute(
    { items: [{ source: 'work/report.txt' }], overwrite: true },
    { agent: agentA, signal },
  )
  assert.equal(overwritten.items[0].overwritten, true)
  assert.equal(await fs.readFile(path.join(folderA, 'report.txt'), 'utf8'), '第二版')

  await fs.writeFile(path.join(path.dirname(workspace), 'outside.txt'), 'secret')
  await assert.rejects(
    tool.execute({ items: [{ source: '../outside.txt' }] }, { agent: agentA, signal }),
    /必须位于当前工作区内/,
  )
  await assert.rejects(
    tool.execute({ items: [{ source: 'work/report.txt', target: '../escape.txt' }] }, { agent: agentA, signal }),
    /越出|相对路径/,
  )
  await assert.rejects(
    tool.execute({ items: [{ source: 'work/report.txt' }], overwrite: 'yes' }, { agent: agentA, signal }),
    /overwrite 必须是布尔值/,
  )
  await assert.rejects(
    tool.execute({ items: [] }, { agent: agentA, signal }),
    /1–50/,
  )
  assert.equal(await exists(path.join(folderA, '..', 'escape.txt')), false)
  assert.equal(await exists(path.join(path.dirname(folderA), 'outside.txt')), false)

  const sub = makeAgent(workspace, 'session-sub', 'subagent')
  await assert.rejects(
    tool.execute({ items: [{ source: 'work/report.txt' }] }, { agent: sub, signal }),
    /没有核心输出目录/,
  )
  await assert.rejects(
    tool.execute({ items: [{ source: 'work/report.txt' }] }, { signal }),
    /只能在带会话上下文的普通对话中调用/,
  )
  assert.equal(h.logs.filter(([level]) => level === 'error').length, 0)
})

test('仅登记 pending 的会话在首次工具调用时补分配；工具注册的内容和 schema 可被渲染', async (t) => {
  const { root, workspace } = await makeRoot(t)
  const h = makeHarness({ root, store: new Map() })
  t.after(() => h.dispose())
  const stamp = dateStamp(new Date())
  const agent = makeAgent(workspace, 'session-lazy')
  await h.emitCreated(agent)
  const folder = path.join(root, `${stamp}project1`)
  assert.equal(await exists(folder), false)
  await fs.writeFile(path.join(workspace, 'result.md'), '# 结果')
  const result = await h.tools.get('deliver_output').execute(
    { items: [{ source: 'result.md', target: '核心成果/result.md' }] },
    { agent, signal: new AbortController().signal },
  )
  assert.equal(result.items[0].destination, path.join(folder, '核心成果', 'result.md'))
  assert.equal(await fs.readFile(path.join(folder, '核心成果', 'result.md'), 'utf8'), '# 结果')
  assert.equal(h.table.get('session-lazy').state, 'assigned')
  assert.ok(h.registrations.some((r) => r.directory === folder))
})

test('插件安装前的旧空白会话在首轮组装时纳入分配；有历史或仅有初始化事件的会话不分配', async (t) => {
  const { root, workspace } = await makeRoot(t)
  const h = makeHarness({ root, store: new Map() })
  t.after(() => h.dispose())
  const stamp = dateStamp(new Date())
  const initialEvents = [
    { type: 'permission/preset', seq: 0 },
    { type: 'sandbox/mode', seq: 1 },
    { type: 'approval/policy', seq: 2 },
    { type: 'agent-preset/selected', seq: 3 },
  ]

  // 只有初始化事件：可能只是打开了预览，不能提前占用编号。
  const preview = withEvents(makeAgent(workspace, 'legacy-preview'), initialEvents)
  assert.equal((await h.assemble(preview)).text, '')
  assert.equal(h.table.get('legacy-preview'), undefined)
  assert.equal(await exists(path.join(root, `${stamp}project1`)), false)

  // 插件安装前创建的空会话：本轮首次进入 pre-step，日志已有 turn/start。
  const legacyBlank = withEvents(makeAgent(workspace, 'legacy-blank'), [
    ...initialEvents,
    { type: 'turn/start', seq: 4, data: { turn: 1 } },
  ])
  const adopted = await h.assemble(legacyBlank)
  const folder = path.join(root, `${stamp}project1`)
  assert.equal(await exists(folder), true)
  assert.equal(h.table.get('legacy-blank').state, 'assigned')
  assert.ok(adopted.text.includes(folder))
  assert.ok(h.registrations.some((r) => r.sessionId === 'legacy-blank' && r.directory === folder))

  // 有历史的旧会话（无论发生了什么事件）都不能被误导到新目录。
  const oldHistory = withEvents(makeAgent(workspace, 'legacy-old'), [
    ...initialEvents,
    { type: 'turn/start', seq: 4, data: { turn: 1 } },
    { type: 'turn/end', seq: 5, data: { turn: 1 } },
    { type: 'turn/start', seq: 6, data: { turn: 2 } },
  ])
  assert.equal((await h.assemble(oldHistory)).text, '')
  assert.equal(h.table.get('legacy-old'), undefined)

  const oldMessage = withEvents(makeAgent(workspace, 'legacy-message'), [
    ...initialEvents,
    { type: 'turn/start', seq: 4, data: { turn: 1 } },
    { type: 'user/message', seq: 5 },
  ])
  assert.equal((await h.assemble(oldMessage)).text, '')
  assert.equal(h.table.get('legacy-message'), undefined)

  // 已经在运行的普通新会话不受兼容分支影响，但仍排在旧空白会话之后。
  const fresh = makeAgent(workspace, 'fresh')
  await h.emitCreated(fresh)
  const second = await h.assemble(fresh)
  assert.ok(second.text.includes(path.join(root, `${stamp}project2`)))
  assert.deepEqual(await fs.readdir(root), [`${stamp}project1`, `${stamp}project2`])
  assert.equal(h.logs.filter(([level]) => level === 'error').length, 0)
})

test('Config 的根目录默认为空且可校验为文本', () => {
  const parsed = Config({})
  assert.equal(parsed.root.get(), '')
  const configured = Config({ root: '  E:\\AI work  ' })
  assert.equal(configured.root.get(), '  E:\\AI work  ')
})

test('根目录留空不建目录并提示配置；修改配置立即对新分配生效且不改变已分配会话', async (t) => {
  const { temp, root, workspace } = await makeRoot(t)
  const secondRoot = path.join(temp, '第二输出根目录')
  let currentRoot = ''
  const config = { root: { get: () => currentRoot } }
  const h = makeHarness({ config })
  t.after(() => h.dispose())
  const stamp = dateStamp(new Date())
  const agentA = makeAgent(workspace, 'session-a')
  await h.emitCreated(agentA)

  // 未配置时：不抛异常、不建目录、不占用编号；提示模型让用户去插件设置。
  const missing = await h.assemble(agentA)
  assert.match(missing.text, /尚未配置核心输出文件夹的根目录/)
  assert.equal(h.table.get('session-a').state, 'pending')
  assert.equal(await exists(root), false)

  // 非法相对路径同样保持 pending，配置修好后可自动恢复。
  currentRoot = 'relative/output'
  const invalid = await h.assemble(agentA)
  assert.match(invalid.text, /必须是绝对路径/)
  assert.equal(h.table.get('session-a').state, 'pending')

  currentRoot = root
  const first = await h.assemble(agentA)
  const folderA = path.join(root, `${stamp}project1`)
  assert.equal(await exists(folderA), true)
  assert.ok(first.text.includes(folderA))

  // 修改设置只影响新分配；旧会话继续使用自己的目录。
  currentRoot = secondRoot
  const agentB = makeAgent(workspace, 'session-b')
  await h.emitCreated(agentB)
  const second = await h.assemble(agentB)
  const folderB = path.join(secondRoot, `${stamp}project1`)
  assert.equal(await exists(folderB), true)
  assert.ok(second.text.includes(folderB))
  const again = await h.assemble(agentA)
  assert.ok(again.text.includes(folderA))
  assert.ok(!again.text.startsWith('核心输出目录配置有误'))
  assert.equal(h.table.get('session-b').path, folderB)
})
