# REF-01：可复用的架构设计模式

> 从 EasyClaw/OpenClaw 提取，适用于构建同类 AI Agent 网关产品

## 1. 多通道消息路由

### 模式：Channel → Plugin → Router → Agent

```
消息入站
  │
  ▼
Channel Plugin (telegram/whatsapp/feishu/...)
  │ 统一接口：
  │   inbound.onMessage(msg)
  │   outbound.sendReply(msg)
  │
  ▼
Router (路由层)
  │ 规则匹配：
  │   channel + accountId → AgentId
  │   sender → SessionKey
  │
  ▼
Agent (独立 workspace)
  │ 独立记忆、独立模型、独立技能白名单
  │
  ▼
Provider Dispatcher
  │ 统一模型调用接口
  │
  ▼
Channel Plugin → 消息出站
```

### 关键代码模式

```javascript
// 渠道插件注册（约 50+ 渠道）
// reconstructed/gateway/channels/ 下每个渠道一个目录
const channelPlugin = {
  id: "telegram",
  kind: "channel",
  capabilities: ["commands", "inline-buttons", "streaming"],
  
  // 统一入站接口
  onMessage: async (msg) => {
    const envelope = {
      channel: "telegram",
      accountId: msg.botId,
      sender: msg.from.id,
      text: msg.text,
      media: msg.attachments,
      replyTo: msg.replyToMessageId
    };
    await gateway.route(envelope);
  },
  
  // 统一出站接口
  sendReply: async (envelope, reply) => {
    await bot.api.sendMessage(envelope.peerId, reply.text, {
      reply_to_message_id: envelope.replyTo,
      parse_mode: reply.chunks ? undefined : "HTML"
    });
  }
};
```

### 借鉴要点

- **统一入站信封**：所有渠道的消息归一化为 `{ channel, accountId, sender, text, media }` 结构
- **统一出站管道**：回复通过统一管道分发，渠道自己格式化（Telegram HTML / WhatsApp 纯文本）
- **渠道热插拔**：渠道作为插件（plugin）注册，可以在 `plugins.entries` 中启用/禁用

---

## 2. 模型提供商抽象层

### 模式：API Registry + Provider Dispatcher

```
Agent 请求
  │ model: { id: "claude.sonnet-4.6", api: "anthropic-messages" }
  ▼
api-registry (注册表)
  │ map[api] → { stream, streamSimple }
  │
  ├─ "openai-completions"    → OpenAI SDK    → /chat/completions
  ├─ "anthropic-messages"    → Anthropic SDK → /v1/messages
  ├─ "google-generative-ai"  → Google SDK
  └─ "azure-openai-responses" → Azure SDK
  │
  ▼
统一 stream() 函数
  │
  ▼
HTTP 请求 → 模型提供商
```

### 关键代码模式

```javascript
// reconstructed/node_modules/@mariozechner/pi-ai/dist/api-registry.js
const apiProviderRegistry = new Map();

function registerApiProvider(provider, sourceId) {
  apiProviderRegistry.set(provider.api, {
    provider: {
      api: provider.api,
      stream: wrapStream(provider.api, provider.stream),
      streamSimple: wrapStreamSimple(provider.api, provider.streamSimple)
    },
    sourceId
  });
}

function getApiProvider(api) {
  return apiProviderRegistry.get(api)?.provider;
}

// 统一入口
export function stream(model, context, options) {
  const provider = resolveApiProvider(model.api);
  return provider.stream(model, context, options);
}
```

### 借鉴要点

- **API 类型作为 key**：不仅按 provider 区分，更按 `api` 类型（如 `openai-completions`、`anthropic-messages`）注册。不同 provider 可以共享同一 api 类型
- **统一 stream 接口**：所有 provider 返回 `AssistantMessageEventStream`，上层不关心底层差异
- **懒加载**：每个 provider 模块按需动态 import，减少冷启动时间

---

## 3. 技能系统（可扩展的工具生态）

### 模式：多源合并 + 安装验证 + 命令注册

```
技能来源（优先级从低到高）
  1. bundled     (应用内置)
  2. managed     (用户安装)
  3. personal    (~/.agents/skills/)
  4. project     (<workspace>/.agents/skills/)
  5. workspace   (<workspace>/skills/)
  6. plugins     (插件提供)
  7. extras      (自定义路径)
        │
        ▼
同名去重合并（高优先级覆盖）
        │
        ▼
技能状态检查（OS、bins、env、config 依赖）
        │
        ▼
注入 system prompt + 注册为本地命令
```

