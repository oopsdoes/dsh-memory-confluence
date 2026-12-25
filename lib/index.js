/**
 * dsh-memory-confluence — 记忆汇流（host 半边）
 *
 * 只做四件事：
 *   1) 只读扫描本地记忆源（DS Bot 团队记忆、WorkBuddy 记忆），生成差异报告
 *   2) 导入统一记忆包（文件夹或 zip：manifest.json + Markdown），写入本机记忆台
 *   3) 插件内定时扫描（DSH 关着时不扫，下次启动补一次）
 *   4) 冲突只报告、不自动合并；源文件永远只读
 *
 * 零运行时依赖：只 import node: 内置模块。
 *
 * @module dsh-memory-confluence
 */
import { mkdir, readdir, readFile, stat, writeFile, rename } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'
import { inflateRawSync } from 'node:zlib'

export const name = 'dsh-memory-confluence'
export const inject = ['webServer', 'tools']
export const ROUTE_PREFIX = '/dsh-memory-confluence'
export const STORE_FILE = 'dsh-memory-confluence.json'
export const REPORT_FILE = 'dsh-memory-confluence-report.json'
export const PACK_FORMAT = 'dsh-memory-pack'
export const MEMORY_LAYERS = ['hot', 'cold', 'archive']

/** 支持的本地记忆源类型。新来源由自动探测或用户手动选目录加入。 */
export const SOURCE_KINDS = [
  'dsbot-team',
  'workbuddy',
  'workbuddy-code',
  'claude-auto',
  'codex-memory',
  'pi-memory',
  'zcode-memory',
  'qoder-memory',
  'generic',
]

const KIND_LABELS = {
  'dsbot-team': 'DS Bot 团队记忆',
  'workbuddy': 'WorkBuddy 桌面记忆',
  'workbuddy-code': 'WorkBuddy Code 记忆',
  'claude-auto': 'Claude Code 自动记忆',
  'codex-memory': 'Codex 记忆',
  'pi-memory': 'Pi 记忆',
  'zcode-memory': 'ZCode 记忆',
  'qoder-memory': 'Qoder 记忆',
  'generic': 'Markdown 记忆目录',
}

const MAX_SCAN_FILES = 400

const DEFAULT_SETTINGS = {
  enabled: false,
  intervalDays: 7,
  lastScanAt: null,
  sources: [],
}

function dshHome() {
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return resolve(fromEnv.trim())
  return join(homedir(), '.dsh')
}

export function globalMemoryDir() {
  return join(dshHome(), 'memory')
}

function insideRoot(target, root) {
  const abs = resolve(target)
  const base = resolve(root)
  const rel = relative(base, abs)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function shortHash(text) {
  return createHash('sha1').update(String(text)).digest('hex').slice(0, 10)
}

function normalizeText(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim()
}

function normalizeTitle(text) {
  return normalizeText(text).toLowerCase()
}

function normalizeLayer(value, fallback = 'cold') {
  const v = String(value ?? '').trim().toLowerCase()
  return MEMORY_LAYERS.includes(v) ? v : fallback
}

function normalizeTags(value) {
  if (Array.isArray(value)) return [...new Set(value.map((v) => String(v).trim()).filter(Boolean))]
  if (typeof value === 'string') return [...new Set(value.split(/[,，]/).map((v) => v.trim()).filter(Boolean))]
  return []
}

function slugify(text) {
  const ascii = String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return ascii || `memory-${shortHash(text)}`
}

function splitFrontmatter(text) {
  const source = String(text ?? '')
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source)
  if (match === null) return { meta: {}, body: source, raw: '' }
  const meta = {}
  for (const line of match[1].split(/\r?\n/)) {
    const m = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line)
    if (m === null) continue
    const key = m[1].toLowerCase()
    let value = m[2].trim()
    if (value.startsWith('[') && value.endsWith(']')) {
      try {
        const parsed = JSON.parse(value)
        meta[key] = Array.isArray(parsed) ? parsed.map((v) => String(v)) : value
      } catch {
        meta[key] = value.slice(1, -1).split(',').map((v) => v.trim()).filter(Boolean)
      }
      continue
    }
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      try {
        meta[key] = JSON.parse(value)
        continue
      } catch { /* fall through */ }
      meta[key] = value.slice(1, -1)
      continue
    }
    meta[key] = value
  }
  return { meta, body: source.slice(match[0].length), raw: match[1] }
}

function titleOf(text, fallback) {
  const { meta, body } = splitFrontmatter(text)
  if (typeof meta.name === 'string' && meta.name.trim() !== '') return meta.name.trim()
  if (typeof meta.title === 'string' && meta.title.trim() !== '') return meta.title.trim()
  const h1 = /^#\s+(.+)$/m.exec(body)
  if (h1 !== null) return h1[1].trim()
  return String(fallback ?? '未命名记忆')
}

function firstLine(text) {
  const line = String(text ?? '').split(/\r?\n/).map((v) => v.trim()).find((v) => v !== '')
  return line === undefined ? '' : line.slice(0, 120)
}

