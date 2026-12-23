import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isPathInside, normalizeRelativeTarget, publishItems } from '../lib/publish.js'

async function makeFixture(t) {
  const temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dpo-publish-')))
  t.after(() => fs.rm(temp, { recursive: true, force: true }))
  const workspace = path.join(temp, 'workspace')
  const output = path.join(temp, 'output')
  await fs.mkdir(path.join(workspace, 'out', 'notes'), { recursive: true })
  await fs.mkdir(output, { recursive: true })
  await fs.writeFile(path.join(workspace, 'out', 'report.txt'), '第一版')
  await fs.writeFile(path.join(workspace, 'out', 'notes', 'a.txt'), 'aaa')
  await fs.writeFile(path.join(workspace, 'out', 'notes', 'b.txt'), 'bbbb')
  return { temp, workspace, output }
}

test('路径工具拒绝越界与绝对目标', () => {
  assert.equal(normalizeRelativeTarget('reports/最终.docx'), `reports${path.sep}最终.docx`)
  assert.equal(normalizeRelativeTarget('./a//b.txt'), `a${path.sep}b.txt`)
  for (const bad of ['../x', '..', '.', 'a/../../x', '/abs', 'C:\\abs', 'C:x', 'a:b', '', '   ', 'a\0b']) {
    assert.throws(() => normalizeRelativeTarget(bad), bad)
  }
  assert.equal(isPathInside('E:\\AI work', 'E:\\AI work\\a', true), true)
  assert.equal(isPathInside('E:\\AI work', 'E:\\AI work2\\a', true), false)
  assert.equal(isPathInside('E:\\AI work', 'E:\\AI work', false), false)
})

test('publishItems 复制文件与目录并返回实际路径和统计', async (t) => {
  const { workspace, output } = await makeFixture(t)
  const result = await publishItems({
    workspaceDir: workspace,
    outputDir: output,
    items: [
      { source: 'out/report.txt' },
      { source: path.join(workspace, 'out', 'notes'), target: 'bundle/notes' },
    ],
  })
  assert.equal(result.folder, output)
  assert.equal(result.items.length, 2)
  assert.equal(result.items[0].type, 'file')
  assert.equal(result.items[0].destination, path.join(output, 'report.txt'))
  assert.equal(result.items[0].bytes, Buffer.byteLength('第一版'))
  assert.equal(result.items[0].overwritten, false)
  assert.equal(result.items[1].type, 'directory')
  assert.equal(result.items[1].files, 2)
  assert.equal(result.items[1].bytes, 7)
  assert.equal(await fs.readFile(path.join(output, 'report.txt'), 'utf8'), '第一版')
  assert.equal(await fs.readFile(path.join(output, 'bundle', 'notes', 'a.txt'), 'utf8'), 'aaa')
  // 发布是复制，原工作区中的源文件必须保留。
  assert.equal(await fs.readFile(path.join(workspace, 'out', 'report.txt'), 'utf8'), '第一版')
})

test('默认不覆盖，overwrite:true 才能更新文件或合并目录', async (t) => {
  const { workspace, output } = await makeFixture(t)
  await publishItems({ workspaceDir: workspace, outputDir: output, items: [{ source: 'out/report.txt' }] })
  await fs.writeFile(path.join(workspace, 'out', 'report.txt'), '第二版')
  await assert.rejects(
    publishItems({ workspaceDir: workspace, outputDir: output, items: [{ source: 'out/report.txt' }] }),
    /目标已存在/,
  )
  assert.equal(await fs.readFile(path.join(output, 'report.txt'), 'utf8'), '第一版')

  const updated = await publishItems({
    workspaceDir: workspace,
    outputDir: output,
    items: [{ source: 'out/report.txt' }],
    overwrite: true,
  })
  assert.equal(updated.items[0].overwritten, true)
  assert.equal(await fs.readFile(path.join(output, 'report.txt'), 'utf8'), '第二版')

  await publishItems({
    workspaceDir: workspace,
    outputDir: output,
    items: [{ source: 'out/notes', target: 'bundle/notes' }],
  })
  await fs.writeFile(path.join(workspace, 'out', 'notes', 'c.txt'), 'cc')
  const merged = await publishItems({
    workspaceDir: workspace,
    outputDir: output,
    items: [{ source: 'out/notes', target: 'bundle/notes' }],
    overwrite: true,
  })
  assert.equal(merged.items[0].overwritten, true)
  assert.equal(merged.items[0].files, 3)
  assert.equal(await fs.readFile(path.join(output, 'bundle', 'notes', 'a.txt'), 'utf8'), 'aaa')
  assert.equal(await fs.readFile(path.join(output, 'bundle', 'notes', 'c.txt'), 'utf8'), 'cc')
})

