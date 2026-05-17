# EasyClaw 项目架构文档

## 1. 项目概述

EasyClaw 是一个**企业级 AI 多通道网关桌面客户端**，由北京灵豹智能科技有限公司开发。底层基于开源项目 OpenClaw，通过 Electron 封装为 macOS 桌面应用，面向企业用户提供统一的 AI Agent 接入和管理能力。

- **产品名称**：EasyClawCN
- **当前版本**：1.3.51.541
- **Electron 版本**：36.9.5
- **底层网关**：OpenClaw 2026.4.14
- **支持平台**：macOS x64（DMG 内同时包含 arm64 二进制）
- **最低系统要求**：macOS 11.0

## 2. 整体架构

```
┌─────────────────────────────────────────────────────────────┐
│                      DMG 安装包                              │
│  ┌───────────────────────────────────────────────────────┐  │
│  │                  easyclaw.app                          │  │
│  │  ┌─────────────────────────────────────────────────┐  │  │
│  │  │          Electron 壳层 (app.asar)                │  │  │
│  │  │  ┌───────────┐ ┌───────────┐ ┌──────────────┐  │  │  │
│  │  │  │ 主进程     │ │ Preload   │ │ 渲染进程      │  │  │  │
│  │  │  │ (bytenode │ │ (明文 JS) │ │ (远程 Web UI) │  │  │  │
│  │  │  │  字节码)   │ │           │ │              │  │  │  │
│  │  │  └─────┬─────┘ └─────┬─────┘ └──────┬───────┘  │  │  │
│  │  │        │             │              │          │  │  │
│  │  │        │    IPC 桥接  │              │          │  │  │
│  │  │        └─────────────┘              │          │  │  │
│  │  └─────────────────────────────────────┼──────────┘  │  │
│  │                                        │              │  │
│  │  ┌─────────────────────────────────────┼──────────┐  │  │
│  │  │         OpenClaw 网关 (gateway.asar) │          │  │  │
│  │  │  ┌──────────┐ ┌──────────┐ ┌───────┴───────┐  │  │  │
│  │  │  │ 模型路由  │ │ 渠道管理  │ │ 技能系统      │  │  │  │
│  │  │  ├──────────┤ ├──────────┤ ├───────────────┤  │  │  │
│  │  │  │ Agent管理 │ │ 消息处理  │ │ ClawHub 集成  │  │  │  │
│  │  │  ├──────────┤ ├──────────┤ ├───────────────┤  │  │  │
│  │  │  │ 会话管理  │ │ 认证授权  │ │ 工具执行      │  │  │  │
│  │  │  └──────────┘ └──────────┘ └───────────────┘  │  │  │
│  │  └───────────────────────────────────────────────┘  │  │
│  │                                                      │  │
│  │  ┌───────────────────────────────────────────────┐  │  │
│  │  │  运行时依赖 (Resources/)                       │  │  │
│  │  │  ├── tools/node/     (Node.js 24 运行时)      │  │  │
│  │  │  ├── tools/python/   (Python 3 运行时)        │  │  │
│  │  │  ├── cfmind/skills/  (内置技能包)              │  │  │
│  │  │  ├── cfmind/data/    (默认配置模板)            │  │  │
│  │  │  ├── locales/        (14 种语言)              │  │  │
│  │  │  ├── prebuilds/      (原生 Node 模块)          │  │  │
│  │  │  ├── mcp/            (MCP 工具)               │  │  │
│  │  │  └── tools/data/     (浏览器插件包)            │  │  │
│  │  └───────────────────────────────────────────────┘  │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

### 架构分层

| 层级 | 组件 | 职责 | 代码状态 |
|------|------|------|---------|
| Electron 壳 | 主进程 (main/) | 窗口管理、系统托盘、权限、更新 | ❌ 字节码 |
| Electron 壳 | Preload (preload/) | IPC 桥接，暴露 30+ API | ✅ 明文 |
| Electron 壳 | 渲染进程 | 加载远程 Web UI | ✅ 占位 HTML |
| 网关核心 | OpenClaw (gateway.asar) | AI 引擎、模型路由、渠道管理 | ✅ 编译后 JS |
| 运行时 | Node.js 24 + Python 3 | 脚本执行、技能运行 | ⚠️ 二进制 |
| 原生模块 | .node 文件 | 文件锁、睡眠阻止 | ❌ 编译产物 |

## 3. Electron 壳层设计

### 3.1 主进程 (不可读，字节码保护)

- 入口：`dist/batch/cn-enterprise-xxx/main/index.js` → 加载 `index.jsc` (V8 字节码)
- 使用 `bytenode` 编译，Node.js 运行时解释执行
- 职责：
  - 窗口生命周期管理
  - 系统托盘图标
  - macOS 权限请求（辅助功能、屏幕录制、完全磁盘访问）
  - 自动更新检查 (Squirrel.framework)
  - 与 OpenClaw 网关子进程通信
  - 本地配置管理

### 3.2 Preload 脚本 (明文，约 850 行)

暴露 `window.electronAPI` 对象，提供以下 API 分类：

```
electronAPI
├── config        # 配置读写 (getTryno, getLanguage, getAll)
├── version       # 版本信息
├── gateway       # 网关状态 (getStatus, isRunning)
├── window        # 窗口控制 (minimize, maximize, close, openDevTools, openLogin)
├── script/shell  # 脚本执行、外部链接、文件操作
├── clipboard     # 剪贴板 (getFilePaths, getText, getImage)
├── dialog        # 文件对话框
├── screenshot    # 屏幕截图
├── screenBorder  # 屏幕边框提示
├── permission    # macOS 权限
├── fileDrop      # 文件拖拽
├── update        # 应用更新
├── feishu        # 飞书扫码登录
├── dingtalk      # 钉钉扫码登录
├── files         # 文件读写
├── web           # 网络代理
├── fileExplorer  # 本地文件浏览器
├── skill         # 技能管理 (list/get/delete/set/upload/add/update/exportZip...)
├── sessionAlias  # 会话别名
├── backup        # 备份恢复
├── logs          # 日志导出
├── agent         # Agent 管理 (list/create/delete/update)
└── bot           # Bot 市场 (list/create/delete/toggle/get)
```

同时注入 `window.external.CallRequest` 和 `window.external.clientCallRegister`，兼容旧版客户端 API。

### 3.3 渲染进程

- 仅一个空 HTML 占位符
- 实际 UI 由远程 Web 或网关提供的 Control UI 承载
- Control UI 端口：`http://127.0.0.1:18789/` (默认)

