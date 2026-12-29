# 贡献指南（CONTRIBUTING.md）

欢迎参与 `antigravity-community-marketplace-cn` 的维护、兼容性修复、文档完善与中文化工作。

## 1. 环境准备与常用命令

请使用 Node.js `>= 22.0.0`。以下命令均与 `package.json` 的 `scripts` 一致：

```bash
npm ci                   # 安装依赖
npm run build:ui         # 构建单文件前端产物 ui/dist/marketplace.html
npm run check:compat     # 运行 5 大兼容性与安全门禁（含实时 stdio 64 字符校验）
npm run check:i18n       # 运行 5 项 i18n 词典、术语与反硬编码中文门禁
npm run test:cn          # 运行中文分支专项回归测试（tests/cn-*.test.mjs）
npm test                 # 运行上游 + 中文分支全量测试
npm run verify           # 一键运行 check:compat && check:i18n && test
npm run doctor           # 只读诊断当前已安装插件环境（不修改任何文件）
```

> 说明：在部分受限沙盒环境下，Windows `symlink` 相关的上游测试可能触发 `EPERM`；请在普通本地终端中运行 `npm run verify` 完成全量验证。

## 2. 五大安全红线（严禁触碰）

任何弱化、绕过或删除以下上游安全机制的 PR 都会被直接拒收：

1. **`Ed25519` 签名校验与防回滚**：必须保留 `index-v2.json` 与 `denylist.json` 的签名与版本回滚保护。
2. **固定 Commit SHA + `contentTreeSha256` 校验**：拒绝可变分支下载，保留 symlink 与 zip-slip 路径穿越防护。
3. **紧急封禁名单（`denylist`）拦截**：必须保留安装前实时拦截与已安装警告链路。
4. **`visibility: ["app"]` LLM 隔离**：除 `open_marketplace` 外，其余 10 个数据与变更工具严禁向 AI 智能体开放调用权限。
5. **代码、Hook 与提示词注入审计**：可以汉化外围展示说明，但必须原样保留原始 GitHub 文件行号链接与英文证据片段。

## 3. 术语规范与保留原样规则

- 统一术语对照以 [i18n/glossary.json](i18n/glossary.json) 为唯一准绳，`npm run check:i18n` 会自动校验全部 19 条核心术语规则（例如：`Community Plugins` → `社区插件`、`Risk Tier` → `风险等级`、`Security Audit` → `安全审计`、`Permission Escalation Diff` → `权限变更对比`、`Pending Restart` → `待重启生效`、`Pre-Flight Check` → `安装前环境检查`、`Integrity mismatch` → `完整性校验失败`、`Denylist` → `紧急封禁名单`）。
- **必须保留原样、禁止翻译的内容**：
  - 仓库名（`owner/repo`）、插件 ID、`/slash` 命令、MCP server 名、环境变量、文件路径、commit SHA、CLI 命令；
  - 外部插件的名称与作者名；
  - 安全审计中的原始 GitHub 文件与行号链接、规则 ID 与代码证据片段。

## 4. 如何贡献 `i18n/*.json` 词条与双语搜索别名

### 4.1 贡献 UI 词条翻译（`i18n/zh-CN.json` / `i18n/en-US.json`）

1. **双文件对称**：新增或修改 key 时，`i18n/en-US.json` 与 `i18n/zh-CN.json` 的叶子 key 集合必须 100% 一致，禁止出现缺失、空字符串、裸 `undefined` 或同级重复 key。
2. **占位符一致**：严格保留 `{var}` / `{{var}}` 占位符名称，不得删除或改名。
3. **禁止源码硬编码中文**：不要在 `ui/marketplace.html` 或 `ui/src/*.js` 中直接写中文文案（构建生成的单文件产物 `ui/dist/marketplace.html` 内联词典属正常设计）。
4. **本地验证**：
   ```bash
   npm run check:i18n
   npm run build:ui
   npm run test:cn
   ```

### 4.2 贡献双语搜索别名（`i18n/search-aliases.json`）

`i18n/search-aliases.json` 包含三个顶层对象，所有值必须为**非空字符串数组**：

- `categories`：插件分类中文别名（如 `"database": ["数据库", "存储", "数据"]`），同时用于分类下拉框双语展示；
- `keywords`：常见英文关键词中文别名（如 `"security": ["安全", "风险", "防护"]`）；短 ASCII 词在运行时会自动启用严格词边界匹配，防止误命中其他单词子串；
- `plugins`：精选插件中文别名，键名使用小写 `owner/repo`（如 `"domush/token-tracker": ["用量追踪", "令牌统计", "额度监控"]`）。

修改后请运行 `npm run check:i18n && npm run test:cn` 验证结构与检索行为。

## 5. PR 流程与提交规范

### 5.1 版本号策略
- 清单文件（`package.json`、`plugin.json`、`package-lock.json`）与上游保持一致（当前为 `1.1.4`），以守住 `tests/config-normalization-and-version.test.mjs` 一致性测试。
- 中文分支 Git Tag 与 Release 标签遵循 `<上游版本>-cn.<中文修订号>` 规范（如 `v1.1.4-cn.1`）。
- 若涉及同步上游或修改兼容补丁，请同步更新 [UPSTREAM.md](UPSTREAM.md) 与 [CHANGELOG.md](CHANGELOG.md)。

### 5.2 PR 提交前检查清单
- [ ] 已运行 `npm run verify` 并全部通过（含 `check:compat`、`check:i18n` 与 `npm test`）；
- [ ] 所有新建/修改文本文件统一为 **UTF-8（无 BOM）** 编码与 **LF** 行尾；
- [ ] 未提交个人绝对路径、API Key、令牌、临时日志、`node_modules/` 或未压缩的大体积调试文件；
- [ ] 未触碰五大安全红线。

### 5.3 Commit Message 规范

统一使用简体中文 + 语义前缀：
- `feat:` 新增功能（如双语搜索、语言切换、Release 工作流）
- `fix:` 兼容性或 Bug 修复
- `i18n:` 词条翻译、术语校对与搜索别名维护
- `sync:` 同步上游新版本
- `chore:` CI、校验脚本、工程配置维护
- `docs:` 文档与维护提示词更新
