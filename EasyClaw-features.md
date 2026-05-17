# EasyClaw 功能参考手册

> 适用版本：1.3.51.541 · 国际版 & 国内版

## 1. 消息渠道

### 1.1 国内版渠道

| 渠道 | 连接方式 | 消息格式 | 群聊策略 |
|------|---------|---------|---------|
| 飞书 (feishu) | WebSocket 长连接 | 消息卡片/Markdown | open |
| 钉钉 (dingtalk) | WebSocket Stream | Markdown | open |
| 企业微信 (wecom) | 机器人回调 | Markdown/文本 | mention |
| QQ机器人 (qqbot) | WebSocket | 文本 | mention |
| 微信 (openclaw-weixin) | 微信协议 | 文本 | - |

### 1.2 国际版渠道（全量 50+ 插件）

| 渠道 | 连接方式 | 备注 |
|------|---------|------|
| Telegram | Bot API (grammy) | 完整 bot 功能 |
| WhatsApp | Baileys 协议 | 二维码登录 |
| Discord | Bot (discord.js) | 丰富交互 |
| Slack | Bolt SDK | 企业级 |
| Signal | signal | 端到端加密 |
| Matrix | matrix-js-sdk | 去中心化 |
| iMessage | bluebubbles | Apple 生态 |
| LINE | @line/bot-sdk | 日本主流 |
| Zalo | zalo | 越南主流 |
| Nostr | nostr-tools | 去中心化社交 |
| IRC | irc | 经典协议 |
| Twitch | twitch | 直播聊天 |
| Microsoft Teams | msteams | 企业协同 |
| Google Chat | googlechat | Google Workspace |
| Mattermost | mattermost | 自托管企业 |
| Nextcloud Talk | nextcloud-talk | Nextcloud 生态 |
| Webhooks | webhooks | 通用 HTTP 回调 |

### 1.3 渠道配置示例

```json
{
  "channels": {
    "telegram": {
      "enabled": true,
      "botToken": "123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11",
      "dmPolicy": "open",
      "groups": { "*": { "requireMention": true } }
    },
    "whatsapp": {
      "enabled": true,
      "dmPolicy": "open",
      "allowFrom": ["+15555550123"]
    }
  }
}
```

## 2. 模型支持

### 2.1 国际主流

| 提供商 | 代表性模型 | api 类型 |
|--------|-----------|----------|
| OpenAI | gpt-5.4, gpt-5.4-mini, gpt-5.4-nano | azure-openai-responses |
| Anthropic | claude.opus-4.7, claude.sonnet-4.6, claude.haiku-4.5 | anthropic-messages |
| Google | gemini-3.1-pro, gemini-3.1-flash-lite | google-generative-ai |
| DeepSeek | deepseek-v4-pro, deepseek-v4-flash | openai-completions |
| Mistral | mistral-large | openai-completions |

### 2.2 中国/亚洲

| 提供商 | 代表性模型 | api 类型 |
|--------|-----------|----------|
| 通义千问 (Qwen) | qwen3.6-plus, qwen3-max, qwen3-coder-plus | openai-completions |
| 字节豆包 (BytePlus) | seed-1.8, seed-2.0-pro, seed-2.0-code | openai-completions |
| Kimi (Moonshot) | kimi-k2.5, kimi-k2.6 | openai-completions |
| MiniMax | m2.5, m2.7 | openai-completions |
| 智谱 (z.ai) | glm-5.0, glm-5.1 | openai-completions |

### 2.3 本地/自托管

| 方式 | 说明 |
|------|------|
| Ollama | `baseUrl: http://localhost:11434` |
| LM Studio | 本地模型服务器 |
| vLLM | 自托管推理 |
| LiteLLM | 统一代理 |
| 自定义 OpenAI 兼容 | 任意兼容端点 |

### 2.4 模型配置

```json
{
  "models": {
    "mode": "replace",
    "providers": {
      "openai": {
        "baseUrl": "https://api.openai.com/v1",
        "apiKey": "sk-xxx",
        "models": [
          { "id": "gpt-4o", "contextWindow": 128000, "api": "openai-completions" }
        ]
      },
      "ollama": {
        "baseUrl": "http://localhost:11434",
        "models": [
          { "id": "llama3.2:latest", "api": "openai-completions" }
        ]
      }
    }
  },
  "agents": {
    "defaults": {
      "model": { "primary": "openai/gpt-4o" }
    }
  }
}
```