## 4. OpenClaw 网关设计

### 4.1 核心架构

网关是一个独立的 Node.js 进程，入口 `openclaw.mjs` → `dist/entry.js`。

```
openclaw.mjs
├── Node 版本检查 (≥22.12)
├── 编译缓存启用
├── CLI 解析 (--profile, --container)
├── 进程重生处理
└── dist/entry.js (核心引擎)
    ├── 配置加载 (easyclaw.json)
    ├── 启动认证 (token/密码生成)
    ├── 渠道插件加载
    ├── 模型目录加载
    ├── 技能系统初始化
    ├── Agent 初始化
    ├── HTTP/WebSocket 服务启动
    └── 消息循环
```

### 4.2 模块依赖

核心依赖（从 package.json 提取）：

| 类别 | 依赖 | 用途 |
|------|------|------|
| 模型提供商 | openai, @anthropic-ai/sdk, @google/genai, @aws-sdk/client-bedrock | 多模型接入 |
| 消息渠道 | grammy, @whiskeysockets/baileys, @slack/bolt, @line/bot-sdk, dingtalk-stream, @larksuiteoapi/node-sdk, @wecom/aibot-node-sdk, matrix-js-sdk, nostr-tools, discord-api-types | 多渠道消息 |
| MCP | @modelcontextprotocol/sdk | Model Context Protocol |
| Agent 框架 | @mariozechner/pi-agent-core, @mariozechner/pi-ai, @mariozechner/pi-coding-agent | AI Agent 引擎 |
| 浏览器 | playwright-core, @mozilla/readability, linkedom, jsdom | 网页抓取/自动化 |
| 文档处理 | pdfjs-dist, mammoth, sharp, turndown, jszip | 文件解析 |
| 语音 | node-edge-tts, silk-wasm, opusscript, mpg123-decoder | TTS/ASR |
| 向量搜索 | @lancedb/lancedb, sqlite-vec | 记忆/RAG |
| 数据校验 | zod, @sinclair/typebox, ajv | 配置/schema |
| 服务框架 | express, hono, ws | HTTP/WebSocket |

