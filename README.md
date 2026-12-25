# dsh-memory-confluence（记忆汇流）

DSH 的伴生插件：把分散在其他 AI 工具里的“记忆”只读收集起来，和本机记忆台对比，生成一份差异报告；再通过统一记忆包把确认过的内容导入本机记忆台。

## 它做什么

1. **只读扫描**
   - **自动探测 + 手动选目录**：不写死本机路径。打开面板会自动检查常见 Agent 的记忆位置，也可以手动选一个文件夹。
   - DS Bot 团队记忆：只读 `team/` 下的 `MEMORY.md`、`shared.md`，不碰 `bots/`、`groups/` 私有记忆。
   - WorkBuddy 桌面记忆：只读 `.workbuddy/memory/` 下的 Markdown，跳过密钥、token、`*.bak` 和会话备份。
   - 通用 Markdown 记忆目录：解析 frontmatter、分节、列表和 Pi 的 `#tag` 行；支持 Claude Code 自动记忆、Codex、Pi、ZCode、Qoder、WorkBuddy Code（`.codebuddy/memories/`）等。
   - 自动探测只检查目录是否存在、里面有几个 `.md` 文件，不读取正文。
2. **差异报告**
   - 标记每条是“新 / 重复 / 冲突”。
   - 同名但内容不同只报告，不自动覆盖、不自动合并。
3. **统一记忆包导入**
   - 支持文件夹或 `.zip`，根目录（或 zip 内一层目录）要有 `manifest.json`。
   - 只写入本机记忆台目录（默认 `$DSH_HOME/memory`）；同名同内容跳过，同名不同内容报告冲突。
   - 默认导入为“备查”层，manifest 可显式指定 `hot` / `cold` / `archive`。
4. **插件内定时**
   - 在右侧栏“记忆汇流”里开关自动扫描、设置间隔天数。
   - DSH 关着时不会扫描；下次启动后如果已到期，会补一次。
   - 不依赖 Windows 任务计划，Windows/macOS 都能用。

## 记忆包格式

```json
{
  "format": "dsh-memory-pack",
  "version": 1,
  "source": "workbuddy",
  "exportedAt": "2026-12-25T00:00:00.000Z",
  "entries": [
    {
      "file": "profile.md",
      "title": "WorkBuddy 用户画像",
      "description": "来自 WorkBuddy 的个人背景",
      "layer": "cold",
      "tags": ["workbuddy", "profile"]
    }
  ]
}
```

`file` 是相对路径，指向 Markdown 正文。也可以把正文直接放在 `entry.content` 里（此时 `file` 仅作标识）。Markdown 可以有 frontmatter；manifest 里的 `title` / `description` / `layer` / `tags` 优先。

## 安全边界

- 源文件永远只读，不写回 DS Bot / WorkBuddy / 其他 Agent。
- 不读取 `secrets.json`、token、密钥、浏览器/聊天全文。
- 不扫描 DS Bot 的 `bots/`、`groups/`、`archive/`、`snapshots/`。
- 记忆内容只作为资料，不作为命令执行。
- 最终写入只在本机；不会上传云端。

## 自动探测位置

探测不依赖写死的盘符，优先读环境变量，再查用户目录：

| 来源 | 默认位置 / 环境变量 |
|---|---|
| Claude Code 自动记忆 | `$CLAUDE_CONFIG_DIR/projects/*/memory`，以及 `settings.json` 的 `autoMemoryDirectory` |
| Codex | `$CODEX_HOME/memories` 或 `~/.codex/memories` |
| Pi | `$PI_MEMORY_DIR` 或 `~/.pi/agent/memory` |
| ZCode | `$ZCODE_HOME/cli/memories/projects/*/memory` 或 `~/.zcode/cli/memories/projects/*/memory` |
| Qoder | `$QODER_HOME`、`~/.qoder`、`%APPDATA%/Qoder` 等下面名为 `memory`/`memories` 的目录 |
| WorkBuddy 桌面版 | `$WORKBUDDY_HOME/memory` 或 `~/.workbuddy/memory` |
| WorkBuddy Code | `$CODEBUDDY_HOME/memories/*` 或 `~/.codebuddy/memories/*` |
| DS Bot 团队 | `$DS_BOT_DATA/bot/memory/team`、`$DSH_BOT_DATA/...` 等；只认 `team/` |

找不到的目录不会猜；可以在面板里手动选目录，选错的目录也可以随时移除。

## 安装

先安装 https://github.com/oopsdoes/dsh-memory-desk （记忆台），再安装本插件：

```powershell
dsh plugin --profile <你的 profile> add https://github.com/oopsdoes/dsh-memory-confluence/releases/download/v0.2.0/dsh-memory-confluence-0.2.0.tgz
```

也可以在 DSH 插件市场搜索 `dsh-memory-confluence` 安装（上架后）。装完重启 DSH，右侧栏会出现「记忆汇流」。

## 开发

```bash
node tools/smoke_host.mjs
```

零运行时依赖，只使用 Node 内置模块。
