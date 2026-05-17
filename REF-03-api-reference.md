# REF-03：Gateway API 参考

> 从 EasyClaw/OpenClaw 提取的 RPC 方法和 HTTP API，可直接用于协议设计

## 1. 通信协议

- **传输层**：WebSocket（主）+ HTTP（辅助）
- **认证**：Gateway token 通过 URL query 或 Header 传递
- **消息格式**：JSON-RPC 2.0 风格

```
ws://localhost:10089/?token=<gateway-token>
```

## 2. 通用请求格式

```json
{
  "jsonrpc": "2.0",
  "method": "<namespace>.<method>",
  "params": { ... },
  "id": "<request-id>"
}
```

## 3. 通用响应格式

```json
{
  "jsonrpc": "2.0",
  "result": { "ok": true, ... },
  "id": "<request-id>"
}

// 或错误
{
  "jsonrpc": "2.0",
  "error": { "code": -32000, "message": "..." },
  "id": "<request-id>"
}
```

## 4. 模型管理 (models.*)

### 4.1 列出可用模型

```
method: models.list
```

```json
// 请求
{ "method": "models.list", "params": {} }

// 响应
{
  "result": {
    "models": [
      { "id": "claude.sonnet-4.6", "provider": "easyclaw", "name": "Claude Sonnet 4.6" },
      { "id": "deepseek.deepseek-v4-flash", "provider": "easyclaw" }
    ]
  }
}
```

### 4.2 模型状态

```
method: models.status
```

```json
// 请求
{ "method": "models.status", "params": {} }

// 响应
{
  "result": {
    "models": [...],
    "defaultModel": { "id": "claude.sonnet-4.6", "provider": "easyclaw" },
    "baseHash": "abc123"
  }
}
```

### 4.3 设置默认模型

```
method: models.set
```

```json
// 请求
{ "method": "models.set", "params": { "model": "easyclaw/claude.sonnet-4.6" } }

// 响应
{ "result": { "changed": true, "model": "easyclaw/claude.sonnet-4.6" } }
```

## 5. 技能管理 (skills.*)

### 5.1 技能状态

```
method: skills.status
```

```json
// 请求
{ "method": "skills.status", "params": { "agentId": "main" } }

// 响应
{
  "result": {
    "skills": [
      {
        "skillKey": "browser-tool",
        "name": "browser-tool",
        "source": "openclaw-bundled",
        "eligible": true,
        "disabled": false,
        "blockedByAllowlist": false,
        "installed": true,
        "missing": { "bins": [], "env": [], "os": [], "config": [] }
      }
    ],
    "skillsPath": "/path/to/skills"
  }
}
```

### 5.2 搜索技能（ClawHub）

```
method: skills.search
```

```json
// 请求
{ "method": "skills.search", "params": { "query": "browser", "limit": 20 } }

// 响应
{
  "result": {
    "results": [
      {
        "slug": "browser-tool",
        "name": "Browser Tool",
        "description": "Playwright-based browser automation",
        "latestVersion": "1.2.0",
        "category": "productivity",
        "author": "openclaw"
      }
    ]
  }
}
```

### 5.3 技能详情

```
method: skills.detail
```

```json
// 请求
{ "method": "skills.detail", "params": { "slug": "browser-tool" } }
```

### 5.4 安装技能

```
method: skills.install
```

```json
// 从 ClawHub 安装
{ "method": "skills.install", "params": {
    "source": "clawhub",
    "slug": "browser-tool",
    "version": "1.2.0",
    "force": false
} }

// 本地安装
{ "method": "skills.install", "params": {
    "name": "my-custom-skill",
    "installId": "my-custom-skill"
} }

// 响应
{ "result": {
    "ok": true,
    "slug": "browser-tool",
    "version": "1.2.0",
    "targetDir": "/path/to/workspace/skills/browser-tool"
} }
```

### 5.5 更新技能

```
method: skills.update
```