## 5. 登录与认证系统

### 5.1 认证架构

```
┌─────────────────────────────────────────────────────────┐
│                    认证层次                              │
│  ┌───────────────────────────────────────────────────┐  │
│  │  1. Gateway 本地认证 (token/password)              │  │
│  │     - 自动生成随机 token (首次启动)                │  │
│  │     - 存储于 easyclaw.json gateway.auth.token      │  │
│  └───────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────┐  │
│  │  2. EasyClaw 用户认证 (uid + token)                │  │
│  │     - 云账号登录后下发                             │  │
│  │     - 存储于 identity/easyclaw-userinfo.json       │  │
│  │     - 请求自动注入 x-auth-uid / x-auth-token 头    │  │
│  └───────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────┐  │
│  │  3. 设备配对认证 (Ed25519 密钥对)                  │  │
│  │     - 存储于 identity/device.json                  │  │
│  │     - identity/device-auth.json (operator token)   │  │
│  │     - devices/paired.json (已配对设备列表)         │  │
│  └───────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────┐  │
│  │  4. 渠道认证 (OAuth/二维码/API Key)                │  │
│  │     - auth-profiles/ 存储各渠道凭证                │  │
│  │     - 支持 OAuth token 刷新                        │  │
│  └───────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────┐  │
│  │  5. 模型提供商认证 (API Key/OAuth)                 │  │
│  │     - 由 EasyClaw 后端托管，客户端不持有真实 key   │  │
│  │     - 请求通过 EasyClaw 后端代理                   │  │
│  └───────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

### 5.2 登录流程

```
首次启动
  │
  ├─→ Gateway 启动
  │     └─→ 无 token → 自动生成 24字节随机 token
  │           └─→ 持久化到 easyclaw.json
  │
  ├─→ 用户登录 EasyClaw 账号
  │     └─→ 设备授权 (device-auth)
  │           └─→ 生成 Ed25519 密钥对
  │           └─→ 云端下发 uid + token
  │           └─→ 存储到 easyclaw-userinfo.json
  │
  └─→ 渠道登录（可选）
        ├─→ WhatsApp: 二维码扫描 (login-qr.js)
        ├─→ 飞书: OAuth
        ├─→ 钉钉: OAuth
        ├─→ 企业微信: OAuth
        └─→ Telegram: Bot Token
```

### 5.3 认证头注入

```javascript
// 每次模型请求自动注入
headers["x-auth-uid"] = uid;
headers["x-auth-token"] = token;
headers["x-session-id"] = sessionId;
headers["x-run-id"] = runId;
headers["x-language"] = language;  // 自动检测
```

## 6. 模型配置系统

### 6.1 模型托管模式

EasyClaw 使用**后端托管模型**模式：

```
客户端                         EasyClaw 后端                  模型提供商
  │                               │                              │
  │── x-auth-uid + x-auth-token ──→│                              │
  │── 请求模型调用 ──────────────→│                              │
  │                               │── 真实 API Key ────────────→│
  │                               │←── 模型响应 ─────────────────│
  │←── 代理响应 ─────────────────│                              │
```

- 客户端的 `apiKey` 设为 `easyclaw-placeholder`（占位符）
- 真实 API Key 由 EasyClaw 后端持有
- 后端地址：`https://aibot-srv.easyclaw.cn` (国内) / `https://aibot-srv.easyclaw.com` (国际)
- 模型列表由后端统一管理，客户端无需配置