## 3. Agent 系统

### 3.1 核心概念

| 概念 | 说明 |
|------|------|
| Agent | 独立的 AI 助手，有自己的 workspace、记忆、性格、技能白名单 |
| 主 Agent (main) | 默认 Agent，处理未匹配渠道的消息 |
| 子 Agent | 由主 Agent 创建/委派，独立运行 |
| Bot | 从 Bot 市场安装的预配置渠道自动化机器人 |

### 3.2 Agent 配置

```json
{
  "agents": {
    "defaults": {
      "model": { "primary": "easyclaw/claude.sonnet-4.6" },
      "maxConcurrent": 4,
      "subagents": {
        "maxConcurrent": 8,
        "allowAgents": ["*"]
      },
      "contextPruning": {
        "mode": "cache-ttl",
        "ttl": "15m",
        "keepLastAssistants": 2
      },
      "compaction": {
        "mode": "safeguard",
        "triggerThresholdTokens": 300000
      },
      "heartbeat": { "every": "2h" }
    },
    "list": [
      {
        "id": "main",
        "default": true,
        "skills": null,
        "subagents": { "allowAgents": ["*"] }
      }
    ]
  }
}
```

### 3.3 Agent workspace 文件

```
workspace/<agent>/
├── AGENTS.md       # 行为规则（每次会话自动读取）
├── SOUL.md         # 性格定义
├── BOOTSTRAP.md    # 首次启动引导（运行后删除）
├── TOOLS.md        # 工具使用说明
├── HEARTBEAT.md    # 心跳任务清单
├── IDENTITY.md     # Agent 身份
├── USER.md         # 用户信息
├── MEMORY.md       # 长期记忆
├── skills/         # Agent 专属技能
└── memory/         # 每日记忆日志 (YYYY-MM-DD.md)
```

## 4. 技能系统

### 4.1 技能来源

| 来源 | 目录 | 说明 |
|------|------|------|
| bundled | `cfmind/skills/`（DMG 预装） | 16 个内置技能 |
| managed | `~/.easyclaw/skills/` | 用户安装 |
| workspace | `<workspace>/skills/` | Agent 专属 |
| personal | `~/.agents/skills/` | 全局个人 |
| project | `<workspace>/.agents/skills/` | 项目级 |
| extra | 自定义路径 | 配置指定 |
| ClawHub | 云端市场 | 搜索/安装/更新 |

### 4.2 内置技能清单（16 个）

| 技能 | 功能 | 触发条件 |
|------|------|---------|
| browser-tool | Playwright 浏览器自动化 | 网页操作、数据抓取 |
| pdf | PDF 读取/创建/合并/拆分 | PDF 文件操作 |
| xlsx | Excel 读写/公式/格式 | Excel 文件操作 |
| docx | Word 创建/编辑/批注 | Word 文件操作 |
| image-gen | 文生图/图生图（Seedream 5.0） | 图片生成需求 |
| video-gen | 文生视频/图生视频（Seedance） | 视频生成需求 |
| tts-asr | 语音合成/识别 | 语音处理需求 |
| web-extract | 60+ 网站数据提取 | 社交/内容网站抓取 |
| multi-search-engine | 多源搜索（百度/微信/集思录） | 信息搜索 |
| daily-news-briefing | 指定主题每日简报 | 新闻摘要 |
| frontend-design-fusion | 前端设计生成 | UI/前端开发 |
| self-improving-agent | 自我改进 Agent | 自动触发 |
| create-skill | 创建/导入新技能 | 技能开发 |
| find-skill | 查找/安装技能 | 技能发现 |
| mcporter | MCP 服务器/工具管理 | MCP 集成 |
| wechat-common | 微信通用工具 | 微信操作 |

### 4.3 技能包结构

```
skills/<name>/
├── SKILL.md           ← AI 读取的能力描述（YAML frontmatter + Markdown）
├── references/        ← 参考文档
├── scripts/           ← 可执行脚本（Python/JS/Shell）
└── .clawhub/          ← ClawHub 安装记录
    ├── origin.json    ← { registry, slug, installedVersion }
    └── lock.json
```

