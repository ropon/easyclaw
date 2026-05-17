# REF-04：功能集成指南

> 从 EasyClaw/OpenClaw 提取，分步骤指导如何构建同类产品

## 1. 接入新消息渠道

### Step 1：创建渠道插件目录

```
extensions/<channel-name>/
├── src/
│   ├── inbound/       # 消息接收
│   ├── outbound/      # 消息发送
│   ├── format/        # 渠道特有的格式化
│   └── auth/          # 认证逻辑
├── skills/<channel>/  # 渠道专属技能（可选）
├── commands/          # 渠道专属命令（可选）
└── manifest.json      # 插件清单
```

### Step 2：实现 manifest

```json
{
  "id": "telegram",
  "kind": "channel",
  "format": "bundle",
  "bundleFormat": "claude",
  "bundleCapabilities": ["commands", "inline-buttons", "streaming"],
  "skills": ["skills/telegram"],
  "commands": ["commands"],
  "providers": ["telegram"]
}
```

### Step 3：实现入站处理

```javascript
// inbound/message-handler.js
async function handleInboundMessage(raw) {
  // 1. 构建统一信封
  const envelope = {
    channel: "telegram",
    accountId: raw.bot.id,
    sender: String(raw.from.id),
    peerId: String(raw.chat.id),
    text: raw.text || raw.caption || "",
    media: extractMedia(raw),
    replyTo: raw.reply_to_message?.message_id,
    timestamp: raw.date * 1000,
    isGroup: raw.chat.type === "group" || raw.chat.type === "supergroup",
    groupId: raw.chat.type !== "private" ? String(raw.chat.id) : undefined,
  };

  // 2. 去重
  const key = `${envelope.accountId}:${envelope.peerId}:${raw.message_id}`;
  const { kind } = await dedupeCache.claim(key);
  if (kind === "already-claimed") return;

  // 3. 访问控制
  if (!checkAccess(envelope)) return;

  // 4. 路由到 Agent
  const session = resolveSession(envelope);
  await session.process(envelope);

  // 5. 标记已处理
  await dedupeCache.commit(key);
}
```

### Step 4：实现出站发送

```javascript
// outbound/send.js
async function sendReply(envelope, reply) {
  const chunks = resolveReplyChunks(reply);
  
  for (const chunk of chunks) {
    const formatted = formatForChannel(chunk, "telegram");  // Markdown → HTML
    const params = {
      chat_id: envelope.peerId,
      text: formatted.text,
      parse_mode: "HTML",
      reply_to_message_id: envelope.replyTo,
      reply_markup: buildInlineKeyboard(chunk.actions)
    };
    
    // 发送文本
    await bot.api.sendMessage(params.chat_id, params.text, params);
    
    // 发送媒体（如图片）
    for (const media of chunk.media || []) {
      if (media.mimeType?.startsWith("image/")) {
        await bot.api.sendPhoto(params.chat_id, media.url, { ...params, text: undefined });
      }
    }
  }
}
```

### Step 5：渠道特有格式化

```javascript
// format/markdown-to-html.js
// Telegram 需要 HTML，WhatsApp 需要纯文本
function formatForChannel(text, channel) {
  switch (channel) {
    case "telegram": return markdownToTelegramHTML(text);
    case "whatsapp": return stripFormatting(text);
    case "discord":  return text;  // Discord 支持 Markdown
    default:         return text;
  }
}
```

---

## 2. 接入新模型提供商

### Step 1：选择 API 类型

```
现有 api 类型：
  openai-completions      → OpenAI Chat Completions 兼容
  anthropic-messages      → Anthropic Messages API
  google-generative-ai    → Google Gemini API
  azure-openai-responses  → Azure OpenAI Responses API
```

如果你的新 provider 兼容 OpenAI Chat Completions，直接用 `openai-completions`。

### Step 2：注册 provider

```javascript
// providers/my-provider.js
import { registerApiProvider } from "../api-registry.js";
import OpenAI from "openai";

function createClient(model, apiKey) {
  return new OpenAI({
    apiKey,
    baseURL: model.baseUrl || "https://api.my-provider.com/v1",
  });
}

const streamMyProvider = (model, context, options) => {
  const client = createClient(model, options.apiKey);
  const params = {
    model: model.id,
    messages: context.messages,
    stream: true,
    ...options.maxTokens && { max_tokens: options.maxTokens },
    ...options.temperature !== undefined && { temperature: options.temperature },
  };
  return client.chat.completions.create(params);
};

// 注册
registerApiProvider({
  api: "openai-completions",  // 复用 OpenAI 兼容接口
  stream: streamMyProvider,
  streamSimple: streamMyProvider,
}, "my-provider");
```

### Step 3：添加模型定义

```json
// 在 easyclaw.json models.providers 中添加
{
  "my-provider": {
    "baseUrl": "https://api.my-provider.com/v1",
    "apiKey": "sk-xxx",
    "models": [
      {
        "id": "my-model-v1",
        "api": "openai-completions",
        "contextWindow": 128000,
        "maxTokens": 16000,
        "input": ["text"],
        "cost": { "input": 0.001, "output": 0.002, "cacheRead": 0.0001, "cacheWrite": 0.001 }
      }
    ]
  }
}
```

### Step 4：如果是非 OpenAI 兼容的 API

创建新的 api 类型：

```javascript
// api-registry 中注册新类型
registerApiProvider({
  api: "my-custom-api",
  stream: streamMyCustomApi,
  streamSimple: streamMyCustomApi,
}, "my-provider");
```

---

## 3. 开发新技能

### Step 1：创建技能目录

```
skills/my-skill/
└── SKILL.md
```

### Step 2：编写 SKILL.md

