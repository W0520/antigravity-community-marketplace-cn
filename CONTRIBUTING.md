# 贡献指南（CONTRIBUTING.md）

欢迎参与 `antigravity-community-marketplace-cn` 的维护、兼容性修复与中文化工作。

## 1. 开发与验收流程

```bash
npm ci
npm run build:ui
npm run verify   # 自动运行 check:compat 与全量测试
```

提交 PR 前必须确保：
- `npm run check:compat` 全部 5 大门禁通过；
- `npm test` 全部通过；
- 不得提交个人绝对路径、API Key、临时日志或 `node_modules/`；
- 所有新建/修改文本文件统一为 **UTF-8（无 BOM）** 编码。

## 2. 安全红线（严禁触碰）

禁止在任何 PR 中弱化、绕过或删除上游五大安全保障：
- Ed25519 注册表/黑名单签名校验与防回滚；
- 固定 commit SHA + `contentTreeSha256` + 防 symlink / zip-slip；
- `denylist` 紧急封禁拦截；
- `visibility: ["app"]` LLM 隔离；
- 安全审计原始文件链接与英文证据片段。

## 3. 术语与翻译规范

- 术语对照以 [i18n/glossary.json](i18n/glossary.json) 为准。
- 保留原样不翻译：仓库名（`owner/repo`）、插件 ID、`/slash` 命令、MCP server 名、环境变量、文件路径、commit SHA、CLI 命令、代码片段。

## 4. Commit Message 规范

统一使用简体中文 + 语义前缀：
- `feat:` 新增功能（如双语搜索、语言切换）
- `fix:` 兼容性或 Bug 修复
- `i18n:` 词条翻译与术语校对
- `sync:` 同步上游新版本
- `chore:` CI、校验脚本、工程配置维护
- `docs:` 文档与提示词更新