### 4.4 SKILL.md frontmatter 字段

```yaml
---
name: browser-tool
description: 浏览器自动化工具
command-dispatch: tool          # 命令调度方式
command-tool: browser_tool       # 目标工具名
disable-model-invocation: false  # 是否禁止模型自动调用
user-invocable: true             # 是否允许用户直接调用
requires:
  bins: [python3]                # 需要的二进制
  env: [BROWSER_API_KEY]         # 需要的环境变量
  os: [darwin, win32]            # 需要的操作系统
install:                         # 安装方式
  - kind: brew
    formula: python@3
  - kind: node
    package: playwright
---
```

## 5. CLI 命令

### 5.1 顶级命令

| 命令 | 功能 |
|------|------|
| `openclaw onboard` | 首次引导配置 |
| `openclaw agent` | 通过 Gateway 调用 Agent |
| `openclaw agents` | Agent 管理（list/add/bind/unbind/delete） |
| `openclaw dashboard` | 打开 Web 控制台 |
| `openclaw status` | 查看运行状态 |
| `openclaw doctor` | 诊断配置 |
| `openclaw configure` | 交互式配置 |
| `openclaw setup` | 渠道设置向导 |
| `openclaw backup` | 备份/恢复配置 |
| `openclaw reset` | 重置配置 |
| `openclaw devices` | 设备配对管理 |
| `openclaw memory` | 记忆管理 |
| `openclaw wiki` | Wiki 文档操作 |
| `openclaw audit` | 安全审计 |
| `openclaw update` | 检查更新 |
| `openclaw logs` | 日志管理 |

### 5.2 Agent 子命令

```bash
openclaw agents list              # 列出所有 Agent
openclaw agents add <name>         # 创建 Agent
openclaw agents delete <id>        # 删除 Agent
openclaw agents bind               # 添加路由绑定
openclaw agents unbind             # 移除路由绑定
openclaw agents bindings           # 查看路由绑定
openclaw agents set-identity       # 设置 Agent 身份
```

### 5.3 会话内斜杠命令

| 命令 | 功能 |
|------|------|
| `/help` | 帮助 |
| `/status` | 会话状态 |
| `/model <id>` | 切换模型 |
| `/skill <name>` | 调用技能 |
| `/allowlist` | 管理 allowlist |
| `/approve` | 批准执行请求 |
| `/btw` | 旁路提问 |
| `/export-session` | 导出会话为 HTML |
| `/tts` | 控制 TTS |
| `/tasks` | 后台任务列表 |
| `/tools` | 可用工具列表 |
| `/commands` | 命令列表 |
| `/context` | 解释上下文构建 |

## 6. 认证与安全

### 6.1 认证层次

```
1. Gateway 本地认证 (token/password)
   └─ easyclaw.json gateway.auth
2. EasyClaw 用户认证 (uid + token)
   └─ identity/easyclaw-userinfo.json
3. 设备配对认证 (Ed25519 密钥对)
   └─ identity/device.json + identity/device-auth.json
4. 渠道认证 (OAuth/二维码/API Key)
   └─ auth-profiles 存储各渠道凭证
5. 模型提供商认证
   └─ EasyClaw 后端托管，客户端不持有真实 key
```

### 6.2 密钥存储

```
~/.easyclaw/
├── identity/
│   ├── device.json              ← Ed25519 公私钥对
│   ├── device-auth.json         ← operator token + scopes
│   └── easyclaw-userinfo.json   ← uid + token
├── devices/
│   ├── paired.json              ← 已配对设备列表
│   └── pending.json             ← 待配对设备
└── auth-profiles.json           ← OAuth 凭证缓存
```

### 6.3 安全机制

| 机制 | 说明 |
|------|------|
| Gateway token 自动生成 | 首次启动 crypto.randomBytes(24) |
| 弱凭证检测 | 拒绝 `change-me-xxx` 占位符 |
| 技能安装 SHA-256 校验 | 文件级 + ZIP 整体校验 |
| 路径穿越防护 | 技能安装时拒绝 ../、绝对路径 |
| 命令安全扫描 | 检测危险代码模式 |
| 配置文件损坏检测 | 自动修复/诊断 |

