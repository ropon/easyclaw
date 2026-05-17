# EasyClaw 大模型交互链路

## 1. 完整请求链路

```
用户消息
  │
  ▼
┌─────────────────────────────────────────────────────────────┐
│  Gateway (localhost:10089)                                   │
│  - 接收 JSON-RPC 请求（WebSocket / CLI）                      │
│  - 认证：Authorization: Bearer <gateway-token>               │
│  - 方法：agent.run                                            │
└─────────────────────────────────────────────────────────────┘
  │
  ▼ Agent 引擎 (@mariozechner/pi-ai)
  │
  ├─ 加载 agent 配置 (easyclaw.json → agents.defaults)
  ├─ 加载 workspace (SOUL.md + AGENTS.md + skills)
  ├─ 构建 system prompt
  ├─ 注入工具列表 (browser-tool, pdf, xlsx, ...)
  ├─ 确定 model.api 类型
  │   ├─ openai-completions   → OpenAI SDK → /chat/completions
  │   ├─ anthropic-messages   → Anthropic SDK → /v1/messages
  │   ├─ google-generative-ai → Google SDK
  │   └─ azure-openai-responses → Azure SDK
  │
  ▼ 模型请求构造
  │
  ├─ model.baseUrl = "https://aibot-srv.easyclaw.com"
  ├─ model.apiKey  = "easyclaw-placeholder"  ← 占位符
  ├─ model.id      = "deepseek.deepseek-v4-flash"
  │
  ▼ 请求头注入 (easyclaw-request-headers.js)
  │
  ├─ x-auth-uid:    <从 ~/.easyclaw/identity/easyclaw-userinfo.json 读取 uid>
  ├─ x-auth-token:  <从同一文件读取 token>
  ├─ x-session-id:  <会话 ID>（可选）
  ├─ x-run-id:      <运行 ID>（可选）
  └─ x-language:    <语言>（可选，自动检测）
  │
  ▼ HTTP 请求发出
  │
  │  POST https://aibot-srv.easyclaw.com/chat/completions
  │  Headers:
  │    Content-Type: application/json
  │    x-auth-uid: <uid>
  │    x-auth-token: <token>
  │  Body:
  │    {
  │      "model": "deepseek.deepseek-v4-flash",
  │      "messages": [...],
  │      "stream": true/false
  │    }
  │
  ▼ EasyClaw 后端代理
  │
  ├─ 验证 uid + token → 确定用户身份和权限
  ├─ 查找 model → 映射到真实模型提供商
  ├─ 使用后端持有的真实 API Key → 转发到 DeepSeek/OpenAI/Anthropic
  ├─ 记录 usage 用于计费
  └─ 返回流式/非流式响应
  │
  ▼
用户收到回复
```

## 2. curl 直接调用（绕过 Gateway）

### 2.1 前提条件

- 国际版后端：`https://aibot-srv.easyclaw.com`
- 国内版后端：`https://aibot-srv.easyclaw.cn`
- 认证依赖 `x-auth-uid` + `x-auth-token`（存储在 `~/.easyclaw/identity/easyclaw-userinfo.json`）

### 2.2 非流式请求

```bash
# 读取认证信息
UID=$(cat ~/.easyclaw/identity/easyclaw-userinfo.json | jq -r '.uid')
TOKEN=$(cat ~/.easyclaw/identity/easyclaw-userinfo.json | jq -r '.token')

# 发送请求
curl -X POST https://aibot-srv.easyclaw.com/chat/completions \
  -H "Content-Type: application/json" \
  -H "x-auth-uid: $UID" \
  -H "x-auth-token: $TOKEN" \
  -d '{
    "model": "deepseek.deepseek-v4-flash",
    "messages": [{"role": "user", "content": "你好"}],
    "stream": false
  }'
```

### 2.3 流式请求

```bash
curl -X POST https://aibot-srv.easyclaw.com/chat/completions \
  -H "Content-Type: application/json" \
  -H "x-auth-uid: $UID" \
  -H "x-auth-token: $TOKEN" \
  -d '{
    "model": "deepseek.deepseek-v4-flash",
    "messages": [{"role": "user", "content": "你好"}],
    "stream": true
  }' --no-buffer
```

### 2.4 关键参数说明