### 技能包标准格式

```markdown
---
name: browser-tool
description: 浏览器自动化工具
command-dispatch: tool       # 可选：注册为 CLI 命令
command-tool: browser_tool
disable-model-invocation: false
user-invocable: true
requires:
  bins: [python3]
  env: [BROWSER_API_KEY]
install:
  - kind: brew
    formula: python@3
  - kind: node
    package: playwright
---

# Browser Tool

技能的具体说明和用法...
```

### 借鉴要点

- **SKILL.md 即合约**：一个 Markdown 文件定义技能的所有元数据、依赖、安装方式
- **多源合并**：不同来源的同名技能自动合并，支持覆盖
- **安装验证**：下载后 SHA-256 校验，路径安全扫描
- **市场集成**：ClawHub 云端仓库支持搜索/安装/更新

---

## 4. Agent 隔离与委派

### 模式：独立 Workspace + 路由绑定 + 子 Agent 委派

```
config.agents.list = [
  { id: "main",    default: true,  workspace: "~/.easyclaw/workspace/main" },
  { id: "dev",     workspace: "~/projects/dev-workspace" },
  { id: "ops-bot", workspace: "~/.easyclaw/workspace/ops", skills: ["monitor"] }
]

路由绑定：
  telegram:bot1  → main
  telegram:bot2  → dev
  feishu:*       → ops-bot
```

### 关键代码模式

```javascript
// 创建 Agent
await applyAgentConfig(cfg, {
  agentId: "dev",
  name: "Dev Helper",
  workspace: "~/projects/dev-workspace",
  model: "easyclaw/claude.sonnet-4.6",
  skills: ["git", "docker", "python"]  // 白名单
});

// 子 Agent 委派 (主 Agent 运行中)
const result = await spawnSubagent({
  parentSessionKey: "main::session-123",
  subagentId: "dev",
  task: "Check the latest git commits and summarize",
  timeoutMs: 60000
});
```

### 借鉴要点

- **Workspace 隔离**：每个 Agent 独立的文件、记忆、会话目录
- **路由绑定**：`channel:accountId` → Agent，支持精确路由
- **技能白名单**：Agent 的 `skills: ["a", "b"]` 控制可见技能，`skills: []` 禁用所有
- **子 Agent 委派**：主 Agent 可以 spawn 子 Agent 处理独立任务
- **并发控制**：`maxConcurrent: 4`（主 Agent），`subagents.maxConcurrent: 8`

---

## 5. 流式响应管道

### 模式：统一 Event Stream + 渠道格式化

```
模型响应 SSE 流
  │
  ▼
AssistantMessageEventStream
  │ 事件类型：
  │   text_start / text_delta / text_end
  │   thinking_start / thinking_delta / thinking_end
  │   toolcall_start / toolcall_delta / toolcall_end
  │   error / done
  │
  ▼
Reply Pipeline
  │ 1. 分块（超长消息自动拆分）
  │ 2. Markdown 表格转换
  │ 3. 渠道格式化
  │    ├─ Telegram: Markdown → HTML
  │    ├─ WhatsApp: 去除格式、分条发送
  │    └─ 飞书: 消息卡片
  │ 4. 出站投递
  │
  ▼
用户收到回复
```

### 借鉴要点

- **统一事件流**：所有 provider 输出统一的事件类型，与底层模型无关
- **渠道格式化层**：事件流 → 渠道格式化 → 投递，每层独立
- **分块策略**：超长消息自动按 `textChunkLimit` 切分
- **Markdown 降级**：WhatsApp 等不支持 Markdown 的渠道自动转换

---

## 6. 多层认证体系

### 模式：分层认证 + 托管模式

```
第 1 层：Gateway 本地 (token/password)
   └─ 保护本地 API 不被同机其他进程访问

第 2 层：用户认证 (uid + token)
   └─ 标识付费用户，每个请求自动注入 x-auth-uid / x-auth-token

第 3 层：设备认证 (Ed25519 密钥对)
   └─ 标识信任设备，支持设备配对和撤销

第 4 层：渠道认证 (OAuth/二维码/API Key)
   └─ 每个消息渠道独立认证

第 5 层：模型提供商认证（托管模式）
   └─ 后端持有真实 API Key，客户端不接触
```