### 6.2 模型配置结构

```json
{
  "models": {
    "mode": "replace",
    "providers": {
      "easyclaw": {
        "baseUrl": "https://aibot-srv.easyclaw.cn",
        "apiKey": "easyclaw-placeholder",
        "models": [
          {
            "id": "qwen.qwen3.5-plus",
            "name": "qwen.qwen3.5-plus",
            "api": "openai-completions",
            "reasoning": false,
            "input": ["text", "image"],
            "contextWindow": 200000,
            "maxTokens": 50000
          }
        ]
      }
    }
  },
  "agents": {
    "defaults": {
      "model": { "primary": "easyclaw/qwen.qwen3.5-plus" },
      "imageModel": { "primary": "easyclaw/bytepluses.seed-1.8" },
      "memorySearch": { "provider": "easyclaw", "model": "text-embedding-3-small" },
      "compaction": { "model": "easyclaw/qwen.qwen3.5-plus" }
    }
  }
}
```

### 6.3 模型合并逻辑

```
内置默认模型 (provider-id.js buildEasyclawDefaultProvider)
    │
    ├─ Claude Sonnet 4.5 (anthropic-messages)
    ├─ Gemini 3 Pro (google-generative-ai)
    ├─ Gemini 3 Flash (google-generative-ai)
    └─ GPT-5.2 (azure-openai-responses)
    │
    ▼ 与用户配置合并 (models-config.js mergeProviderModels)
    │
    ├─ 用户配置的 contextWindow 优先
    ├─ 已有的 API Key 保留（非占位符）
    └─ 已有的 baseUrl 保留
    │
    ▼
运行时模型目录
```

### 6.4 动态模型切换

- 支持运行时切换模型（`/model` 命令）
- 不同 Agent 可使用不同模型
- 不同渠道可绑定不同模型
- 支持 thinking level: `off | minimal | low | medium | high | xhigh`

## 7. 技能系统

### 7.1 技能来源架构

```
┌────────────────────────────────────────────────────────┐
│                    技能加载优先级                        │
│  ┌──────────────────────────────────────────────────┐  │
│  │  1. extraDirs         (配置中的额外目录)          │  │
│  │  2. bundled           (DMG 预装 cfmind/skills/)   │  │
│  │  3. managed           (~/.easyclaw/skills/)       │  │
│  │  4. personal          (~/.agents/skills/)         │  │
│  │  5. project           (<workspace>/.agents/skills/)│  │
│  │  6. workspace         (<workspace>/skills/)       │  │
│  │  7. plugins           (插件提供的技能目录)         │  │
│  └──────────────────────────────────────────────────┘  │
│                                                        │
│  同名技能按优先级覆盖（数字越大优先级越高）              │
└────────────────────────────────────────────────────────┘
```

### 7.2 技能包结构

```
skills/<skill-name>/
├── SKILL.md           ← AI 读取的能力描述（YAML frontmatter + Markdown）
│   ───
│   name: browser-tool
│   description: ...
│   command-dispatch: tool
│   command-tool: browser_tool
│   disable-model-invocation: false
│   user-invocable: true
│   requires:
│     bins: [python3]
│     env: [BROWSER_API_KEY]
│   install:
│     - kind: brew
│       formula: python@3
│     - kind: node
│       package: playwright
│   ───
│   # Browser Tool
│   ...
├── references/        ← AI 参考文档（Markdown）
├── scripts/           ← 可执行脚本（Python/JS/Shell）
└── .clawhub/          ← ClawHub 安装记录
    ├── origin.json    ← { registry, slug, installedVersion, installedAt }
    └── lock.json      ← 锁文件
```

### 7.3 技能生命周期