function composeMemoryFile({ title, description, layer, tags, source, importedAt, packId, body }) {
  const lines = ['---', `name: ${JSON.stringify(title)}`]
  if (description) lines.push(`description: ${JSON.stringify(description)}`)
  lines.push(`layer: ${normalizeLayer(layer)}`)
  const tagList = normalizeTags(tags)
  if (tagList.length > 0) lines.push(`tags: [${tagList.map((tag) => JSON.stringify(tag)).join(', ')}]`)
  if (source) lines.push(`source: ${JSON.stringify(source)}`)
  if (importedAt) lines.push(`importedAt: ${JSON.stringify(importedAt)}`)
  if (packId) lines.push(`packId: ${JSON.stringify(packId)}`)
  lines.push('---', '')
  return `${lines.join('\n')}${String(body ?? '').trim()}\n`
}

export function sanitizeSettings(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  const interval = Number(input.intervalDays)
  const seenIds = new Set()
  const seenPaths = new Set()
  const sources = (Array.isArray(input.sources) ? input.sources : [])
    .filter((s) => s !== null && typeof s === 'object')
    .map((s) => {
      const kind = String(s.kind ?? '').trim()
      const path = String(s.path ?? '').trim()
      if (!SOURCE_KINDS.includes(kind) || path === '') return null
      const id = String(s.id ?? '').trim() || `source-${shortHash(`${kind}\n${path}`)}`
      const label = String(s.label ?? '').trim() || KIND_LABELS[kind] || kind
      return { id, label, kind, path, enabled: s.enabled !== false }
    })
    .filter((s) => {
      if (s === null) return false
      const pathKey = s.path.replace(/\\/g, '/').toLowerCase()
      if (seenIds.has(s.id) || seenPaths.has(pathKey)) return false
      seenIds.add(s.id)
      seenPaths.add(pathKey)
      return true
    })
  return {
    enabled: input.enabled === true,
    intervalDays: Number.isFinite(interval) ? Math.min(365, Math.max(1, Math.round(interval))) : 7,
    lastScanAt: typeof input.lastScanAt === 'string' && input.lastScanAt !== '' ? input.lastScanAt : null,
    sources,
  }
}

class SettingsStore {
  constructor(path) {
    this.path = path
    this.settings = sanitizeSettings(DEFAULT_SETTINGS)
    this.loaded = false
  }

  async load() {
    if (this.loaded) return this.settings
    try {
      const raw = JSON.parse(await readFile(this.path, 'utf8'))
      this.settings = sanitizeSettings(raw)
    } catch {
      this.settings = sanitizeSettings(DEFAULT_SETTINGS)
    }
    this.loaded = true
    return this.settings
  }

  get() {
    return { ...this.settings, sources: this.settings.sources.map((s) => ({ ...s })) }
  }

  async save(patch) {
    this.settings = sanitizeSettings({ ...this.settings, ...patch })
    await mkdir(dirname(this.path), { recursive: true })
    const tmp = `${this.path}.${process.pid}.tmp`
    await writeFile(tmp, `${JSON.stringify(this.settings, null, 2)}\n`, { encoding: 'utf8' })
    await rename(tmp, this.path)
    return this.get()
  }
}

// ---------------------------------------------------------------------------
// 只读扫描
// ---------------------------------------------------------------------------

const SKIP_DIRS = new Set([
  'archive', 'snapshots', 'sessions', 'recovery', 'cache', 'logs',
  'tmp', '.git', 'node_modules', 'bots', 'groups',
])

async function walkMarkdown(root, dir = root, depth = 0, out = [], maxDepth = 2, maxFiles = MAX_SCAN_FILES) {
  if (out.length >= maxFiles) return out
  let list
  try {
    list = await readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of list) {
    if (entry.name.startsWith('.')) continue
    if (/secret|token|key/i.test(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (depth < maxDepth && !SKIP_DIRS.has(entry.name)) await walkMarkdown(root, full, depth + 1, out, maxDepth, maxFiles)
      continue
    }
    if (entry.isFile() && /\.md$/i.test(entry.name)) out.push(full)
  }
  return out
}

function parseBracketMeta(text) {
  const m = /\[([^\]]*)\]\s*$/.exec(text)
  if (m === null) return {}
  const meta = {}
  for (const part of m[1].split(';')) {
    const kv = /^\s*([A-Za-z_]+)\s*:\s*(.+?)\s*$/.exec(part)
    if (kv !== null) meta[kv[1].toLowerCase()] = kv[2]
  }
  return meta
}

async function scanDsBotTeam(source) {
  const dir = resolve(source.path)
  const info = await stat(dir).catch(() => null)
  if (info === null || !info.isDirectory()) return { exists: false, files: 0, entries: [] }
  if (basename(dir).toLowerCase() !== 'team') {
    throw new Error('DS Bot 只扫描 team 目录，不读取 bots/、groups/ 私有记忆。')
  }
  const files = (await readdir(dir, { withFileTypes: true }))
    .filter((e) => e.isFile() && /\.md$/i.test(e.name))
    .map((e) => e.name)
    .sort()
  const entries = []
  for (const file of files) {
    const full = join(dir, file)
    const text = await readFile(full, 'utf8')
    const mtime = (await stat(full)).mtime.toISOString()
    const lines = text.split(/\r?\n/)
    for (let i = 0; i < lines.length; i += 1) {
      const m = /^\s*-\s+(.+)$/.exec(lines[i])
      if (m === null) continue
      const raw = m[1].trim()
      const meta = parseBracketMeta(raw)
      const content = raw.replace(/\s*\[[^\]]*\]\s*$/, '').trim()
      if (content === '') continue
      entries.push({
        sourceId: source.id,
        sourceLabel: source.label,
        sourceKind: source.kind,
        title: content.slice(0, 60),
        content,
        preview: content.slice(0, 240),
        layer: 'cold',
        tags: ['dsbot', 'team'],
        file: `${file}:${i + 1}`,
        updatedAt: mtime,
        meta,
      })
    }
  }
  return { exists: true, files: files.length, entries }
}