### 托管模式（SaaS 版）

```
客户端                       后端网关                     模型提供商
  │                            │                            │
  │── x-auth-uid + token ──→  │                            │
  │                            │── 真实 API Key ──────────→│
  │                            │←── 模型响应 ──────────────│
  │←── 代理响应 ──────────────│                            │
  │                            │                            │
  │  计费发生在云端            │                            │
```

### 借鉴要点

- **分层设计**：每层认证独立，可以单独启用/禁用
- **托管模式**：API key 由后端持有，客户端只持有用户 token，安全性高
- **自动 token 生成**：首次启动自动生成 gateway token
- **设备配对**：Ed25519 密钥对 + scoped operator token

---

## 7. 配置管理

### 模式：分层合并 + 热重载

```javascript
// 配置优先级
env > easyclaw.json > agent config > defaults > built-in defaults

// 合并策略
function mergeProviders(implicit, explicit) {
  // provider 级别合并
  for (const [key, explicit] of Object.entries(explicit)) {
    const implicit = out[key];
    out[key] = implicit ? mergeProviderModels(implicit, explicit) : explicit;
  }
  return out;
}

function mergeProviderModels(implicit, explicit) {
  // model 级别合并
  // - 已有 API key 保留（避免被覆盖）
  // - contextWindow/maxTokens 显式优先
  // - headers 合并
}
```

### 借鉴要点

- **合并而非替换**：默认值和用户值合并，敏感字段（API key）不覆盖
- **热重载**：`gateway.reload.mode: "hot"` 配置文件变化时自动重载
- **损坏检测**：配置损坏时自动回退到备份

---

## 8. 插件系统

### 模式：Manifest Registry + 激活控制

```json
// 插件 manifest
{
  "id": "telegram",
  "kind": "channel",
  "format": "bundle",
  "bundleFormat": "claude",
  "bundleCapabilities": ["commands", "inline-buttons"],
  "skills": ["skills/telegram"],
  "commands": ["commands"],
  "providers": ["telegram"]
}
```

```json
// 用户启用/禁用
{
  "plugins": {
    "entries": {
      "telegram": { "enabled": true },
      "whatsapp": { "enabled": false }
    }
  }
}
```

### 借鉴要点

- **插件即目录**：每个插件是一个独立目录，包含 skills/commands/providers
- **manifest 驱动**：通过 manifest 声明能力，无需修改核心代码
- **懒激活**：按需加载插件模块，减少启动开销

---

## 9. 消息去重与幂等

### 模式：Dedupe Cache + Claimable Dedupe

```javascript
// 内存去重（短 TTL）
const recentMessages = createDedupeCache({
  ttlMs: 20 * 60000,  // 20 分钟
  maxSize: 5000
});

// 分布式去重（持久化）
const claimableMessages = createClaimableDedupe({
  ttlMs: 20 * 60000,
  memoryMaxSize: 5000
});

// 使用
const key = `${accountId}:${peerId}:${messageId}`;
const { kind } = await claimableMessages.claim(key);
if (kind === "already-claimed") return;  // 已处理
await processMessage(msg);
await claimableMessages.commit(key);
```

### 借鉴要点

- **两级去重**：内存快速去重 + 持久化防重放
- **Claim 模式**：先 claim 再处理，避免并发重复
- **消息 key**：`accountId:peerId:messageId` 组成唯一标识

---

## 10. 自我改进 Agent（自愈）

### 模式：Heartbeat + Memory + Self-Correction

```
每 2 小时心跳 (HEARTBEAT.md)
  │
  ├─ 读取 SOUL.md + MEMORY.md
  ├─ 检查待办事项
  ├─ 回顾近期对话
  ├─ 更新长期记忆
  └─ 报告结果 (或 HEARTBEAT_OK)

记忆层次
  ├─ 每日日志 (memory/YYYY-MM-DD.md)     ← 原始记录
  └─ 长期记忆 (MEMORY.md)                ← 提炼精华

自我改进技能 (self-improving-agent)
  ├─ 语义记忆 (semantic)
  ├─ 情节记忆 (episodic)
  └─ 工作记忆 (working)
```

### 借鉴要点

- **Agent 自我维护**：定期心跳自动整理记忆、清理旧数据
- **多层记忆**：原始日志 + 提炼记忆，类似人脑的短期/长期记忆
- **BOOTSTRAP.md 机制**：首次启动引导，完成后自动删除
