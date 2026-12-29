# Antigravity 中文社区插件市场 (`antigravity-community-marketplace-cn`)

> **声明**：本项目是基于开源项目 [`Domush/antigravity-community-marketplace`](https://github.com/Domush/antigravity-community-marketplace)（MIT License，基准版本 `v1.1.4`）的 **简体中文本地化与兼容性增强分支**，**非 Google 官方项目**。衷心致谢原作者 Phillip Webber / Domush / [Everything Antigravity](https://www.youtube.com/@EverythingAntigravity)。

英文简介请参见 [README.en.md](README.en.md) · 上游跟踪与补丁清单请参见 [UPSTREAM.md](UPSTREAM.md)。

> **当前阶段说明**：本仓库目前处于 **M1 + M2 兼容基线阶段**，插件清单版本暂锚定上游 `1.1.4`，侧边栏 UI 仍为原版英文界面；首个完整简体中文版（规划版本号 `v1.1.4-cn.1`）将在 M3（UI 国际化抽离）完成后发布。

---

## 当前已完成能力（M1 + M2）

- **纯净上游 `v1.1.4` 基线**：精确锚定上游 commit `55eca48c39ca074ded4a26590e1618b2f3f62a0f`。
- **修复 MCP 工具名 64 字符硬上限**：将 `mcp_config.json` 中的 server key 由 `community-marketplace` 缩短为 `mp`，11 个工具全限定名长度由 **66–77** 字符降至 **47–58** 字符，避免被 Antigravity `language_server` 拒收。
- **修复 Windows 非 ASCII / 含空格用户名 Sidecar 启动故障**：提供 `scripts/lib/windows-sidecar.mjs`，在 Windows 中文/空格路径环境下自动切换为 `Antigravity.exe` + `ELECTRON_RUN_AS_NODE=1` + 标准 URI 编码的 `--import=file:///...`，解决 `"command": "node"` 报 `'t' is not recognized` 崩溃问题。
- **原地增强安装器 + 自动备份 + 一键回滚 + 只读自检**（`scripts/install.mjs`）：
  - 安装前自动将原版完整备份到插件目录之外（`~/.gemini/config/plugin-backups/agy-community-marketplace/`），绝不会被 Antigravity 误加载为第二个插件。
  - 支持 `install`、`fix`、`rollback`、`uninstall` 与严格只读的 `doctor` 诊断命令。
- **强制验收门禁与 CI**：新增 `npm run check:compat`（UTF-8 无 BOM / 隐私路径 / 语法 / 实时 stdio 工具名长度 / 五大安全红线 / Windows 回退自检）与 GitHub Actions 跨平台 CI（Ubuntu + Windows）。

> **下一步计划（M3）**：抽离 `i18n/zh-CN.json` 与 `i18n/en-US.json`，实现 UI 全面简体中文化、语言切换开关与中英双语搜索。

---

## 五大安全保障零降级

本分支严格保留上游全部本地安全保障，不做任何移除或弱化：

1. **Ed25519 签名校验与防回滚**：校验 `index-v2.json` 与 `denylist.json` 签名，拦截旧版本重放。
2. **固定 Commit SHA + `contentTreeSha256` 完整性校验**：拒绝可变分支下载，拦截 symlink 与 zip-slip 路径穿越。
3. **紧急封禁名单（`denylist`）实时拦截**：安装前实时校验并在已安装时触发卸载警告。
4. **`visibility: ["app"]` LLM 隔离**：10 个内部数据与变更工具严格禁止 AI 智能体直接调用，仅允许侧边栏 UI 交互触发。
5. **代码、Hook 与提示词注入审计**：完整保留 Semgrep AST / Hook / 未锁定远程包审计链路与原始 GitHub 文件行号证据。

---

## 环境要求

- **Antigravity App**：`>= v2.34.0`
- **Node.js**：`>= v22.0.0`
- **操作系统**：Windows 10/11（已兼容含中文/空格的用户目录）、macOS、Linux

---

## 快速使用

```bash
# 1. 安装依赖并构建 UI
npm ci
npm run build:ui

# 2. 原地增强安装（覆盖前会自动备份到 ~/.gemini/config/plugin-backups/agy-community-marketplace/）
npm run install:plugin

# 3. 仅修复已安装插件的 MCP serverKey 与 Windows Sidecar 配置（同样会先备份）
node scripts/install.mjs fix

# 4. 只读环境诊断（检查 Node、64 字符上限、Sidecar 编码与共存插件）
npm run doctor

# 5. 一键回滚至上一次安装前的原版快照
npm run rollback:plugin

# 6. 卸载插件目录（保留外部备份目录）
node scripts/install.mjs uninstall
```

> **提示**：由于采用原地增强模式，请避免在侧边栏误点击上游内置的 **Update Now (`mp_self_update`)**，以免覆盖本分支的 `mp` 短 key 与 Windows Sidecar 启动修复。如不慎覆盖，运行 `node scripts/install.mjs fix` 即可恢复。

---

## 共存说明

已实测与以下插件无名称、技能或 MCP 冲突：
- `antigravity-token-usage`
- `agy-capsule`
- `agy-fast`

运行 `npm run doctor` 可只读检查同级 `plugins/` 目录是否存在旧目录 `antigravity-community-marketplace` 导致的重复入口。

---

## 开发与验收

```bash
npm run check:compat   # 运行 5 大强制兼容性与安全门禁
npm run test:cn        # 运行中文分支专项回归测试（含 Windows Electron-as-Node 冒烟）
npm test               # 运行上游 + 中文分支全量测试
npm run verify         # 等价于 check:compat + test
```

---

## 开源协议与致谢

- 协议：[MIT License](LICENSE)（完整保留上游 `Copyright (c) 2026 Phillip Webber`）。
- 上游仓库：[`Domush/antigravity-community-marketplace`](https://github.com/Domush/antigravity-community-marketplace)
- 注册表：[`domush.github.io/antigravity-plugin-registry`](https://domush.github.io/antigravity-plugin-registry/)