function parseWorkBuddyFile(text, file) {
  const clean = String(text ?? '').replace(/<!--\s*RAW_JSON_START[\s\S]*?RAW_JSON_END\s*-->/g, '')
  const heading = /^\*\*([^*\n]+)\*\*\s*$/gm
  const matches = [...clean.matchAll(heading)]
  const entries = []
  if (matches.length === 0) {
    const body = clean.trim()
    if (body !== '') entries.push({ title: titleOf(clean, basename(file)), content: body })
    return entries
  }
  for (let i = 0; i < matches.length; i += 1) {
    const start = matches[i].index + matches[i][0].length
    const end = i + 1 < matches.length ? matches[i + 1].index : clean.length
    const title = matches[i][1].trim()
    const content = clean.slice(start, end).trim()
    if (title !== '' && content !== '') entries.push({ title, content })
  }
  return entries
}

async function scanWorkBuddy(source) {
  const dir = resolve(source.path)
  const info = await stat(dir).catch(() => null)
  if (info === null || !info.isDirectory()) return { exists: false, files: 0, entries: [] }
  const files = await walkMarkdown(dir)
  const entries = []
  const seen = new Set()
  for (const full of files) {
    const text = await readFile(full, 'utf8')
    const mtime = (await stat(full)).mtime.toISOString()
    const rel = relative(dir, full).replace(/\\/g, '/')
    for (const item of parseWorkBuddyFile(text, full)) {
      const key = `${normalizeTitle(item.title)}\n${normalizeText(item.content)}`
      if (seen.has(key)) continue
      seen.add(key)
      entries.push({
        sourceId: source.id,
        sourceLabel: source.label,
        sourceKind: source.kind,
        title: item.title,
        content: item.content,
        preview: item.content.slice(0, 240),
        layer: 'cold',
        tags: ['workbuddy'],
        file: rel,
        updatedAt: mtime,
        meta: {},
      })
    }
  }
  return { exists: true, files: files.length, entries }
}