```
ClawHub 搜索 (skills.search → searchSkillsFromClawHub)
    │
    ▼
ClawHub 详情 (skills.detail → fetchClawHubSkillDetail)
    │
    ▼
ClawHub 下载 (skills.install → performClawHubSkillInstall)
    │
    ├─→ 下载 ZIP 归档
    ├─→ SHA-256 校验（单个文件 + 整体归档）
    ├─→ 路径安全验证（拒绝 ../、绝对路径、反斜杠等）
    ├─→ 解压到临时目录
    ├─→ 验证 SKILL.md 存在
    ├─→ 安装到 workspace/skills/<slug>/
    ├─→ 写入 .clawhub/origin.json
    └─→ 更新 .clawhub/lock.json
    │
    ▼
技能列表 (skills.status)
    │
    ├─→ 扫描上述 5+ 目录
    ├─→ 解析每个 SKILL.md frontmatter
    ├─→ 按需检查 (eligibility: OS/bins/env/config)
    ├─→ 去重合并
    └─→ 返回技能状态列表
    │
    ▼
技能命令注册
    │
    ├─→ sanitizeSkillCommandName (转小写、去特殊字符)
    ├─→ resolveUniqueSkillCommandName (去重加后缀)
    └─→ 注册为本地命令（如 /browser-tool）
```

### 7.4 内置技能列表

DMG 预装在 `cfmind/skills/` 的技能：

| 技能 | 用途 |
|------|------|
| browser-tool | Playwright 浏览器自动化 |
| create-skill | 创建新技能向导 |
| daily-news-briefing | 每日新闻摘要 |
| docx | Word 文档处理 |
| find-skill | 搜索技能 |
| frontend-design-fusion | 前端设计生成 |
| image-gen | 图片生成 |
| mcporter | MCP 工具搬运 |
| multi-search-engine | 多搜索引擎 |
| pdf | PDF 文档处理 |
| self-improving-agent | 自我改进 Agent |
| tts-asr | 语音合成/识别 |
| video-gen | 视频生成 |
| web-extract | 网页内容提取 |
| wechat-common | 微信通用工具 |
| xlsx | Excel 表格处理 |

### 7.5 ClawHub 技能市场

- **搜索**：`searchSkillsFromClawHub({ query, limit })` → ClawHub API
- **详情**：`fetchClawHubSkillDetail({ slug })` → ClawHub API
- **安装**：`installSkillFromClawHub({ slug, version, force })` → 下载 ZIP → 验证 → 解压
- **更新**：`updateSkillsFromClawHub({ slug })` → 检查版本 → 下载新版本
- **安全验证**：
  - ZIP 大小 ≤ 256MB
  - 文件数 ≤ 50000
  - 单文件大小限制
  - 总解压大小限制
  - SHA-256 文件级校验
  - `_meta.json` slug/version 一致性校验
  - 路径安全检查

## 8. Agent/Bot（数字员工）系统

### 8.1 Agent 结构

```
~/.easyclaw/agents/<agent-id>/
├── easyclaw.json          ← Agent 专属配置
├── auth-store.json        ← 认证凭证
├── sessions/              ← 会话记录
└── workspace/<agent-id>/
    ├── AGENTS.md          ← 行为规则
    ├── SOUL.md            ← 性格定义
    ├── BOOTSTRAP.md       ← 首次启动引导
    ├── TOOLS.md           ← 工具说明
    ├── HEARTBEAT.md       ← 心跳任务
    ├── IDENTITY.md        ← Agent 身份
    ├── USER.md            ← 用户信息
    ├── MEMORY.md          ← 长期记忆
    ├── skills/            ← Agent 专属技能
    └── memory/            ← 每日记忆 (YYYY-MM-DD.md)
```

### 8.2 Agent 创建流程

```
agents add <name>
    │
    ├─→ 验证 agentId 不重复、非 "main"
    ├─→ 创建 workspace 目录
    │     └─→ 写入 BOOTSTRAP.md、SOUL.md、AGENTS.md 等模板文件
    ├─→ 创建 agent 状态目录 (~/.easyclaw/agents/<id>/)
    ├─→ 可选复制主 Agent 的 auth profiles
    ├─→ 可选配置模型 (promptAuthChoiceGrouped)
    ├─→ 可选配置渠道绑定 (--bind telegram:account1)
    └─→ 写入 easyclaw.json
```