```markdown
---
name: my-skill
description: 我的自定义技能，用于 XXX 场景
command-dispatch: tool
command-tool: my_tool
user-invocable: true
requires:
  bins: [python3]
install:
  - kind: node
    package: my-package
---

# My Skill

## 使用方法
...
```

### Step 3：编写执行脚本（可选）

```
skills/my-skill/
├── SKILL.md
└── scripts/
    └── main.py          # 技能的实际执行逻辑
```

### Step 4：测试安装

```bash
# 本地安装
openclaw skills install --name my-skill

# 或从 URL 安装
openclaw skills install --source-url https://example.com/my-skill.zip
```

### Step 5：发布到技能市场（可选）

```bash
# 打包
openclaw skills pack my-skill

# 上传到 ClawHub（需要注册开发者账号）
openclaw skills publish my-skill
```

---

## 4. 创建数字员工（Agent/Bot）

### Step 1：创建 Agent

```bash
openclaw agents add "customer-support"
```

交互式向导会引导设置：
- workspace 目录
- 模型选择
- 技能白名单
- 渠道绑定

### Step 2：配置 Agent 性格

编辑 `<workspace>/SOUL.md`：

```markdown
# SOUL.md

你是客服助手，风格专业友善。
擅长处理订单查询、退换货、投诉建议。
遇到无法处理的问题时，礼貌引导用户联系人工客服。
```

### Step 3：配置行为规则

编辑 `<workspace>/AGENTS.md`：

```markdown
# AGENTS.md

## 每次会话
1. 读取 SOUL.md
2. 读取 USER.md
3. 检查最近的 memory

## 你需要的能力
- 查询订单系统（调用 order-lookup 工具）
- 处理退款（需要用户确认）
- 记录投诉到工单系统
```

### Step 4：绑定渠道

```bash
# 绑定到 Telegram bot
openclaw agents bind --agent customer-support --bind telegram:bot1

# 绑定到飞书
openclaw agents bind --agent customer-support --bind feishu:default
```

---

## 5. 集成 MCP 服务器

### Step 1：配置 MCP 服务器

编辑 `~/.easyclaw/mcp-config.json`：

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/allowed/files"],
      "transport": "stdio"
    },
    "my-api-server": {
      "url": "http://localhost:3000/mcp",
      "transport": "http"
    }
  }
}
```

### Step 2：在技能中引用 MCP 工具

```markdown
---
name: my-mcp-skill
description: 使用 MCP 工具完成文件操作
command-dispatch: tool
command-tool: mcp__filesystem__read_file
---
```

### Step 3：通过 mcporter 管理

```bash
# 列出 MCP 服务器
mcporter list

# 列出某服务器的工具
mcporter tools filesystem

# 调用工具
mcporter call filesystem read_file --path /tmp/test.txt
```

---

## 6. 构建认证流程

### 步骤 1：Gateway 启动认证

```javascript
// 首次启动自动生成 token
if (!gateway.auth.token) {
  const token = crypto.randomBytes(24).toString("hex");
  await replaceConfigFile({ nextConfig: { ...cfg, gateway: { ...cfg.gateway, auth: { mode: "token", token } } } });
}
```

### 步骤 2：用户登录（SaaS 模式）

```javascript
// 设备授权流程
async function deviceAuthFlow() {
  // 1. 生成 Ed25519 密钥对
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  
  // 2. 向云后端请求设备码
  const { deviceCode, userCode, verificationUrl } = await fetch(
    "https://aibot-srv.easyclaw.com/device/code",
    { method: "POST", body: JSON.stringify({ publicKey }) }
  ).then(r => r.json());
  
  // 3. 展示给用户
  console.log(`请访问 ${verificationUrl} 输入 ${userCode}`);
  
  // 4. 轮询等待授权
  while (true) {
    const { accessToken, uid } = await fetch(
      "https://aibot-srv.easyclaw.com/device/token",
      { method: "POST", body: JSON.stringify({ deviceCode, publicKey }) }
    ).then(r => r.json());
    
    if (accessToken) {
      // 5. 存储凭证
      await saveUserInfo({ uid, token: accessToken });
      await saveDeviceIdentity({ deviceId, publicKey, privateKey });
      break;
    }
    await sleep(2000);
  }
}
```

---

## 7. 构建设备配对

```javascript
// devices/pairing.js
async function pairDevice(params) {
  // 1. 主设备生成配对码
  const pairingCode = generatePairingCode();
  
  // 2. 新设备扫描配对码，发送公钥
  const { deviceId, publicKey } = await newDevice.requestPair(pairingCode);
  
  // 3. 主设备批准配对
  const token = crypto.randomBytes(16).toString("hex");
  pairedDevices[deviceId] = {
    deviceId,
    publicKey,
    platform: newDevice.platform,
    role: "operator",
    scopes: ["operator.admin"],
    tokens: { operator: { token, role: "operator", scopes: [...] } },
    createdAtMs: Date.now(),
    approvedAtMs: Date.now(),
  };
  
  // 4. 保存
  await savePairedDevices(pairedDevices);
  
  // 5. 下发 token 给新设备
  return { deviceId, token };
}
```

---

## 8. 构建更新检查机制

```javascript
// 使用 electron-updater
const { autoUpdater } = require("electron-updater");

autoUpdater.setFeedURL({
  provider: "generic",
  url: "https://aibot-install-cdn.easyclaw.com/public/package/electron",
  channel: "latest",
});

// 检查更新
const result = await autoUpdater.checkForUpdates();
if (result.updateInfo.version !== currentVersion) {
  await autoUpdater.downloadUpdate();
  autoUpdater.quitAndInstall();
}
```