/** 把任意 Markdown 记忆文件拆成条目：支持 frontmatter、分节、列表和 Pi 的 #tag 行。 */
function parseMarkdownMemory(text, file) {
  const { meta, body } = splitFrontmatter(text)
  const clean = body.replace(/<!--[\s\S]*?-->/g, '').trim()
  if (clean === '') return []
  const fallbackTitle = titleOf(text, basename(file).replace(/\.md$/i, ''))
  if (typeof meta.name === 'string' || typeof meta.title === 'string' || typeof meta.description === 'string') {
    return [{ title: fallbackTitle, content: clean, meta }]
  }

  const sections = []
  let heading = ''
  let sectionLines = []
  for (const line of clean.split(/\r?\n/)) {
    const h = /^(#{1,6})\s+(.+?)\s*$/.exec(line.trim())
    if (h !== null) {
      if (sectionLines.some((v) => v.trim() !== '')) sections.push({ title: heading, lines: [...sectionLines] })
      heading = h[2].trim()
      sectionLines = []
      continue
    }
    sectionLines.push(line)
  }
  if (sectionLines.some((v) => v.trim() !== '')) sections.push({ title: heading, lines: [...sectionLines] })

  const entries = []
  for (const section of sections) {
    const bullets = section.lines.filter((line) => /^\s*(?:[-*]|\d+\.)\s+/.test(line))
    if (bullets.length > 0) {
      for (const bullet of bullets) {
        const content = bullet.replace(/^\s*(?:[-*]|\d+\.)\s+/, '').trim()
        if (content !== '') entries.push({ title: content.slice(0, 80), content, meta })
      }
      continue
    }
    const content = section.lines.join('\n').trim()
    if (content !== '' && section.title !== '') {
      entries.push({ title: section.title.slice(0, 80), content, meta })
    }
  }
  if (entries.length > 0) return entries

  const tagLines = clean.split(/\r?\n/).map((line) => line.trim()).filter((line) => /^#[A-Za-z][\w-]*\s+\S/.test(line))
  if (tagLines.length > 0) return tagLines.map((line) => ({ title: line.slice(0, 80), content: line, meta }))
  return [{ title: fallbackTitle, content: clean, meta }]
}

async function scanMarkdownSource(source) {
  const dir = resolve(source.path)
  const info = await stat(dir).catch(() => null)
  if (info === null || !info.isDirectory()) return { exists: false, files: 0, entries: [] }
  const files = await walkMarkdown(dir, dir, 0, [], 6, MAX_SCAN_FILES)
  const entries = []
  const seen = new Set()
  for (const full of files) {
    const text = await readFile(full, 'utf8')
    const mtime = (await stat(full)).mtime.toISOString()
    const rel = relative(dir, full).replace(/\\/g, '/')
    for (const item of parseMarkdownMemory(text, full)) {
      const content = String(item.content ?? '').trim()
      if (content === '') continue
      const title = String(item.title ?? '').trim() || content.slice(0, 80)
      const key = `${normalizeTitle(title)}\n${normalizeText(content)}`
      if (seen.has(key)) continue
      seen.add(key)
      entries.push({
        sourceId: source.id,
        sourceLabel: source.label,
        sourceKind: source.kind,
        title: title.slice(0, 100),
        content,
        preview: normalizeText(content).slice(0, 240),
        layer: normalizeLayer(item.meta?.layer, 'cold'),
        tags: [source.kind],
        file: rel,
        updatedAt: mtime,
        meta: item.meta ?? {},
      })
    }
  }
  return { exists: true, files: files.length, entries }
}

function envDir(env, names) {
  for (const name of names) {
    const value = env?.[name]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return ''
}

function expandHome(value, home) {
  const raw = String(value ?? '').trim()
  if (raw === '') return ''
  if (raw === '~') return home
  if (raw.startsWith('~/') || raw.startsWith('~\\')) return join(home, raw.slice(2))
  return resolve(raw)
}

async function listSubdirs(dir) {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  return entries
    .filter((e) => e.isDirectory() && !['node_modules', '.git', 'sessions', 'cache', 'logs'].includes(e.name))
    .map((e) => ({ name: e.name, path: join(dir, e.name) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

async function findMemoryDirs(root, depth = 0, out = []) {
  const info = await stat(root).catch(() => null)
  if (info === null || !info.isDirectory()) return out
  if (/^(?:memory|memories|global-memory|project-memory)$/i.test(basename(root))) {
    out.push(root)
    return out
  }
  if (depth >= 3) return out
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (['node_modules', '.git', 'sessions', 'cache', 'logs'].includes(entry.name.toLowerCase())) continue
    await findMemoryDirs(join(root, entry.name), depth + 1, out)
  }
  return out
}

/** 自动探测常见 Agent 的记忆目录。只检查目录和 .md 文件数，不读取正文。 */
export async function discoverSources(options = {}) {
  const home = resolve(options.home ?? homedir())
  const env = options.env ?? process.env
  const candidates = []
  const seen = new Set()
  const add = async (kind, label, rawPath) => {
    if (typeof rawPath !== 'string' || rawPath.trim() === '') return
    const abs = resolve(rawPath)
    const key = abs.replace(/\\/g, '/').toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    const files = (await walkMarkdown(abs, abs, 0, [], 6, MAX_SCAN_FILES)).length
    if (files === 0) return
    candidates.push({
      id: `auto-${kind}-${shortHash(abs)}`,
      label,
      kind,
      path: abs,
      enabled: true,
      files,
      discovered: true,
    })
  }

  // Claude Code：自动记忆按项目放在 ~/.claude/projects/<项目>/memory，可用 settings.autoMemoryDirectory 改路径。
  const claudeHome = expandHome(envDir(env, ['CLAUDE_CONFIG_DIR']) || join(home, '.claude'), home)
  try {
    const claudeSettings = JSON.parse(await readFile(join(claudeHome, 'settings.json'), 'utf8'))
    if (typeof claudeSettings.autoMemoryDirectory === 'string' && claudeSettings.autoMemoryDirectory.trim() !== '') {
      await add('claude-auto', 'Claude Code 自动记忆', expandHome(claudeSettings.autoMemoryDirectory, home))
    }
  } catch { /* 没有 settings.json 或没有自定义目录 */ }
  for (const project of await listSubdirs(join(claudeHome, 'projects'))) {
    await add('claude-auto', `Claude 自动记忆 · ${project.name}`, join(project.path, 'memory'))
  }

  const codexHome = expandHome(envDir(env, ['CODEX_HOME']) || join(home, '.codex'), home)
  await add('codex-memory', 'Codex 记忆', join(codexHome, 'memories'))

  const piDir = expandHome(envDir(env, ['PI_MEMORY_DIR']) || join(home, '.pi', 'agent', 'memory'), home)
  await add('pi-memory', 'Pi 记忆', piDir)

  // ZCode：~/.zcode/cli/memories/projects/<项目>/memory。
  const zcodeHome = expandHome(envDir(env, ['ZCODE_HOME']) || join(home, '.zcode'), home)
  const zcodeProjects = await listSubdirs(join(zcodeHome, 'cli', 'memories', 'projects'))
  if (zcodeProjects.length === 0) await add('zcode-memory', 'ZCode 记忆', join(zcodeHome, 'cli', 'memories'))
  for (const project of zcodeProjects) {
    await add('zcode-memory', `ZCode 记忆 · ${project.name}`, join(project.path, 'memory'))
  }

  // Qoder：公开文档没给固定子目录，按常见安装位置找名为 memory/memories 的目录。
  const qoderRoots = [
    envDir(env, ['QODER_HOME']),
    join(home, '.qoder'),
    join(home, '.config', 'Qoder'),
    env.APPDATA ? join(env.APPDATA, 'Qoder') : '',
    env.APPDATA ? join(env.APPDATA, 'Qoder CN') : '',
    env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'Qoder') : '',
  ].map((p) => expandHome(p, home)).filter(Boolean)
  for (const root of qoderRoots) {
    for (const dir of await findMemoryDirs(root)) {
      await add('qoder-memory', `Qoder 记忆 · ${relative(root, dir).replace(/\\/g, '/') || basename(root)}`, dir)
    }
  }

  // WorkBuddy 桌面版与 WorkBuddy Code（~/.codebuddy/memories/global 与项目目录）。
  const workbuddyHome = expandHome(envDir(env, ['WORKBUDDY_HOME']) || join(home, '.workbuddy'), home)
  await add('workbuddy', 'WorkBuddy 桌面记忆', join(workbuddyHome, 'memory'))
  const codebuddyHome = expandHome(envDir(env, ['CODEBUDDY_HOME']) || join(home, '.codebuddy'), home)
  const codebuddyMemories = join(codebuddyHome, 'memories')
  const codebuddyDirs = await listSubdirs(codebuddyMemories)
  if (codebuddyDirs.length === 0) await add('workbuddy-code', 'WorkBuddy Code 记忆', codebuddyMemories)
  for (const dir of codebuddyDirs) {
    await add('workbuddy-code', `WorkBuddy Code 记忆 · ${dir.name}`, dir.path)
  }

  // DS Bot：只看 team 目录；不碰 bots/、groups/ 私有记忆。
  const dsbotRoots = [
    envDir(env, ['DS_BOT_DATA', 'DSH_BOT_DATA', 'DS_BOT_HOME', 'DSH_BOT_HOME']),
    join(home, '.ds-bot'),
    join(home, '.config', 'ds-bot'),
  ].map((p) => expandHome(p, home)).filter(Boolean)
  for (const root of dsbotRoots) {
    await add('dsbot-team', 'DS Bot 团队记忆', join(root, 'bot', 'memory', 'team'))
    await add('dsbot-team', 'DS Bot 团队记忆', join(root, 'memory', 'team'))
    await add('dsbot-team', 'DS Bot 团队记忆', join(root, 'team'))
  }

  const order = ['dsbot-team', 'workbuddy', 'workbuddy-code', 'claude-auto', 'codex-memory', 'pi-memory', 'zcode-memory', 'qoder-memory']
  candidates.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.label.localeCompare(b.label))
  return { candidates: candidates.slice(0, 60) }
}

export async function scanSources(settings) {
  const list = Array.isArray(settings?.sources) ? settings.sources : []
  const results = []
  for (const source of list) {
    if (source.enabled === false) {
      results.push({ id: source.id, label: source.label, kind: source.kind, path: source.path, enabled: false, exists: false, files: 0, entries: [], skipped: 'disabled' })
      continue
    }
    try {
      const result = source.kind === 'dsbot-team'
        ? await scanDsBotTeam(source)
        : source.kind === 'workbuddy'
          ? await scanWorkBuddy(source)
          : SOURCE_KINDS.includes(source.kind)
            ? await scanMarkdownSource(source)
            : { exists: false, files: 0, entries: [], skipped: 'unsupported-kind' }
      results.push({ id: source.id, label: source.label, kind: source.kind, path: source.path, enabled: true, skipped: null, ...result })
    } catch (error) {
      results.push({ id: source.id, label: source.label, kind: source.kind, path: source.path, enabled: true, exists: false, files: 0, entries: [], error: String(error?.message ?? error) })
    }
  }
  return results
}

async function listMemoryEntries(dir) {
  let names = []
  try {
    names = (await readdir(dir, { withFileTypes: true }))
      .filter((e) => e.isFile() && /\.md$/i.test(e.name))
      .map((e) => e.name)
  } catch {
    return []
  }
  const entries = []
  for (const file of names) {
    try {
      const text = await readFile(join(dir, file), 'utf8')
      const parsed = splitFrontmatter(text)
      entries.push({
        file,
        title: titleOf(text, file),
        body: parsed.body,
        layer: normalizeLayer(parsed.meta.layer, 'hot'),
        tags: normalizeTags(parsed.meta.tags),
      })
    } catch { /* skip unreadable */ }
  }
  return entries
}

export async function buildReport(settings, options = {}) {
  const memoryDir = options.memoryDir ?? globalMemoryDir()
  const sources = await scanSources(settings)
  const memory = await listMemoryEntries(memoryDir)
  const memoryByTitle = new Map(memory.map((e) => [normalizeTitle(e.title), e]))
  const entries = sources.flatMap((s) => s.entries)
  const conflicts = []
  const duplicates = []

  for (const entry of entries) {
    const existing = memoryByTitle.get(normalizeTitle(entry.title))
    if (existing === undefined) {
      entry.status = 'new'
      continue
    }
    if (normalizeText(existing.body) === normalizeText(entry.content)) {
      entry.status = 'duplicate'
      duplicates.push({ title: entry.title, source: entry.sourceLabel, file: entry.file, memoryFile: existing.file, reason: '与记忆台内容相同' })
    } else {
      entry.status = 'conflict'
      conflicts.push({ type: 'memory-desk', title: entry.title, source: entry.sourceLabel, sourceFile: entry.file, memoryFile: existing.file, reason: '同名但内容不同' })
    }
  }

  const byTitle = new Map()
  for (const entry of entries) {
    const key = normalizeTitle(entry.title)
    const first = byTitle.get(key)
    if (first === undefined) {
      byTitle.set(key, entry)
      continue
    }
    if (normalizeText(first.content) !== normalizeText(entry.content)) {
      if (entry.status !== 'conflict') entry.status = 'conflict'
      conflicts.push({ type: 'source', title: entry.title, a: { source: first.sourceLabel, file: first.file }, b: { source: entry.sourceLabel, file: entry.file }, reason: '同名但内容不同' })
    } else if (entry.status === 'new') {
      entry.status = 'duplicate'
      duplicates.push({ title: entry.title, source: entry.sourceLabel, file: entry.file, reason: '与另一来源内容相同' })
    }
  }

  const sourceSummaries = sources.map(({ entries: _entries, ...rest }) => rest)
  return {
    generatedAt: new Date().toISOString(),
    memoryDir,
    sources: sourceSummaries,
    entries,
    conflicts,
    duplicates,
    totals: {
      sources: sources.length,
      entries: entries.length,
      conflicts: conflicts.length,
      duplicates: duplicates.length,
    },
  }
}

// ---------------------------------------------------------------------------
// 统一记忆包导入
// ---------------------------------------------------------------------------

/** 最小 zip 读取器：支持 stored(0) 与 deflate(8)，足够读取记忆包。 */
export function parseZipEntries(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  let eocd = -1
  for (let i = buf.length - 22; i >= 0; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('不是有效的 zip 文件（找不到目录尾）。')
  const count = buf.readUInt16LE(eocd + 10)
  let offset = buf.readUInt32LE(eocd + 16)
  if (count === 0xffff || offset === 0xffffffff) throw new Error('暂不支持 ZIP64 记忆包，请用普通 zip。')
  const entries = new Map()
  for (let i = 0; i < count; i += 1) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) throw new Error('zip 目录项损坏。')
    const method = buf.readUInt16LE(offset + 10)
    const compSize = buf.readUInt32LE(offset + 20)
    const uncompSize = buf.readUInt32LE(offset + 24)
    const nameLen = buf.readUInt16LE(offset + 28)
    const extraLen = buf.readUInt16LE(offset + 30)
    const commentLen = buf.readUInt16LE(offset + 32)
    const localOffset = buf.readUInt32LE(offset + 42)
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen).replace(/\\/g, '/')
    offset += 46 + nameLen + extraLen + commentLen
    if (name.endsWith('/')) continue
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('zip 文件头损坏。')
    const localNameLen = buf.readUInt16LE(localOffset + 26)
    const localExtraLen = buf.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    const compressed = buf.subarray(dataStart, dataStart + compSize)
    let data
    if (method === 0) data = compressed
    else if (method === 8) data = inflateRawSync(compressed)
    else throw new Error(`zip 使用了不支持的压缩方式：${method}`)
    if (data.length !== uncompSize && uncompSize !== 0) throw new Error(`zip 条目大小不符：${name}`)
    entries.set(name, data)
  }
  return entries
}

function safePackPath(root, rel) {
  const raw = String(rel ?? '').replace(/\\/g, '/')
  if (raw === '' || raw.startsWith('/') || /^[A-Za-z]:/.test(raw) || raw.split('/').includes('..')) {
    throw new Error(`记忆包内路径不安全：${rel}`)
  }
  const target = resolve(root, ...raw.split('/'))
  if (!insideRoot(target, root)) throw new Error(`记忆包内路径越界：${rel}`)
  return target
}

async function readPack(inputPath) {
  const abs = resolve(String(inputPath ?? ''))
  const info = await stat(abs).catch(() => null)
  if (info === null) throw new Error(`找不到记忆包：${abs}`)
  if (info.isDirectory()) {
    const manifestPath = join(abs, 'manifest.json')
    const manifestText = await readFile(manifestPath, 'utf8').catch(() => {
      throw new Error('文件夹记忆包根目录缺少 manifest.json。')
    })
    const manifest = JSON.parse(manifestText)
    return {
      kind: 'folder',
      manifest,
      async read(rel) {
        return readFile(safePackPath(abs, rel), 'utf8')
      },
    }
  }
  if (info.isFile() && /\.zip$/i.test(abs)) {
    const entries = parseZipEntries(await readFile(abs))
    let manifestKey = entries.has('manifest.json') ? 'manifest.json' : null
    if (manifestKey === null) {
      const candidates = [...entries.keys()].filter((k) => k.toLowerCase().endsWith('/manifest.json'))
      if (candidates.length > 0) manifestKey = candidates.sort((a, b) => a.length - b.length)[0]
    }
    if (manifestKey === null) throw new Error('zip 记忆包里缺少 manifest.json。')
    const prefix = manifestKey === 'manifest.json' ? '' : manifestKey.slice(0, -'manifest.json'.length)
    const manifest = JSON.parse(entries.get(manifestKey).toString('utf8'))
    return {
      kind: 'zip',
      manifest,
      async read(rel) {
        const key = `${prefix}${String(rel).replace(/\\/g, '/')}`
        if (!entries.has(key)) throw new Error(`zip 里找不到文件：${rel}`)
        return entries.get(key).toString('utf8')
      },
    }
  }
  throw new Error('记忆包只能是文件夹或 .zip 文件。')
}

export async function importPack(inputPath, options = {}) {
  const memoryDir = options.memoryDir ?? globalMemoryDir()
  const pack = await readPack(inputPath)
  const manifest = pack.manifest
  if (manifest === null || typeof manifest !== 'object') throw new Error('manifest.json 不是对象。')
  if (manifest.format !== PACK_FORMAT) throw new Error(`manifest.format 必须是 ${PACK_FORMAT}。`)
  if (!Array.isArray(manifest.entries)) throw new Error('manifest.entries 必须是数组。')
  const source = String(manifest.source ?? 'memory-pack').trim() || 'memory-pack'
  const packId = shortHash(JSON.stringify(manifest))
  const importedAt = new Date().toISOString()
  await mkdir(memoryDir, { recursive: true })
  const existing = await listMemoryEntries(memoryDir)
  const imported = []
  const duplicates = []
  const conflicts = []
  const skipped = []

  for (const rawEntry of manifest.entries) {
    const entry = typeof rawEntry === 'string' ? { file: rawEntry } : (rawEntry ?? {})
    const file = String(entry.file ?? '').replace(/\\/g, '/')
    try {
      const content = entry.content !== undefined ? String(entry.content) : await pack.read(file)
      const parsed = splitFrontmatter(content)
      const title = String(entry.title ?? parsed.meta.name ?? parsed.meta.title ?? titleOf(content, basename(file))).trim()
      if (title === '') throw new Error('标题为空')
      const body = parsed.body.trim()
      if (body === '') throw new Error('正文为空')
      const layer = normalizeLayer(entry.layer ?? parsed.meta.layer, 'cold')
      const tags = [...new Set([
        ...normalizeTags(parsed.meta.tags),
        ...normalizeTags(entry.tags),
        'imported',
        source,
      ])]
      const description = String(entry.description ?? parsed.meta.description ?? firstLine(body)).trim()
      const titleKey = normalizeTitle(title)
      const bodyKey = normalizeText(body)
      const titleMatch = existing.find((e) => normalizeTitle(e.title) === titleKey)
      if (titleMatch !== undefined) {
        if (normalizeText(titleMatch.body) === bodyKey) {
          duplicates.push({ title, file, existing: titleMatch.file, reason: '同名同内容' })
        } else {
          conflicts.push({ title, file, existing: titleMatch.file, reason: '同名但内容不同，未覆盖' })
        }
        continue
      }
      const bodyMatch = existing.find((e) => normalizeText(e.body) === bodyKey)
      if (bodyMatch !== undefined) {
        duplicates.push({ title, file, existing: bodyMatch.file, reason: '内容相同' })
        continue
      }
      const base = `${slugify(title)}-${shortHash(`${title}\n${body}`)}`
      let filename = `${base}.md`
      let counter = 2
      while (await stat(join(memoryDir, filename)).catch(() => null) !== null) {
        filename = `${base}-${counter}.md`
        counter += 1
      }
      const target = join(memoryDir, filename)
      if (!insideRoot(target, memoryDir)) throw new Error('写入路径越界')
      const text = composeMemoryFile({ title, description, layer, tags, source, importedAt, packId, body })
      await writeFile(target, text, { encoding: 'utf8', flag: 'wx' })
      const written = { file: filename, title, layer, tags, chars: body.length }
      imported.push(written)
      existing.push({ file: filename, title, body, layer, tags })
    } catch (error) {
      skipped.push({ file, reason: String(error?.message ?? error) })
    }
  }

  return {
    ok: true,
    pack: { kind: pack.kind, source, format: manifest.format, version: manifest.version ?? 1, entries: manifest.entries.length, packId },
    imported,
    duplicates,
    conflicts,
    skipped,
    memoryDir,
  }
}

// ---------------------------------------------------------------------------
// 插件入口
// ---------------------------------------------------------------------------

function json(res, status, payload) {
  const text = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(text)
}

function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolvePromise) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        req.destroy()
        resolvePromise(null)
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolvePromise(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        resolvePromise(null)
      }
    })
    req.on('error', () => resolvePromise(null))
  })
}