```json
// 从 ClawHub 更新
{ "method": "skills.update", "params": { "source": "clawhub", "slug": "browser-tool" } }

// 更新配置
{ "method": "skills.update", "params": {
    "skillKey": "browser-tool",
    "enabled": true,
    "apiKey": "sk-xxx"
} }
```

## 6. Agent 管理

### 6.1 调用 Agent

```
method: agent.run
```

```json
// 请求
{ "method": "agent.run", "params": {
    "message": "你好",
    "agentId": "main",
    "sessionId": "session-123",
    "to": "+15555550123",
    "thinking": "off",
    "timeout": 30
} }

// 流式响应
{ "result": { "payloads": [{ "text": "你好！有 ..." }] } }
```

### 6.2 配置订阅（流式监听）

```
method: config.subscribe

// 订阅配置变化，Gateway 推送更新
```

## 7. 渠道管理

### 7.1 渠道设置

```
method: setup.channel
```

```json
// 请求
{ "method": "setup.channel", "params": {
    "channel": "telegram",
    "accountId": "bot1",
    "config": {
      "botToken": "123456:ABC-DEF",
      "dmPolicy": "open"
    }
} }
```

## 8. 认证相关

### 8.1 健康检查

```
GET /health
```

```json
// 响应
{ "ok": true, "status": "live" }
```

### 8.2 系统信息

```
method: system.hello
```

```json
// 响应
{
  "result": {
    "server": {
      "version": "2026.4.14",
      "commit": "30304f1",
      "region": "global"
    },
    "client": { "deviceId": "...", "platform": "Darwin" }
  }
}
```

## 9. 备份和恢复

### 9.1 扫描文件

```
method: backup.scanFiles
```

```json
// 请求
{ "method": "backup.scanFiles", "params": {} }

// 流式响应（逐文件推送进度）
```

### 9.2 打包备份

```
method: backup.pack
```

```json
// 请求
{ "method": "backup.pack", "params": { "files": ["..."], "password": "..." } }

// 响应
{ "result": { "zipPath": "/tmp/backup.zip", "totalSize": 1048576 } }
```

### 9.3 恢复

```
method: backup.restore
```

```json
// 请求
{ "method": "backup.restore", "params": { "zipPath": "...", "password": "..." } }
```

## 10. 设备配对

### 10.1 列出设备

```
method: devices.list
```

### 10.2 配对设备

```
method: devices.pair
```

### 10.3 撤销设备

```
method: devices.revoke
```

## 11. 直接 HTTP API（绕过 WebSocket）

### 11.1 大模型请求

```bash
curl -X POST https://aibot-srv.easyclaw.com/chat/completions \
  -H "Content-Type: application/json" \
  -H "x-auth-uid: <uid>" \
  -H "x-auth-token: <token>" \
  -d '{
    "model": "claude.sonnet-4.6",
    "messages": [{"role": "user", "content": "Hello"}],
    "stream": false
  }'
```

- **URL**：`https://aibot-srv.easyclaw.com/chat/completions`（国际版）或 `.cn`（国内版）
- **认证**：`x-auth-uid` + `x-auth-token`（不是 `Authorization: Bearer`）
- **model**：纯 ID（不带 `easyclaw/` 前缀）
- **响应格式**：标准 OpenAI Chat Completions

## 12. 错误码

```typescript
enum ErrorCodes {
  INVALID_REQUEST = -32600,   // 无效请求
  UNAVAILABLE = -32602,       // 服务不可用
  NOT_FOUND = -32601,         // 方法不存在
}
```

## 13. 设计参考：自建同类 API 的建议

1. **WebSocket 为主 + HTTP 为辅**：实时交互用 WS，简单查询用 HTTP
2. **JSON-RPC 2.0 风格**：`{ method, params, id }` 结构清晰
3. **命名空间化方法**：`models.*`, `skills.*`, `agent.*` 便于扩展
4. **流式响应模式**：长任务通过事件流推送进度
5. **双重认证**：本地 gateway token + 云端用户 token