### 8.3 Agent 配置结构

```json
{
  "agents": {
    "defaults": {
      "model": { "primary": "easyclaw/qwen.qwen3.5-plus" },
      "maxConcurrent": 4,
      "skills": [],              // 全局技能白名单
      "contextPruning": { ... },
      "compaction": { ... },
      "heartbeat": { "every": "2h" },
      "subagents": {
        "maxConcurrent": 8,
        "allowAgents": ["*"]     // 允许调用的子 Agent
      }
    },
    "list": [
      {
        "id": "main",
        "default": true,
        "skills": null,          // null = 继承 defaults; [] = 无技能; ["skill1"] = 白名单
        "tools": { "deny": ["group:maindeny"] },
        "subagents": { "allowAgents": ["*"] }
      }
    ]
  }
}
```

### 8.4 Agent → Skill 关系

```
Agent 的 skills 字段是【过滤器/白名单】，不是【包含关系】：

  skills: null/undefined   → 继承 defaults.skills（或不受限）
  skills: []               → 禁止使用任何技能
  skills: ["browser-tool", "pdf"] → 仅允许使用这两个技能

技能的物理文件可能在：
  - 全局 managed 目录 (~/.easyclaw/skills/)
  - 全局 bundled 目录 (应用自带)
  - Agent 专属 workspace 目录
  - 插件目录
```

### 8.5 内置子 Agent

```javascript
// 系统预定义的子 Agent
BUILTIN_SUBAGENTS = [
  {
    id: "computer-use",
    name: "Computer Use Agent",
    description: "Operates desktop applications via visual screen interaction",
    systemPrompt: "完整的行为规则...",
    model: "easyclaw/bytepluses.seed-1.8",
    os: ["win32"],
    tools: {
      allow: ["group:subagent", "keyboard_press", "click_at", "type_text", ...]
    }
  }
]
```

### 8.6 Agent 与 Bot 的区别

| | Agent | Bot |
|------|-------|-----|
| 创建方式 | CLI / Web UI 手动创建 | 从 Bot 市场安装 |
| 用途 | 通用 AI 助手 | 特定渠道自动化机器人 |
| 配置 | 灵活，全功能 | 预配置模板 + 渠道绑定 |
| 删除 | 移入回收站 | 直接删除文件 |
| API | `agent:list/create/delete/update` | `bot:list/create/delete/toggle` |

### 8.7 渠道绑定

```javascript
// bindings 配置
{
  "bindings": [
    { "agentId": "dev-helper", "match": { "channel": "telegram", "accountId": "bot1" } },
    { "agentId": "ops-bot",    "match": { "channel": "feishu",    "accountId": "*" } },
    { "agentId": "main",       "match": { "channel": "easyclawapp" } }
  ]
}
```

- `easyclawapp` 渠道自动绑定所有 Agent
- 支持按 `channel:accountId` 精确路由
- 子 Agent 可被主 Agent 通过工具调用委派任务

## 9. 渠道插件系统

### 9.1 已启用的渠道

从默认配置可见，企业版启用：

| 渠道 | 插件 ID | 实现方式 |
|------|---------|---------|
| 飞书 | feishu | WebSocket 长连接 |
| 钉钉 | dingtalk | WebSocket Stream |
| 企业微信 | wecom | 机器人回调 |
| QQ 机器人 | qqbot | WebSocket |
| 浏览器工具 | browser-tool | Playwright CDP |
| EasyClawApp | easyclawapp | 桌面客户端内置 |
| 微信 | openclaw-weixin | 微信协议 |

### 9.2 渠道插件结构

```
extensions/<channel>/
├── skills/<channel>/
│   ├── SKILL.md
│   └── .easyclaw-metadata.json
├── src/
│   ├── inbound/       # 消息接收
│   ├── outbound/      # 消息发送
│   ├── format/        # 格式化
│   └── auth/          # 认证
└── plugin.json        # 插件清单
```