function nextScanAt(settings) {
  if (!settings.enabled) return null
  const base = settings.lastScanAt === null ? Date.now() : Date.parse(settings.lastScanAt)
  if (!Number.isFinite(base)) return new Date().toISOString()
  return new Date(base + settings.intervalDays * 86400000).toISOString()
}

function due(settings, now = Date.now()) {
  if (!settings.enabled) return false
  if (settings.lastScanAt === null) return true
  const last = Date.parse(settings.lastScanAt)
  if (!Number.isFinite(last)) return true
  return now - last >= settings.intervalDays * 86400000
}

export function apply(ctx) {
  const store = new SettingsStore(join(dshHome(), STORE_FILE))
  const reportPath = join(dshHome(), REPORT_FILE)
  const settingsReady = store.load()
  const logger = ctx.logger ?? console
  let report = null
  let scanning = false

  async function loadReport() {
    if (report !== null) return report
    try {
      report = JSON.parse(await readFile(reportPath, 'utf8'))
    } catch {
      report = null
    }
    return report
  }

  async function scanAndSave() {
    if (scanning) throw new Error('已有扫描正在进行，请稍等。')
    scanning = true
    try {
      await settingsReady
      const settings = store.get()
      const next = await buildReport(settings)
      report = next
      await mkdir(dirname(reportPath), { recursive: true })
      const tmp = `${reportPath}.${process.pid}.tmp`
      await writeFile(tmp, `${JSON.stringify(next, null, 2)}\n`, { encoding: 'utf8' })
      await rename(tmp, reportPath)
      await store.save({ lastScanAt: next.generatedAt })
      return next
    } finally {
      scanning = false
    }
  }

  async function checkDue() {
    await settingsReady
    if (!due(store.get())) return
    try {
      const next = await scanAndSave()
      logger.info?.('memory-confluence：定时扫描完成，%d 条', next.totals.entries)
    } catch (error) {
      logger.warn?.('memory-confluence：定时扫描失败', error)
    }
  }

  // 定时：插件内 60 秒检查一次；DSH 关着时不会运行，下次启动会补。
  ctx.effect(() => {
    const timer = setInterval(() => { void checkDue() }, 60000)
    timer.unref?.()
    return () => clearInterval(timer)
  }, 'dsh-memory-confluence: scan timer')

  queueMicrotask(() => { void checkDue() })

  ctx.effect(() => ctx.tools.register({
    name: 'memory_confluence_scan',
    description: '只读扫描已配置的本地记忆源（支持 DS Bot、WorkBuddy、Claude Code、Codex、Pi、ZCode、Qoder 和通用 Markdown 目录），生成差异报告；不修改任何源文件，不自动合并冲突。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute() {
      const next = await scanAndSave()
      return `扫描完成：${next.totals.entries} 条，冲突 ${next.totals.conflicts}，重复 ${next.totals.duplicates}。报告已保存到本机。`
    },
  }), 'dsh-memory-confluence: scan tool')

  ctx.effect(() => ctx.tools.register({
    name: 'memory_pack_import',
    description: '导入统一记忆包（文件夹或 zip，需含 manifest.json 和 Markdown）。只写入本机记忆台；同名不同内容只报告冲突，不覆盖。',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: '记忆包文件夹或 .zip 的本地绝对路径' } },
      required: ['path'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(args) {
      const result = await importPack(String(args.path ?? ''))
      return `导入完成：新写入 ${result.imported.length} 条，重复 ${result.duplicates.length}，冲突 ${result.conflicts.length}，跳过 ${result.skipped.length}。`
    },
  }), 'dsh-memory-confluence: import tool')

  const loopbackOnly = (req) => {
    const addr = req.socket?.remoteAddress ?? ''
    return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1' || addr === ''
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    handler: async (req, res) => {
      try {
        if (!loopbackOnly(req)) {
          json(res, 403, { error: 'loopback-only' })
          return
        }
        const method = (req.method ?? 'GET').toUpperCase()
        const url = new URL(req.url ?? '/', 'http://dsh.internal')
        const path = url.pathname.slice(ROUTE_PREFIX.length).replace(/^\/+/, '')

        if (path === 'discover' && method === 'GET') {
          const result = await discoverSources()
          json(res, 200, result)
          return
        }

        if (path === 'browse' && method === 'GET') {
          const requested = url.searchParams.get('path')
          const base = requested !== null && requested.trim() !== '' ? resolve(requested.trim()) : homedir()
          const info = await stat(base).catch(() => null)
          if (info === null || !info.isDirectory()) {
            json(res, 400, { error: 'not-directory', message: `不是文件夹：${base}` })
            return
          }
          const list = await readdir(base, { withFileTypes: true }).catch(() => [])
          const dirs = list
            .filter((entry) => entry.isDirectory() && !['node_modules', '.git'].includes(entry.name))
            .map((entry) => ({ name: entry.name, path: join(base, entry.name) }))
            .sort((a, b) => a.name.localeCompare(b.name))
            .slice(0, 300)
          const parent = dirname(base) === base ? null : dirname(base)
          json(res, 200, { path: base, parent, dirs })
          return
        }

        if (path === 'snapshot' && method === 'GET') {
          await settingsReady
          const settings = store.get()
          const currentReport = await loadReport()
          json(res, 200, { settings, report: currentReport, nextScanAt: nextScanAt(settings), memoryDir: globalMemoryDir(), dshHome: dshHome() })
          return
        }

        if (path === 'settings' && method === 'PUT') {
          const body = await readBody(req)
          if (body === null || typeof body !== 'object') {
            json(res, 400, { error: 'invalid-json' })
            return
          }
          await settingsReady
          const settings = await store.save(body)
          json(res, 200, { ok: true, settings, nextScanAt: nextScanAt(settings) })
          return
        }

        if (path === 'scan' && method === 'POST') {
          const next = await scanAndSave()
          json(res, 200, { ok: true, report: next, settings: store.get(), nextScanAt: nextScanAt(store.get()) })
          return
        }

        if (path === 'import' && method === 'POST') {
          const body = await readBody(req)
          if (body === null || typeof body !== 'object') {
            json(res, 400, { error: 'invalid-json' })
            return
          }
          const result = await importPack(String(body.path ?? ''))
          json(res, 200, result)
          return
        }

        json(res, 404, { error: 'not-found' })
      } catch (error) {
        logger.warn?.('memory-confluence：请求失败', error)
        json(res, 500, { error: 'internal-error', message: String(error?.message ?? error) })
      }
    },
  }), 'dsh-memory-confluence: routes')

  return () => {
    // 定时器与路由由 ctx.effect 清理。
  }
}
