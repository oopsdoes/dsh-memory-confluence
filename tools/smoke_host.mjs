import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildReport, discoverSources, importPack, sanitizeSettings, scanSources } from '../lib/index.js'

let passed = 0
async function ok(name, fn) {
  await fn()
  passed += 1
  console.log(`ok ${passed} - ${name}`)
}

function makeZip(files) {
  const chunks = []
  const central = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8')
    const data = Buffer.from(content, 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0, 12)
    local.writeUInt32LE(0, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    chunks.push(local, nameBuf, data)

    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4)
    cd.writeUInt16LE(20, 6)
    cd.writeUInt16LE(0x0800, 8)
    cd.writeUInt16LE(0, 10)
    cd.writeUInt16LE(0, 12)
    cd.writeUInt16LE(0, 14)
    cd.writeUInt32LE(0, 16)
    cd.writeUInt32LE(data.length, 20)
    cd.writeUInt32LE(data.length, 24)
    cd.writeUInt16LE(nameBuf.length, 28)
    cd.writeUInt16LE(0, 30)
    cd.writeUInt16LE(0, 32)
    cd.writeUInt16LE(0, 34)
    cd.writeUInt16LE(0, 36)
    cd.writeUInt32LE(0, 38)
    cd.writeUInt32LE(offset, 42)
    central.push(cd, nameBuf)

    offset += 30 + nameBuf.length + data.length
  }
  const centralBuf = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(Object.keys(files).length, 8)
  eocd.writeUInt16LE(Object.keys(files).length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...chunks, centralBuf, eocd])
}