### 9.3 消息处理管道

```
入站消息
  │
  ├─→ 去重检测 (dedupe cache)
  ├─→ 访问控制 (allowFrom 检查)
  ├─→ 提及检测 (mention gating)
  ├─→ 命令解析 (/help, /model, /skill ...)
  ├─→ Session 路由 (按 sender/sessionId/agentId)
  ├─→ Agent 调用
  │     ├─→ 系统提示词构建
  │     ├─→ 技能列表注入
  │     ├─→ 模型请求 (通过 EasyClaw 后端代理)
  │     └─→ 响应流式返回
  ├─→ 消息分块 (chunk, Markdown 表格处理)
  ├─→ 渠道格式化 (Telegram HTML / Discord Markdown / WhatsApp 纯文本)
  └─→ 出站投递
```

## 10. 配置系统

### 10.1 配置文件路径

```
~/.easyclaw/
├── easyclaw.json              ← 主配置
├── identity/
│   ├── device.json            ← Ed25519 密钥对
│   ├── device-auth.json       ← operator token
│   └── easyclaw-userinfo.json ← 用户 uid + token
├── agents/<agent-id>/
│   ├── easyclaw.json          ← Agent 配置
│   └── auth-store.json        ← 认证凭证
├── skills/                    ← 已安装技能 (managed)
├── auth-profiles.json         ← OAuth 凭证缓存
└── devices/
    ├── paired.json            ← 已配对设备
    └── pending.json           ← 待配对设备
```

### 10.2 配置优先级

```
环境变量 > easyclaw.json 显式配置 > Agent 配置 > defaults > 内置默认值
```

### 10.3 关键配置项

```json
{
  "gateway": {
    "port": 10089,             // Gateway HTTP 端口
    "mode": "local",           // local | remote
    "bind": "loopback",        // loopback | lan | any
    "auth": {
      "mode": "token",         // token | password | none
      "token": "<random>"      // 自动生成
    }
  },
  "models": {
    "mode": "replace",         // merge | replace
    "providers": { ... }
  },
  "agents": {
    "defaults": {
      "maxConcurrent": 4,      // 主 Agent 最大并发
      "subagents": {
        "maxConcurrent": 8     // 子 Agent 最大并发
      }
    }
  },
  "channels": {
    "feishu": { "enabled": true, "dmPolicy": "open" },
    "dingtalk": { "enabled": true, "dmPolicy": "open" }
  },
  "plugins": {
    "entries": {
      "browser-tool": { "enabled": true },
      "feishu": { "enabled": true }
    }
  },
  "tools": {
    "web": {
      "search": { "enabled": true, "provider": "easyclaw" }
    },
    "media": {
      "image": { "enabled": true },
      "audio": { "enabled": true }
    }
  }
}
```

## 11. 数据流总结

```
用户消息 (Telegram/飞书/钉钉/WhatsApp/Web)
  │
  ▼
渠道 Plugin (inbound)
  │
  ├─ 去重 │ 访问控制 │ 命令检测
  │
  ▼
Gateway 消息处理
  │
  ├─ Session 路由 → 确定目标 Agent
  ├─ 加载上下文 (会话历史 + MEMORY.md + 技能)
  │
  ▼
Agent 引擎 (@mariozechner/pi-ai)
  │
  ├─ 构建系统提示词 (SOUL.md + AGENTS.md + SKILL.md)
  ├─ 注入可用工具列表
  ├─ 模型请求 (x-auth-uid + x-auth-token → EasyClaw 后端 → 真实模型)
  │
  ▼
流式响应
  │
  ├─ 渠道格式化 (Markdown → Telegram HTML / WhatsApp 文本 / 飞书消息卡片)
  ├─ 分块发送 (超长消息自动拆分)
  │
  ▼
渠道 Plugin (outbound) → 用户收到回复
```

## 12. 目录结构速查