| 参数 | 位置 | 必填 | 说明 |
|------|------|------|------|
| `model` | body | ✅ | 纯模型 ID，**不带 `easyclaw/` 前缀** |
| `messages` | body | ✅ | 标准 OpenAI 格式 `[{role, content}]` |
| `stream` | body | ❌ | `false`=非流式 `true`=SSE 流式 |
| `temperature` | body | ❌ | 温度参数 |
| `max_tokens` | body | ❌ | 最大输出 token |
| `x-auth-uid` | header | ✅ | 用户 ID（来自 easyclaw-userinfo.json） |
| `x-auth-token` | header | ✅ | 用户 token（同上） |
| `Content-Type` | header | ✅ | `application/json` |

### 2.5 常见错误

| 错误 | 原因 | 解决 |
|------|------|------|
| `{"detail":"Not Found"}` | URL 路径错误（如多写 `/v1`） | 使用 `/chat/completions` |
| `{"detail":"model is not supported"}` | model 名称错误（如多写 `easyclaw/` 前缀） | 使用纯 ID，如 `deepseek.deepseek-v4-flash` |
| `401 Unauthorized` | uid/token 过期或无效 | 重新登录授权设备 |

## 3. 响应格式

### 3.1 非流式响应

```json
{
    "id": "c4b7d283-a8b5-4694-8b7a-430ff19e633b",
    "object": "chat.completion.chunk",
    "created": 1779009939,
    "model": "deepseek-v4-flash",
    "choices": [{
        "index": 0,
        "delta": { "content": "" },
        "finish_reason": "stop"
    }],
    "usage": {
        "prompt_tokens": 5,
        "completion_tokens": 29,
        "total_tokens": 34,
        "prompt_cache_hit_tokens": 0,
        "prompt_cache_miss_tokens": 5
    }
}
```

### 3.2 usage 字段解读

| 字段 | 说明 |
|------|------|
| `prompt_tokens` | 输入消耗的 token 数（用户消息 + system prompt） |
| `completion_tokens` | 模型输出消耗的 token 数 |
| `total_tokens` | 总共消耗 = prompt + completion |
| `prompt_cache_hit_tokens` | 命中缓存（计费折扣，通常便宜 90%） |
| `prompt_cache_miss_tokens` | 未命中缓存（正常计费） |
| `cached_tokens` | 被缓存机制覆盖的输入 token（prompt_tokens_details 内） |

## 4. 代码路径速查

```
Gateway 入口
├── openclaw.mjs                    ← 进程入口
├── dist/entry.js                   ← 核心引擎
│
模型调用链
├── dist/provider-id-DbBp6_dY.js                    ← easyclaw provider 定义
│   ├── EASYCLAW_BASE_URL_GLOBAL = "https://aibot-srv.easyclaw.com"
│   ├── EASYCLAW_BASE_URL_CN     = "https://aibot-srv.easyclaw.cn"
│   └── EASYCLAW_PLACEHOLDER_API_KEY = "easyclaw-placeholder"
│
├── dist/easyclaw-request-headers-BvylckKn.js       ← 认证头注入
│   ├── x-auth-uid:  <从 easyclaw-userinfo.json 读取>
│   ├── x-auth-token: <同上>
│   ├── x-session-id / x-run-id / x-language
│   └── resolveEasyclawAuthHeadersOrThrow()
│
├── dist/easyclaw-stream-By1xjdfF.js                ← DeepSeek thinking 处理
│   └── createDeepSeekThinkingDisabledWrapper()
│
├── dist/provider-dispatcher-IpQX8Gt_.js             ← 模型分发
│   └── dispatchReplyWithBufferedBlockDispatcher()
│
└── node_modules/@mariozechner/pi-ai/dist/
    ├── stream.js                    ← stream() 入口
    ├── api-registry.js              ← API provider 注册表
    └── providers/
        ├── openai-completions.js    ← OpenAI 兼容 API → /chat/completions
        ├── anthropic.js             ← Anthropic API
        ├── google.js                ← Google Gemini API
        └── register-builtins.js     ← 注册所有内置 provider
```

## 5. 计费说明

- **所有计费发生在云端**（`aibot-srv.easyclaw.com`），客户端不参与计费逻辑
- 后端根据 `x-auth-uid` 识别用户，从用户账户中扣费
- usage 仅用于**告知客户端本次消耗**，不影响计费结果
- 计费单价以 EasyClaw 后台显示为准，不同模型价格不同
- prompt caching 命中时有折扣（通常输入 token 价格降低 90%）
