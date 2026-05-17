# REF-02：核心数据模型

> 从 EasyClaw/OpenClaw 提取，可直接借鉴定义数据结构

## 1. 消息信封（所有渠道归一化后）

```typescript
interface InboundEnvelope {
  channel: string;           // "telegram" | "whatsapp" | "feishu" | ...
  accountId: string;         // 渠道账号 ID
  sender: string;            // 发送者标识 (E.164 / JID / user ID)
  peerId: string;            // 会话对端标识
  text: string;              // 消息正文
  media: MediaAttachment[];  // 附件列表
  replyTo?: string;          // 回复的消息 ID
  timestamp: number;         // 接收时间戳
  groupId?: string;          // 群组 ID（群聊时）
  isGroup: boolean;          // 是否群聊
  forwardedFrom?: string;    // 转发来源
  location?: Location;       // 位置信息
}

interface MediaAttachment {
  url: string;
  mimeType: string;
  fileName?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  durationMs?: number;       // 语音/视频时长
}
```

## 2. 模型记录

```typescript
interface ModelDefinition {
  id: string;                // "claude.sonnet-4.6"
  name?: string;             // 显示名称
  api: string;               // "openai-completions" | "anthropic-messages" | "google-generative-ai" | ...
  provider: string;          // "easyclaw" | "openai" | "anthropic" | ...
  baseUrl?: string;          // API 端点
  apiKey?: string;           // API Key（托管模式下为占位符）
  reasoning: boolean;        // 是否支持推理
  input: string[];           // ["text", "image", "audio"]
  contextWindow: number;     // 上下文窗口大小
  maxTokens: number;         // 最大输出 token
  cost: {
    input: number;           // 输入单价（0 = 托管计费）
    output: number;
    cacheRead: number;
    cacheWrite: number;
  };
  compat?: {
    supportsDeveloperRole?: boolean;
    supportsStore?: boolean;
    maxTokensField?: string; // "max_tokens" | "max_completion_tokens"
    supportsUsageInStreaming?: boolean;
  };
  headers?: Record<string, string>;
}

interface ProviderConfig {
  baseUrl?: string;
  apiKey?: string;
  models: ModelDefinition[];
  headers?: Record<string, string>;
}

interface ModelsConfig {
  mode: "merge" | "replace";
  providers: Record<string, ProviderConfig>;
}
```

## 3. 技能条目

```typescript
interface SkillEntry {
  skill: {
    name: string;            // "browser-tool"
    description: string;     // AI 可读的技能描述
    filePath: string;        // SKILL.md 的绝对路径
    baseDir: string;         // 技能根目录
    source: string;          // "openclaw-bundled" | "openclaw-managed" | "openclaw-workspace" | ...
  };
  frontmatter: SkillFrontmatter;
  metadata: SkillMetadata;
  invocation: SkillInvocation;
  exposure: {
    includeInRuntimeRegistry: boolean;
    includeInAvailableSkillsPrompt: boolean;
    userInvocable: boolean;
  };
}

interface SkillFrontmatter {
  name?: string;
  description?: string;
  "command-dispatch"?: string;   // "tool"
  "command-tool"?: string;       // 目标工具名
  "disable-model-invocation"?: boolean;
  "user-invocable"?: boolean;
  requires?: {
    bins?: string[];
    env?: string[];
    os?: string[];
    config?: string[];
  };
  install?: InstallSpec[];
}

interface InstallSpec {
  kind: "brew" | "node" | "go" | "uv" | "download";
  formula?: string;          // brew formula
  package?: string;          // npm/pip package
  module?: string;           // go module
  url?: string;              // download URL
  bins?: string[];           // 安装后提供的二进制
  os?: string[];             // 限定操作系统
  label?: string;
}

interface SkillMetadata {
  icon?: string;
  customTitle?: string;
  customDescription?: string;
  category?: string;
  serviceId?: string;
  version?: string;
  installedAt?: number;
  skillKey?: string;         // 持久化标识
  requires?: {
    bins?: string[];
    env?: string[];
    anyBins?: string[];
    os?: string[];
    config?: string[];
  };
  install?: InstallSpec[];
}

interface SkillInvocation {
  userInvocable: boolean;
  disableModelInvocation: boolean;
}

// ClawHub 安装记录
interface ClawHubSkillOrigin {
  version: 1;
  registry: string;          // ClawHub API 地址
  slug: string;              // 技能 slug
  installedVersion: string;  // "1.2.3"
  installedAt: number;       // 安装时间戳
}

// 技能锁文件
interface ClawHubSkillsLockfile {
  version: 1;
  skills: Record<string, {
    version: string;
    installedAt: number;
  }>;
}
```