test('整批预检：源的越界、目标越界、重复目标、文件/目录类型冲突都会拒绝且不产生部分输出', async (t) => {
  const { temp, workspace, output } = await makeFixture(t)
  await fs.writeFile(path.join(temp, 'outside.txt'), 'secret')
  await fs.writeFile(path.join(workspace, 'a.txt'), 'a')
  const base = { workspaceDir: workspace, outputDir: output }
  await assert.rejects(
    publishItems({ ...base, items: [{ source: 'a.txt' }, { source: '../outside.txt' }] }),
    /必须位于当前工作区内/,
  )
  await assert.rejects(
    publishItems({ ...base, items: [{ source: 'a.txt' }, { source: path.join(temp, 'outside.txt') }] }),
    /必须位于当前工作区内/,
  )
  await assert.rejects(
    publishItems({ ...base, items: [{ source: 'a.txt' }, { source: 'a.txt', target: '../escape.txt' }] }),
    /越出|相对路径/,
  )
  await assert.rejects(
    publishItems({ ...base, items: [{ source: 'a.txt' }, { source: 'out/report.txt', target: 'a.txt' }] }),
    /同一目标/,
  )
  await assert.rejects(publishItems({ ...base, items: [] }), /1–50/)
  await assert.rejects(publishItems({ ...base, items: [{ source: 'missing.txt' }] }), /源路径不存在/)
  assert.equal((await fs.readdir(output)).length, 0)

  await fs.mkdir(path.join(output, 'occupied'))
  await assert.rejects(
    publishItems({ ...base, items: [{ source: 'a.txt', target: 'occupied' }], overwrite: true }),
    /同名目录/,
  )
})

test('源或目标中的符号链接被拒绝（若当前账户能创建符号链接）', async (t) => {
  const { temp, workspace, output } = await makeFixture(t)
  try {
    await fs.symlink(path.join(temp, 'outside.txt'), path.join(workspace, 'linked.txt'))
    await fs.symlink(path.join(temp, 'outside.txt'), path.join(output, 'target-link.txt'))
  } catch (error) {
    if (error?.code === 'EPERM' || error?.code === 'EACCES') {
      t.skip('当前 Windows 账户没有创建符号链接的权限')
      return
    }
    throw error
  }
  await fs.writeFile(path.join(temp, 'outside.txt'), 'secret')
  await assert.rejects(
    publishItems({ workspaceDir: workspace, outputDir: output, items: [{ source: 'linked.txt' }] }),
    /符号链接|必须位于当前工作区内/,
  )
  await assert.rejects(
    publishItems({ workspaceDir: workspace, outputDir: output, items: [{ source: 'out/report.txt', target: 'target-link.txt' }], overwrite: true }),
    /符号链接/,
  )
})

test('取消信号在复制前生效', async (t) => {
  const { workspace, output } = await makeFixture(t)
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    publishItems({ workspaceDir: workspace, outputDir: output, items: [{ source: 'out/report.txt' }], signal: controller.signal }),
    (error) => error.name === 'AbortError',
  )
  assert.equal((await fs.readdir(output)).length, 0)
})
