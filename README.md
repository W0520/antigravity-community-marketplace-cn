# Antigravity 中文社区插件市场 (`antigravity-community-marketplace-cn`)

> **声明**：本项目是基于开源项目 [`Domush/antigravity-community-marketplace`](https://github.com/Domush/antigravity-community-marketplace)（MIT License，锚定上游版本 `v1.1.5`，commit `e60f5627305e56be24f8395817c602e389e1b0d0`）的 **简体中文本地化与兼容性增强分支**，**非 Google 官方项目**。衷心致谢原作者 Phillip Webber / Domush / [Everything Antigravity](https://www.youtube.com/@EverythingAntigravity)。

英文简介请参见 [README.en.md](README.en.md) · 上游跟踪与补丁清单请参见 [UPSTREAM.md](UPSTREAM.md) · 贡献规范请参见 [CONTRIBUTING.md](CONTRIBUTING.md) · 变更记录请参见 [CHANGELOG.md](CHANGELOG.md)。

> **当前版本状态**：当前最新中文版本为 **`v1.1.5-cn.2`**（同步上游 `v1.1.5`，补充宿主显示标题「社区插件」、发布说明结构化小标题映射、窄栏与抽屉内语言切换，以及安装器同盘符外部暂存与原子切换加固）。清单文件（`package.json`、`plugin.json`、`package-lock.json`）锚定上游 `1.1.5` 以守住版本一致性测试；中文 Release 采用 `<上游版本>-cn.<中文修订号>` 规范。

---

## 核心价值

1. **修复 64 字符工具名上限与 Windows 中文/空格路径 Sidecar 崩溃**
   - 将 `mcp_config.json` 中的 server key 由 `community-marketplace` 缩短为 `mp`，11 个 MCP 工具全限定名长度由 **66–77 字符**降至 **47–58 字符**（严格满足 Antigravity `^[a-zA-Z0-9_-]{1,64}$` 硬上限）。
   - 安装或修复时自动识别 Windows 含非 ASCII 字符或空格的用户目录（如 `C:\Users\张三`），切换为 `Antigravity.exe` + `ELECTRON_RUN_AS_NODE=1` + 标准 URI 编码的 `--import=file:///...`，解决 `"command": "node"` 反复崩溃报错 `'t' is not recognized` 的问题。
2. **全界面简体中文与中英双语搜索**
   - 独立维护 `i18n/zh-CN.json`、`i18n/en-US.json`（335 条 100% 对称词条）、`i18n/glossary.json`（19 条核心术语）与 `i18n/search-aliases.json` 双语别名表。
   - 支持侧边栏顶栏一键中/英切换（支持 `localStorage` 记忆及 `?lang=zh-CN|en-US` 白名单），搜索框同时匹配英文原名/描述与中文别名（覆盖分类、关键词、风险等级、能力标签与精选插件别名，短 ASCII 词带严格词边界防误命中）。
   - 保留外部插件原始名称、简介及安全审计英文证据不失真，杜绝翻译导致的检索偏差与审计失真。
3. **五大安全保障零降级 + 外部自动备份与一键回滚**
   - 原样保留上游全部五项安全机制：Ed25519 签名与防回滚、固定 commit SHA + `contentTreeSha256` + 防 symlink / zip-slip、`denylist` 紧急封禁、`visibility: ["app"]` LLM 隔离、Semgrep AST / Hook / 提示词注入审计。
   - 原地增强覆盖前自动将原版完整备份至插件目录之外（`~/.gemini/config/plugin-backups/agy-community-marketplace/`），提供 `rollback` 一键回滚与严格只读的 `npm run doctor` 环境诊断。

---

## 界面预览（截图预留位）

以下截图位置已预留至 `docs/assets/` 目录，待建仓发版前人工截取后补充（暂不嵌入未上传的图片链接）：

| 预留文件路径 | 建议截取内容 |
| :--- | :--- |
| `docs/assets/sidebar-zh-cn.png` | 侧边栏中文主界面（展示中文顶栏、中/英语言切换按钮、推荐排序与风险等级徽章） |
| `docs/assets/bilingual-search.png` | 中英双语搜索效果（展示输入中文关键词如“数据库”“安全”命中英文原名插件） |
| `docs/assets/security-audit-drawer-zh.png` | 安全审计抽屉中文界面（展示中文风险/能力说明与原样保留的 GitHub 文件行号链接及英文代码证据） |

---

## 环境要求

- **Antigravity App**：`>= v2.34.0`
- **Node.js**：`>= v22.0.0`
- **操作系统**：Windows 10/11（已兼容含中文/空格的用户目录）、macOS、Linux

---

## 快速安装与运维

### 方式 A（推荐）：零构建 Release 压缩包安装

从本仓库 GitHub Releases 页面下载 `agy-community-marketplace-v1.1.5-cn.2.zip` 与同名 `.sha256` 校验和文件。压缩包已内置预构建的 `ui/dist/marketplace.html`（**无需运行 `vite` 构建**），但按白名单打包**不包含 `node_modules/`**，因此**请勿直接将解压目录手动裸拷到 `plugins/` 目录**。升级前请先完全退出 Antigravity（含系统托盘与后台 Sidecar 进程）；安装器已采用同盘符外部暂存与原子切换防删残。校验并解压后，请在解压目录内执行安装脚本（会自动复制运行文件、完成外部备份，并在目标目录按需运行 `npm ci --omit=dev` 安装生产依赖；若目标已有原版且 `package-lock.json` 未变更则复用现有 `node_modules/`）：

```bash
# 原地增强安装（覆盖前自动备份到 ~/.gemini/config/plugin-backups/agy-community-marketplace/，并自动安装生产依赖）
npm run install:plugin
# 或直接执行：node scripts/install.mjs install
```

### 方式 B：从源码构建安装

```bash
npm ci
npm run build:ui
npm run install:plugin
```

### 诊断、修复、回滚与卸载

```bash
# 严格只读环境诊断（不修改任何文件；检查 Node、64 字符上限、Sidecar 编码与共存插件）
npm run doctor

# 仅原地修补已安装插件的 mcp_config.json 与 sidecars/marketplace/sidecar.json（修改前会先备份）
node scripts/install.mjs fix

# 一键回滚至上一次安装前的原版快照（也可通过 --backup <id> 指定备份 ID）
npm run rollback:plugin

# 卸载目标插件目录（保留外部备份目录）
node scripts/install.mjs uninstall
```

常用可选参数（传给 `node scripts/install.mjs <命令>`）：
- `--dry-run`：演练模式，不写入任何文件
- `--project <workspaceDir>`：按项目工作区作用域安装
- `--skip-deps`：安装时跳过 `npm ci --omit=dev`
- `--sidecar-mode auto|electron|node`：手动指定 Sidecar 启动模式

> **重要提醒：避免误点侧边栏 `mp_self_update`**  
> 本分支采用**原地增强**模式安装至 `~/.gemini/config/plugins/agy-community-marketplace/`。请避免在侧边栏误点击上游内置的 **立即更新 / Update Now（`mp_self_update`）**，否则上游原版包会覆盖本分支的 `mp` 短 key、Windows Sidecar 修复与中文界面（侧边栏中文更新横幅已内嵌醒目警告）。  
> 如不慎误点覆盖，请在仓库或 Release 解压目录立即执行 `node scripts/install.mjs fix`（仅修复配置补丁），或运行 `npm run install:plugin`（完整恢复中文界面与全部补丁）。

---

## 五大安全保障零降级

本分支严格保留上游全部本地安全保障，不做任何移除或弱化：

1. **Ed25519 签名校验与防回滚**：校验 `index-v2.json` 与 `denylist.json` 签名，拦截旧版本重放。
2. **固定 Commit SHA + `contentTreeSha256` 完整性校验**：拒绝可变分支下载，拦截 symlink 与 zip-slip 路径穿越。
3. **紧急封禁名单（`denylist`）实时拦截**：安装前实时校验并在已安装时触发卸载警告。
4. **`visibility: ["app"]` LLM 隔离**：10 个内部数据与变更工具严格禁止 AI 智能体直接调用，仅允许侧边栏 UI 交互触发。
5. **代码、Hook 与提示词注入审计**：完整保留 Semgrep AST / Hook / 未锁定远程包审计链路与原始 GitHub 文件行号证据。

---

## 已知限制与共存说明

- **外部插件原始内容语言**：社区插件的原始名称、简介、README 与安全审计代码证据片段均以英文为主。为确保检索准确与审计证据真实，本分支不强行机翻外部插件正文，而是通过内置中文别名表增强双语搜索体验。
- **共存插件验证**：已实测与以下插件无名称、技能或 MCP 冲突：
  - `antigravity-token-usage`
  - `agy-capsule`
  - `agy-fast`
- 运行 `npm run doctor` 可只读检查同级 `plugins/` 目录是否存在旧目录 `antigravity-community-marketplace` 导致的重复入口。

---

## 开发与验收命令

以下命令均与当前 `package.json` 的 `scripts` 逐一对应：

```bash
npm start                # 启动 MCP 服务（node server/index.mjs）
npm run build:ui         # 构建单文件前端产物 ui/dist/marketplace.html
npm run check:compat     # 运行 5 大强制兼容性与安全门禁
npm run check:i18n       # 运行 5 项 i18n 词典、术语与反硬编码中文门禁
npm run sync:check -- <ref>  # 只读比对 UPSTREAM.md 基准与指定上游 ref/tag 的变更差异
npm run test:cn          # 运行中文分支专项回归测试（tests/cn-*.test.mjs）
npm test                 # 运行上游 + 中文分支全量测试
npm run verify           # 等价于 check:compat && check:i18n && test
npm run doctor           # 只读诊断当前已安装插件环境
npm run install:plugin   # 原地增强安装（自动外部备份）
npm run rollback:plugin  # 一键回滚至上一次备份快照
```

---

## 开源协议与致谢

- 协议：[MIT License](LICENSE)（完整保留上游 `Copyright (c) 2026 Phillip Webber`）。
- 上游仓库：[`Domush/antigravity-community-marketplace`](https://github.com/Domush/antigravity-community-marketplace)
- 官方注册表：[`domush.github.io/antigravity-plugin-registry`](https://domush.github.io/antigravity-plugin-registry/)