## 7. 配置系统

### 7.1 配置文件路径

```
~/.easyclaw/easyclaw.json                     ← 主配置
~/.easyclaw/agents/<id>/easyclaw.json         ← Agent 专属配置
~/.easyclaw/skill-client-settings.json         ← 技能客户端设置
~/.easyclaw/mcp-config.json                    ← MCP 配置
~/.easyclaw/cron/jobs.json                     ← 定时任务
~/.easyclaw/devices/paired.json                ← 设备配对
```

### 7.2 配置优先级

```
环境变量 > easyclaw.json 显式值 > Agent 配置 > defaults > 内置默认值
```

### 7.3 环境变量

| 变量 | 说明 |
|------|------|
| `EASYCLAW_REGION` | `cn` = 国内版, 其他 = 国际版 |
| `EASYCLAW_BOT_TICKET` | Bot 模式票据 |
| `EASYCLAW_BOT_INSTANCE_ID` | Bot 实例 ID |
| `EASYCLAW_APP_LANGUAGE` | 应用语言 |
| `OPENCLAW_GATEWAY_TOKEN` | Gateway token（覆盖配置文件） |
| `OPENCLAW_PROFILE` | 配置 profile |

## 8. 工具与运行时

### 8.1 内嵌运行时

| 工具 | 路径 | 用途 |
|------|------|------|
| Node.js 24 | `tools/node/` | 脚本执行 |
| Python 3 | `tools/python/` | 技能脚本 |
| 7-Zip (7za) | `app.asar.unpacked/.../7za` | 压缩/解压 |
| file-lock.node | `prebuilds/darwin-x64/` | 并发文件锁 |
| sleep-blocker.node | `prebuilds/darwin-x64/` | 阻止 macOS 休眠 |
| mac-clipboard-helper | `tools/` | 系统剪贴板访问 |

### 8.2 浏览器集成

| 功能 | 说明 |
|------|------|
| Playwright | 浏览器自动化（通过 browser-tool 技能） |
| Chrome 扩展 | `gapnolepnkifjliffcifdlmmnlfcicnf` |
| Edge 扩展 | `dnnnpknldmkaejffpeacnanjhmimcecf` |
| CDP 协议 | 直接控制浏览器实例 |
| 扩展握手密钥 | `yuanqiai-secret-f4a7b3c9-...` |

### 8.3 MCP (Model Context Protocol)

- `@modelcontextprotocol/sdk` 集成
- `mcporter` CLI 工具管理 MCP 服务器
- 支持 stdio / HTTP 传输
- 配置文件：`~/.easyclaw/mcp-config.json`

## 9. 更新与诊断

### 9.1 更新机制

| 组件 | 方式 | URL |
|------|------|-----|
| Electron 壳 | Squirrel.framework 自动更新 | `aibot-install-cdn.easyclaw.cn` |
| Gateway | electron-updater | 同上 |
| 技能 | ClawHub API | 云端仓库 |

### 9.2 诊断功能

| 功能 | 说明 |
|------|------|
| `doctor` 命令 | 诊断配置问题 |
| 配置损坏检测 | 自动备份和恢复 |
| 日志收集 | 脱敏后打包上传 |
| 诊断上传 | `aibot-vip-srv.easyclaw.com/client_log/generate_upload_link` |

## 10. 备份与恢复

```bash
# 备份
openclaw backup

# 恢复
openclaw restore

# 配置备份路径
~/.easyclaw/easyclaw.json.bak
```

备份内容：
- 配置文件 (easyclaw.json)
- Auth profiles
- 设备配对信息
- Agent 配置
- 会话记录

## 11. 多语言支持

14 种语言：de-DE, en-US, es-ES, fr-FR, id-ID, it-IT, ja-JP, ko-KR, pt-BR, ru-RU, th-TH, vi-VN, zh-CN, zh-TW

通过 `x-language` 头自动检测和传递。

## 12. 网络端口

| 端口 | 用途 |
|------|------|
| 10089 | Gateway HTTP/WebSocket 服务 |
| 10091 | 内部服务 |
| 10100 | 浏览器扩展控制端口 |
| 10101 | CDP 调试端口 |
| 18789 | Control UI（默认） |
| 39654 | Chrome 扩展中继 |