```
DMG 挂载点/
└── easyclaw.app/Contents/
    ├── MacOS/easyclaw                        ← Electron 可执行文件
    ├── Resources/
    │   ├── app.asar                          ← Electron 壳代码（.jsc 字节码）
    │   ├── app.asar.unpacked/node_modules/   ← 原生模块
    │   ├── cfmind/
    │   │   ├── gateway.asar                  ← OpenClaw 网关（编译后 JS）
    │   │   ├── gateway.asar.unpacked/        ← 网关原生依赖
    │   │   ├── skills/                       ← 内置技能
    │   │   ├── data/
    │   │   │   ├── config/
    │   │   │   │   ├── easyclaw.json         ← 默认配置模板
    │   │   │   │   ├── identity/             ← 设备身份
    │   │   │   │   ├── workspace/            ← 默认 workspace 模板
    │   │   │   │   └── agents/main/agent/    ← 默认 Agent 配置
    │   │   │   └── clawd/                    ← 守护进程文档模板
    │   │   └── docs/                         ← 离线文档
    │   ├── tools/
    │   │   ├── node/                         ← Node.js 24 运行时
    │   │   ├── python/                       ← Python 3 运行时
    │   │   ├── mac-clipboard-helper-*        ← 剪贴板原生工具
    │   │   └── data/                         ← 浏览器插件扩展包
    │   ├── prebuilds/darwin-x64/
    │   │   ├── file-lock.node                ← 文件锁原生模块
    │   │   └── sleep-blocker.node            ← 睡眠阻止原生模块
    │   ├── locales/                          ← 14 语言包 (zh-CN, en-US, ja-JP...)
    │   ├── mcp/mcporter.mjs                  ← MCP 工具
    │   ├── tray/iconTemplate.png             ← 托盘图标
    │   ├── icons/icon.icns                   ← 应用图标
    │   ├── images/                           ← 图片资源
    │   ├── app-update.yml                    ← 更新配置
    │   └── build-info.json                   ← 构建信息
    ├── Frameworks/
    │   ├── Electron Framework.framework/     ← Electron 36.9.5
    │   ├── Mantle.framework/                 ← ObjC 模型层
    │   ├── ReactiveObjC.framework/           ← ObjC 响应式编程
    │   └── Squirrel.framework/               ← macOS 自动更新
    └── _CodeSignature/                       ← 代码签名
```

## 13. 技术要点

### 13.1 代码保护

- Electron 主进程使用 `bytenode` 编译为 V8 字节码（`.jsc`），无法直接反编译
- Gateway 代码为编译后 JS（未混淆），可阅读但变量名已被打包工具处理

### 13.2 原生能力

- 文件锁 (`file-lock.node`)：并发安全的文件锁
- 睡眠阻止 (`sleep-blocker.node`)：防止 macOS 在长时间任务中休眠
- 剪贴板助手 (`mac-clipboard-helper-arm64/x86_64`)：原生剪贴板访问
- 7zip 二进制 (`7za`)：跨平台压缩/解压

### 13.3 多语言

支持 14 种语言：de-DE, en-US, es-ES, fr-FR, id-ID, it-IT, ja-JP, ko-KR, pt-BR, ru-RU, th-TH, vi-VN, zh-CN, zh-TW

### 13.4 更新机制

- Electron 端使用 Squirrel.framework 自动更新
- Gateway 端通过 `electron-updater` 检查更新
- 更新 CDN：`https://aibot-install-cdn.easyclaw.cn/public/package/electron`
- 频道：latest

### 13.5 安全机制

- Gateway token 自动生成（`crypto.randomBytes(24)`）
- 配置文件损坏检测与自动修复
- 诊断信息加密上传
- 技能安装 SHA-256 校验
- 路径穿越防护
- 命令执行安全扫描

### 13.6 Bot 模式

支持云主机（Bot）模式，通过环境变量控制：
- `EASYCLAW_BOT_TICKET`：Bot 票据
- `EASYCLAW_BOT_INSTANCE_ID`：实例 ID
- 此模式下 uid/token 不可为空