## 4. Agent 配置

```typescript
interface AgentEntry {
  id: string;                // "main" | "dev-helper"
  name?: string;
  default?: boolean;         // 是否为默认 Agent
  model?: string | { primary: string; fallbacks: string[] };
  workspace?: string;        // workspace 目录路径
  agentDir?: string;         // Agent 状态目录
  skills?: string[] | null;  // null=继承defaults, []=禁用, ["a","b"]=白名单
  tools?: {
    allow?: string[];        // 工具白名单
    deny?: string[];         // 工具黑名单
  };
  subagents?: {
    allowAgents?: string[];  // ["*"] 或 ["agent1", "agent2"]
    maxConcurrent?: number;
  };
}

interface AgentsConfig {
  defaults: {
    model: { primary: string; fallbacks: string[] };
    imageModel?: { primary: string };
    models?: Record<string, { alias?: string }>;
    memorySearch?: { provider: string; fallback: string; model: string };
    workspace?: string;
    skills?: string[];
    maxConcurrent?: number;
    contextPruning?: ContextPruningConfig;
    compaction?: CompactionConfig;
    heartbeat?: { every: string };  // "2h"
    subagents?: {
      maxConcurrent: number;
      allowAgents: string[];
    };
  };
  list: AgentEntry[];
}

interface ContextPruningConfig {
  mode: "cache-ttl" | "off";
  ttl: string;               // "15m"
  keepLastAssistants: number;
  softTrimRatio: number;     // 0.2
  hardClearRatio: number;    // 0.35
  minPrunableToolChars: number;
  softTrim?: { maxChars: number; headChars: number; tailChars: number };
  hardClear?: { enabled: boolean };
}

interface CompactionConfig {
  mode: "safeguard" | "off";
  keepRecentTokens: number;
  triggerThresholdRatio: number;   // 0.8
  triggerThresholdTokens: number;  // 300000
  model?: string;
}
```

## 5. 认证凭证

```typescript
// 设备身份
interface DeviceIdentity {
  version: 1;
  deviceId: string;          // SHA-256 哈希
  publicKeyPem: string;      // Ed25519 公钥 PEM
  privateKeyPem: string;     // Ed25519 私钥 PEM
  createdAtMs: number;
}

// 设备授权
interface DeviceAuth {
  version: 1;
  deviceId: string;
  tokens: Record<string, {
    token: string;
    role: string;            // "operator"
    scopes: string[];        // ["operator.admin", "operator.approvals", "operator.pairing"]
    updatedAtMs: number;
  }>;
}

// 用户认证
interface EasyClawUserInfo {
  uid: string;               // 云账号 UID
  token: string;             // 云账号 token
  updatedAtMs: number;
}

// 认证 profile
interface AuthProfile {
  type: "oauth" | "token";
  provider: string;
  // OAuth 类型
  access?: string;
  refresh?: string;
  expires?: number;
  email?: string;
  displayName?: string;
  managedBy?: string;        // "codex-cli" | undefined
  // Token 类型
  token?: string;
}

// 配对设备
interface PairedDevice {
  deviceId: string;
  publicKey: string;
  platform: string;          // "Win32" | "Darwin" | "Linux"
  clientId: string;          // "openclaw-control-ui"
  clientMode: string;        // "webchat"
  role: string;              // "operator"
  roles: string[];
  scopes: string[];
  tokens: Record<string, PairedDeviceToken>;
  createdAtMs: number;
  approvedAtMs: number;
}
```

## 6. 渠道配置

```typescript
interface ChannelConfig {
  enabled: boolean;
  dmPolicy?: "open" | "allowlist" | "closed";
  groupPolicy?: "open" | "mention" | "closed";
  allowFrom?: string[];      // E.164 / user ID 列表
  requireMention?: boolean;
  dmHistoryLimit?: number;
  messageType?: string;      // "markdown" | "text"
  showThinking?: boolean;
  connectionMode?: string;   // "websocket" | "webhook"
  // 渠道特有字段
  appId?: string;            // 飞书/钉钉
  appSecret?: string;
  botToken?: string;         // Telegram
  clientId?: string;         // 钉钉
  clientSecret?: string;
  domain?: string;           // 飞书域名
}
```