const root = await mkdtemp(join(tmpdir(), 'dsh-mc-'))
try {
  const teamDir = join(root, 'dsbot', 'team')
  await mkdir(teamDir, { recursive: true })
  await writeFile(join(teamDir, 'MEMORY.md'), [
    '# Memory',
    '',
    '- 用户希望数据放 D 盘。 [id: a1; by: Bubu; added: 2026-10-12]',
    '- 没确认的事不要说得太满。 [id: a2; by: Bubu; added: 2026-12-03]',
    '',
  ].join('\n'), 'utf8')
  await writeFile(join(teamDir, 'shared.md'), '- 共享记忆一条。 [id: a3]\n', 'utf8')
  await mkdir(join(root, 'dsbot', 'bots', 'private'), { recursive: true })
  await writeFile(join(root, 'dsbot', 'bots', 'private', 'secret.md'), '- 私有记忆不应被扫描。\n', 'utf8')

  await ok('scanSettings 校验并限制间隔', async () => {
    const settings = sanitizeSettings({ intervalDays: 999, sources: [
      { id: 'x', label: 'X', kind: 'workbuddy', path: 'C:/x', enabled: true },
      { id: 'bad', label: 'Bad', kind: 'nope', path: 'C:/bad', enabled: true },
    ] })
    assert.equal(settings.intervalDays, 365)
    assert.equal(settings.sources.length, 1)
    assert.equal(settings.sources[0].id, 'x')
    const auto = sanitizeSettings({ sources: [{ kind: 'claude-auto', path: 'C:/claude/memory' }] })
    assert.equal(auto.sources.length, 1)
    assert.match(auto.sources[0].id, /^source-/)
    const none = sanitizeSettings({})
    assert.equal(none.sources.length, 0)
  })

  await ok('DS Bot 只扫 team，不读 bots 私有记忆', async () => {
    const result = await scanSources({ sources: [{ id: 'dsbot', label: 'DS Bot', kind: 'dsbot-team', path: teamDir, enabled: true }] })
    assert.equal(result[0].exists, true)
    assert.equal(result[0].files, 2)
    assert.equal(result[0].entries.length, 3)
    assert.equal(result[0].entries.some((e) => e.content.includes('私有')), false)
  })

  await ok('DS Bot 路径不是 team 目录时拒绝', async () => {
    const result = await scanSources({ sources: [{ id: 'dsbot', label: 'DS Bot', kind: 'dsbot-team', path: join(root, 'dsbot'), enabled: true }] })
    assert.match(result[0].error, /team/)
  })

  const wbDir = join(root, 'workbuddy', 'memory')
  await mkdir(join(wbDir, 'platform', 'personal'), { recursive: true })
  const wbText = [
    '# User Memory Profile',
    '## Memory Block',
    '**标题A**',
    '内容A',
    '',
    '**标题B**',
    '内容B',
    '',
    '<!-- RAW_JSON_START',
    '{"secret":"不应进入报告"}',
    'RAW_JSON_END -->',
    '',
  ].join('\n')
  await writeFile(join(wbDir, 'profile.md'), wbText, 'utf8')
  await writeFile(join(wbDir, 'platform', 'personal', 'copy.md'), wbText, 'utf8')
  await writeFile(join(wbDir, 'secrets.md'), '**密钥**\n不该被读取\n', 'utf8')

  await ok('WorkBuddy 解析分节、去重并跳过密钥文件', async () => {
    const result = await scanSources({ sources: [{ id: 'wb', label: 'WorkBuddy', kind: 'workbuddy', path: wbDir, enabled: true }] })
    assert.equal(result[0].exists, true)
    assert.equal(result[0].entries.length, 2)
    assert.deepEqual(result[0].entries.map((e) => e.title), ['标题A', '标题B'])
    assert.equal(JSON.stringify(result[0].entries).includes('不应进入报告'), false)
    assert.equal(result[0].entries.some((e) => e.content.includes('不该被读取')), false)
  })

  await ok('自动探测常见 Agent 记忆目录，且不写死路径', async () => {
    const home = join(root, 'home')
    await mkdir(join(home, '.claude', 'projects', 'p1', 'memory'), { recursive: true })
    await writeFile(join(home, '.claude', 'projects', 'p1', 'memory', 'MEMORY.md'), '# 索引\n- Claude 第一条\n', 'utf8')
    const customMemory = join(home, 'claude-custom-memory')
    await mkdir(customMemory, { recursive: true })
    await writeFile(join(customMemory, 'custom.md'), '- Claude 自定义目录\n', 'utf8')
    await writeFile(join(home, '.claude', 'settings.json'), JSON.stringify({ autoMemoryDirectory: customMemory }), 'utf8')
    await mkdir(join(home, '.codex', 'memories'), { recursive: true })
    await writeFile(join(home, '.codex', 'memories', 'codex.md'), '#preference 喜欢简洁回答\n', 'utf8')
    await mkdir(join(home, '.pi', 'agent', 'memory', 'daily'), { recursive: true })
    await writeFile(join(home, '.pi', 'agent', 'memory', 'MEMORY.md'), '#preference [[x]] 用中文回答\n', 'utf8')
    await mkdir(join(home, '.zcode', 'cli', 'memories', 'projects', 'z1', 'memory'), { recursive: true })
    await writeFile(join(home, '.zcode', 'cli', 'memories', 'projects', 'z1', 'memory', 'MEMORY.md'), '- ZCode 记忆\n', 'utf8')
    await mkdir(join(home, '.qoder', 'memory'), { recursive: true })
    await writeFile(join(home, '.qoder', 'memory', 'q.md'), '- Qoder 记忆\n', 'utf8')
    await mkdir(join(home, '.workbuddy', 'memory'), { recursive: true })
    await writeFile(join(home, '.workbuddy', 'memory', 'w.md'), '**WorkBuddy**\n内容\n', 'utf8')
    await mkdir(join(home, '.codebuddy', 'memories', 'global'), { recursive: true })
    await writeFile(join(home, '.codebuddy', 'memories', 'global', 'c.md'), '- CodeBuddy 记忆\n', 'utf8')
    const dsbotRoot = join(root, 'dsbot-data')
    await mkdir(join(dsbotRoot, 'bot', 'memory', 'team'), { recursive: true })
    await writeFile(join(dsbotRoot, 'bot', 'memory', 'team', 't.md'), '- DS Bot 团队记忆\n', 'utf8')
    const result = await discoverSources({ home, env: { DS_BOT_DATA: dsbotRoot } })
    const kinds = new Set(result.candidates.map((c) => c.kind))
    for (const kind of ['claude-auto', 'codex-memory', 'pi-memory', 'zcode-memory', 'qoder-memory', 'workbuddy', 'workbuddy-code', 'dsbot-team']) {
      assert.ok(kinds.has(kind), `应探测到 ${kind}`)
    }
    assert.ok(result.candidates.some((c) => c.path === customMemory), '应读取 Claude 自定义自动记忆目录')
    assert.ok(result.candidates.every((c) => c.path.toLowerCase().startsWith(root.toLowerCase())), '不能出现写死的本机路径')
  })

  await ok('通用 Markdown 来源解析 frontmatter/列表/Pi 行，并跳过密钥', async () => {
    const dir = join(root, 'generic-memory')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'MEMORY.md'), '# 索引\n- 第一条\n- 第二条\n', 'utf8')
    await writeFile(join(dir, 'notes.md'), '---\nname: "手写记忆"\ndescription: "说明"\n---\n正文内容\n', 'utf8')
    await writeFile(join(dir, 'secrets.md'), '- 不该被读取\n', 'utf8')
    const result = await scanSources({ sources: [{ id: 'g', label: '通用', kind: 'generic', path: dir, enabled: true }] })
    assert.equal(result[0].exists, true)
    assert.equal(result[0].entries.length, 3)
    assert.ok(result[0].entries.some((e) => e.title === '手写记忆'))
    assert.equal(JSON.stringify(result[0].entries).includes('不该被读取'), false)
  })

  await ok('报告能识别记忆台中的同名冲突与重复', async () => {
    const memoryDir = join(root, 'memory')
    await mkdir(memoryDir, { recursive: true })
    await writeFile(join(memoryDir, 'a.md'), '---\nname: "标题A"\nlayer: hot\n---\n内容不同\n', 'utf8')
    await writeFile(join(memoryDir, 'b.md'), '---\nname: "标题B"\nlayer: hot\n---\n内容B\n', 'utf8')
    const report = await buildReport({ sources: [{ id: 'wb', label: 'WorkBuddy', kind: 'workbuddy', path: wbDir, enabled: true }] }, { memoryDir })
    assert.equal(report.entries.find((e) => e.title === '标题A').status, 'conflict')
    assert.equal(report.entries.find((e) => e.title === '标题B').status, 'duplicate')
    assert.equal(report.totals.conflicts, 1)
    assert.equal(report.totals.duplicates, 1)
  })

  const packDir = join(root, 'pack')
  await mkdir(packDir, { recursive: true })
  await writeFile(join(packDir, 'manifest.json'), JSON.stringify({
    format: 'dsh-memory-pack',
    version: 1,
    source: 'test-pack',
    entries: [
      { file: 'one.md', title: '导入标题', description: '导入说明', layer: 'cold', tags: ['测试'] },
    ],
  }), 'utf8')
  await writeFile(join(packDir, 'one.md'), '# 导入标题\n\n导入正文。\n', 'utf8')

  const importDir = join(root, 'imported')
  await ok('文件夹记忆包导入并写为备查层', async () => {
    const result = await importPack(packDir, { memoryDir: importDir })
    assert.equal(result.imported.length, 1)
    assert.equal(result.conflicts.length, 0)
    const text = await readFile(join(importDir, result.imported[0].file), 'utf8')
    assert.match(text, /name: "导入标题"/)
    assert.match(text, /layer: cold/)
    assert.match(text, /tags: \["测试", "imported", "test-pack"\]/)
    assert.match(text, /导入正文。/)
  })

  await ok('重复导入跳过、同名不同内容只报告冲突', async () => {
    const again = await importPack(packDir, { memoryDir: importDir })
    assert.equal(again.imported.length, 0)
    assert.equal(again.duplicates.length, 1)

    const conflictPack = join(root, 'conflict-pack')
    await mkdir(conflictPack, { recursive: true })
    await writeFile(join(conflictPack, 'manifest.json'), JSON.stringify({
      format: 'dsh-memory-pack',
      source: 'test-pack',
      entries: [{ file: 'one.md', title: '导入标题', content: '不同的正文' }],
    }), 'utf8')
    const conflict = await importPack(conflictPack, { memoryDir: importDir })
    assert.equal(conflict.imported.length, 0)
    assert.equal(conflict.conflicts.length, 1)
  })

  await ok('zip 记忆包导入', async () => {
    const zipPath = join(root, 'pack.zip')
    const zip = makeZip({
      'manifest.json': JSON.stringify({
        format: 'dsh-memory-pack',
        source: 'zip-pack',
        entries: [{ file: 'nested/one.md', title: 'Zip 标题' }],
      }),
      'nested/one.md': '---\nname: "Zip 标题"\n---\nZip 正文\n',
    })
    await writeFile(zipPath, zip)
    const zipMemory = join(root, 'zip-imported')
    const result = await importPack(zipPath, { memoryDir: zipMemory })
    assert.equal(result.imported.length, 1)
    const text = await readFile(join(zipMemory, result.imported[0].file), 'utf8')
    assert.match(text, /Zip 正文/)
  })

  await ok('记忆包内路径穿越被拒绝', async () => {
    const badPack = join(root, 'bad-pack')
    await mkdir(badPack, { recursive: true })
    await writeFile(join(badPack, 'manifest.json'), JSON.stringify({
      format: 'dsh-memory-pack',
      source: 'bad',
      entries: [{ file: '../evil.md', title: '越界' }],
    }), 'utf8')
    await writeFile(join(root, 'evil.md'), 'should not be read', 'utf8')
    const badMemory = join(root, 'bad-imported')
    const result = await importPack(badPack, { memoryDir: badMemory })
    assert.equal(result.imported.length, 0)
    assert.equal(result.skipped.length, 1)
    assert.match(result.skipped[0].reason, /不安全|越界/)
  })

  console.log(`\n${passed} passed`)
} finally {
  await rm(root, { recursive: true, force: true })
}