## 7. 路由绑定

```typescript
interface RouteBinding {
  agentId: string;           // 目标 Agent
  match: {
    channel: string;         // "telegram" | "whatsapp" | "*"
    accountId?: string;      // 渠道账号（可选，* 匹配所有）
    peer?: string;           // 对端标识（可选）
  };
}

// 绑定规则优先级：精确匹配 > 通配符匹配 > 默认 Agent
```

## 8. 插件 Manifest

```typescript
interface PluginManifest {
  id: string;                // "telegram"
  kind: string;              // "channel" | "tool" | "provider" | "memory"
  format: string;            // "bundle"
  bundleFormat?: string;     // "claude"
  bundleCapabilities?: string[];  // ["commands", "inline-buttons"]
  skills?: string[];         // 技能目录列表（相对于插件根）
  commands?: string[];       // 命令目录列表
  providers?: string[];      // 提供的 provider ID
  aliases?: string[];        // 别名
  legacyPluginIds?: string[];
}

interface PluginRegistryEntry {
  id: string;
  rootDir: string;           // 插件根目录
  origin: string;            // "bundled" | "managed" | "workspace"
  manifest: PluginManifest;
}

interface PluginActivationState {
  activated: boolean;
  reason?: string;           // 未激活原因
}
```

## 9. 任务与计划

```typescript
interface CronJob {
  id: string;
  agentId?: string;
  schedule: string;          // cron 表达式
  payload: {
    kind: "agentTurn";
    message?: string;
    model?: string;
    thinking?: string;
    sessionKey?: string;
  };
  delivery?: {
    channel?: string;
    to?: string;
    mode?: "reply" | "webhook";
  };
  enabled: boolean;
  lastRunAtMs?: number;
  nextRunAtMs?: number;
}
```

## 10. 记忆文件

```typescript
// memory/YYYY-MM-DD.md  - 每日日志（原始记录）
// MEMORY.md              - 长期记忆（提炼精华）

// SOUL.md - Agent 性格定义
// AGENTS.md - 行为规则
// BOOTSTRAP.md - 首次启动引导（完成后自动删除）
// HEARTBEAT.md - 心跳任务清单
// USER.md - 用户信息
// IDENTITY.md - Agent 身份
// TOOLS.md - 工具使用说明
```

## 11. 存储路径约定

```typescript
const PATHS = {
  // 全局状态
  stateDir: "~/.easyclaw/",
  config: "~/.easyclaw/easyclaw.json",
  
  // 设备 & 用户认证
  identity: {
    device: "~/.easyclaw/identity/device.json",
    deviceAuth: "~/.easyclaw/identity/device-auth.json",
    userInfo: "~/.easyclaw/identity/easyclaw-userinfo.json",
  },
  
  // Agent
  agentDir: (id) => `~/.easyclaw/agents/${id}/`,
  agentConfig: (id) => `~/.easyclaw/agents/${id}/easyclaw.json`,
  agentAuthStore: (id) => `~/.easyclaw/agents/${id}/auth-store.json`,
  agentSessions: (id) => `~/.easyclaw/agents/${id}/sessions/`,
  
  // Workspace
  workspaceDir: "~/.openclaw/workspace/",
  agentWorkspace: (id) => `~/.openclaw/workspace/${id}/`,
  
  // 技能
  managedSkills: "~/.easyclaw/skills/",
  personalSkills: "~/.agents/skills/",
  projectSkills: "<workspace>/.agents/skills/",
  workspaceSkills: "<workspace>/skills/",
  
  // 设备配对
  pairedDevices: "~/.easyclaw/devices/paired.json",
  pendingDevices: "~/.easyclaw/devices/pending.json",
  
  // OAuth
  authProfiles: "~/.easyclaw/auth-profiles.json",
  
  // MCP
  mcpConfig: "~/.easyclaw/mcp-config.json",
  
  // 定时任务
  cronJobs: "~/.easyclaw/cron/jobs.json",
};
```
