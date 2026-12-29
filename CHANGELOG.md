# Changelog

All notable changes to `antigravity-community-marketplace` will be documented in this file.

## [1.1.5-cn.2] - 2026-12-29 (基于上游 v1.1.5)

> 本节记录中文分支基于上游 `Domush/antigravity-community-marketplace` `v1.1.5`（commit `e60f5627305e56be24f8395817c602e389e1b0d0`）的中文化体验完善与安装器原子切换加固。清单文件（`package.json`、`plugin.json`、`package-lock.json`）继续锚定上游 `"1.1.5"`，`plugin.json` 内部 `"name"` 保持 `"agy-community-marketplace"`。

### 新增与改进
- **宿主显示标题中文化**：将 `plugin.json`（`displayName`）、`sidecars/marketplace/sidecar.json`（3 处标题字段）及 `server/index.mjs`（`open_marketplace` 两处 `entrypoints[].title`）统一显示为 `社区插件`（保留内部标识与安全校验不变，同步更新 `tests/sidecar-server.test.mjs`）。
- **发布说明结构化小标题映射**：为 `ui/src/markdown.js` 增加可选 `headingTranslator` 回调并经 HTML 转义；仅在详情抽屉「发布说明」渲染层（`zh-CN`）按精确白名单将 `Added` / `Improved` / `Fixed` / `Changed` / `Removed` / `Deprecated` / `Security` / `Breaking` / `Breaking Changes` 映射为中文（`en-US` 原样返回，不触碰 README 正文、代码块或安全审计证据）。
- **窄栏与详情抽屉内语言切换（3A + 3B）**：优化窄栏（`<= 520px`）顶栏操作区排布防挤压，并在详情抽屉头部新增 `data-toggle-lang` 一键中/英切换按钮（切换时保持当前插件抽屉与激活 Tab 不关闭，即时刷新抽屉文案与发布说明小标题）。
- **词典与测试基线提升**：对称词典增至 **335** 个叶子 key（19 条核心术语、271 处源码引用零硬编码中文），新增发布说明映射与抽屉语言切换回归测试。

### 修复
- **加固安装器原子暂存与切换（防删残）**：重构 `scripts/install.mjs` 的 `runInstall`，将运行文件复制、按最终目标路径计算的 URI 编码补丁写入与按需 `npm ci --omit=dev` 前置到同盘符且位于 `plugins/` 之外的暂存目录；改用两步 `renameSync` 切换（第二步失败自动回滚原目录，清理旧目录遇占用仅输出非致命警告）。
- **保护有效备份指针 `latest.json`**：备份现有目录前校验 `plugin.json` 完整性，若检测到残缺目录则单独留存现场快照而不覆盖原有完好 `latest.json`。
- **友好中文占用报错与回归测试**：捕获 `EPERM` / `EBUSY` / `EACCES` 时输出包含「完全退出 Antigravity（含系统托盘与后台 Sidecar 进程）」与原始错误码的清晰中文提示（消除 Windows 非 ASCII 路径乱码），并在 `tests/cn-installer.test.mjs` 新增 5 条原子切换、回滚、残缺快照保护与 `--dry-run` 回归测试。

---

## [1.1.5-cn.1] - 2026-12-29 (基于上游 v1.1.5)

> 本节记录中文分支基于上游 `Domush/antigravity-community-marketplace` `v1.1.5`（commit `e60f5627305e56be24f8395817c602e389e1b0d0`）的同步更新。清单文件（`package.json`、`plugin.json`、`package-lock.json`）已同步锚定上游 `1.1.5` 以守住版本一致性测试。

### 同步与改进
- **修复卡片操作下拉菜单裁切**：同步上游 `.mp-card.has-open-menu` 样式（`content-visibility: visible; position: relative; z-index: 8;`），解除相邻卡片绘制裁剪并确保下拉菜单高于兄弟卡片、同时低于顶栏 `#btn-lang-toggle`（`z-index: 10`）与详情抽屉（`z-index: 40/50`）。
- **推荐排序对齐公开 Web 注册表**：新增并接入 `ui/src/ranking.js`（`M1_exp_s45` 实时评分公式），默认推荐排序改为实时综合 Stars、活跃度、npm 下载量、风险等级、审计发现、能力惩罚及发布完整性，与公开 Web 注册表保持一致。
- **保留中文分支全部补丁与资产**：完整保留 `mp` 短 MCP server key、Windows 非 ASCII/空格路径 Sidecar 回退、全界面简体中文与中英双语搜索（327 条对称词条，上游 `v1.1.5` 无新增可见文案）、跨平台 CI 修复及五大安全红线零降级。

---

## [1.1.5] - 2026-12-28

### Improved
- **Unclipped Card Action Menus:** Displays plugin card action dropdown menus cleanly over neighboring cards so every install, disable, and uninstall option remains fully visible and accessible.
- **Registry-Matched Recommended Ranking:** Computes **Recommended** plugin ordering live using the same balanced scoring as the public web registry—factoring in stars, maintenance recency, verified npm popularity, release completeness, and security posture—so your sidebar matches the website order.

## [1.1.4-cn.1] - 2026-12-29 (基于上游 v1.1.4)

> 本节记录中文分支基于上游 `Domush/antigravity-community-marketplace` `v1.1.4`（commit `55eca48c39ca074ded4a26590e1618b2f3f62a0f`）筹备首个公开中文版 `v1.1.4-cn.1` 的全部变更。为守住 `tests/config-normalization-and-version.test.mjs` 一致性测试，`package.json`、`plugin.json`、`package-lock.json` 继续锚定上游 `1.1.4`。

### 新增
- **开源仓库与兼容基线（M1–M2）**：精确导入上游 `v1.1.4` 基线；新增跨平台原地增强安装器 `scripts/install.mjs`（支持 `install`、`fix`、`rollback`、`uninstall` 与严格只读 `doctor`，覆盖前自动备份至 `~/.gemini/config/plugin-backups/agy-community-marketplace/`）；新增 `scripts/check-compat.mjs` 5 大验收门禁与 `tests/cn-compat.test.mjs`、`tests/cn-installer.test.mjs` 回归测试；补充 `UPSTREAM.md`、`patches/`、`.github/workflows/ci.yml` 与中文 Bug 反馈模板。
- **全界面简体中文与双语搜索（M3）**：抽离 `ui/src/i18n.js`、`i18n/en-US.json` 与 `i18n/zh-CN.json`（327 个 100% 对称叶子 key）、`i18n/glossary.json`（19 条核心术语）及 `i18n/search-aliases.json`（分类/关键词/插件双语别名）；侧边栏顶栏支持一键中/英切换（`localStorage` 记忆与 `?lang=zh-CN|en-US` 白名单）；支持带词边界防误命中与 `WeakMap` 缓存的中英双语搜索；自更新横幅内嵌中英双语覆盖风险与 `node scripts/install.mjs fix` 恢复提示。
- **i18n 自动化门禁（M3）**：新增 `scripts/check-i18n.mjs`（校验 JSON 合法性与重复 key、双语 key 对称、占位符一致、19 条核心术语对齐、源码引用 key 与反硬编码中文扫描）及 `tests/cn-i18n.test.mjs` 专项测试。
- **开源门面定稿与零构建 Release 打包（M4）**：定稿 `README.md`、`README.en.md`、`CONTRIBUTING.md`、`CHANGELOG.md` 与 `PROMPT.md`；新增 `.github/workflows/release.yml`，支持手动触发或推送 `v*-cn.*` tag 时自动运行 `npm ci`、`npm run build:ui`、`npm run verify`，仅按白名单打包预构建插件文件（排除 `node_modules/`、`.git/`、`.artifacts/`、`.docs/`、`tests/`）并生成 SHA256 校验和；将 `.github/workflows/publish.yml` 锁定为仅 `workflow_dispatch` 手动触发，防止推送 `v*-cn.*` tag 时误触发上游 npm 发布。
- **上游同步只读比对与发版自检（M5）**：新增 `scripts/sync-upstream.mjs` 与 `npm run sync:check` 快捷命令，自动读取 `UPSTREAM.md` 锚定的基准 Commit SHA，只读比对指定上游 ref/tag 并高亮 `mcp_config.json`、`sidecars/marketplace/sidecar.json`、`server/` 安全校验逻辑、`ui/src/`（i18n 同步提示）、MCP 工具列表与 `.github/workflows/`；配套补充 `tests/cn-sync-upstream.test.mjs` 单元测试，并完善零构建 zip 安装说明（提示通过安装脚本自动安装生产依赖）。

### 修复
- 将 `mcp_config.json` 中的 MCP server key 由 `community-marketplace` 缩短为 `mp`，使 11 个工具全限定名长度降至 47–58 字符（满足 Antigravity `<= 64` 字符硬上限）。
- 新增 `scripts/lib/windows-sidecar.mjs`，在 Windows 非 ASCII 或含空格用户名环境下自动生成 `Antigravity.exe` + `ELECTRON_RUN_AS_NODE=1` + 标准 URI 编码 `--import=file:///...` 配置，解决 `"command": "node"` 启动崩溃问题。

### 已知限制
- 外部社区插件的原始名称、简介、README 与安全审计代码证据片段以英文为主（保留原文以确保检索准确与审计证据真实，中文双语搜索通过内置别名表增强匹配）。
- 原地增强模式下请避免在侧边栏误点击上游内置的 `Update Now`（`mp_self_update`），如不慎覆盖可通过 `node scripts/install.mjs fix` 或 `npm run install:plugin` 恢复。

---

## [1.1.4] - 2026-12-27

### Added
- **Everything Antigravity YouTube Branding:** Highlights the companion **@EverythingAntigravity** YouTube channel across the sidebar header and a compact scrollable channel callout for 60-second plugin reviews, Antigravity 2.0 news, and how-to guides.
- **Official Plugin Frame & Ribbon:** Displays a flush cyan top ribbon (**Official @EverythingAntigravity plugin**) and subtle framed card border on official plugins from `@EverythingAntigravity`.

### Improved
- **Tracking Indicator Alignment:** Surfaces third-party analytics and telemetry tracking indicators clearly on plugin cards and inside security audit summaries.

## [1.1.3] - 2026-12-13

### Improved
- **Clearer Card Security Signals:** Displays clickable non-zero high and medium security flag counts alongside risk badges, critical threat indicators, verified npm badges, credential badges, and install-scope status directly on plugin cards for faster security evaluation.

## [1.1.2] - 2026-12-13

### Improved
- **Instant Marketplace Loading & Smoother Browsing:** Opens directly from your verified local catalog cache while refreshing updates quietly in the background, speeds up local plugin discovery, streamlines update checks into a single pass, and renders the catalog smoothly in incremental batches as you scroll or search.

## [1.1.1] - 2026-12-10

### Improved
- **Cleaner Plugin Cards & Author Filtering:** Displays full plugin descriptions directly without a Read more toggle, allows card titles to wrap cleanly across two lines, prevents bottom-row capability pills from clipping vertically, and lets you click any author name to filter plugins by that author.

## [1.1.0] - 2026-12-10

### Added
- **Streamlined Catalog Sync:** Connects directly to the compact signed v2 registry catalog for fast catalog loading while hydrating full release provenance and audit details seamlessly on demand.
- **Recommended Ranking & On npm Filter:** Defaults to a balanced **Recommended** sort order factoring in stars, maintenance recency, security posture, and verified npm popularity, plus an **On npm** filter chip inside the filter drawer.

### Improved
- **Expanded Card Capability Badges:** Displays up to six capability and status badges on each plugin card, cleanly constrained to two rows without overflowing.

## [1.0.13] - 2026-12-05

### Improved
- **Automatic Runtime Dependency Setup:** Automatically installs required Node.js dependencies during plugin installations, updates, and marketplace self-updates—keeping dependencies intact across restarts with atomic rollbacks.

## [1.0.11] - 2026-12-05

### Improved
- **Focused Permission Diffs on Updates:** Streamlined the update review drawer so Permission Diffs display only newly added or removed capabilities—or a clear confirmation when no permissions have changed—making updates faster and easier to review.

## [1.0.10] - 2026-12-02

### Improved
- **Updated Documentation & Package Overview:** Refreshed the README and npm package overview with clearer installation guidance, updated visuals, and current plugin catalog details alongside the latest in-app self-update support.

## [1.0.9] - 2026-12-02

### Added
- **In-App Marketplace Self-Update:** Added one-click **Update Now** support in the marketplace update banner to download, verify, and stage updates for Community Plugins itself—completing automatically when you restart the Antigravity App while keeping the marketplace hidden from regular plugin listings and warning when replacing git or symlinked installations.

## [1.0.8] - 2026-11-28

### Improved
- **Seamless Active Plugin Updates:** Automatically updates active plugin files in place when folders are busy and stages updates in an isolated staging area to finish automatically when you restart the Antigravity App, using clean author-and-plugin folder names and allowing pending updates to be cancelled cleanly.
- **Reliable Background Update Completion:** Launches an independent background updater using your system Node runtime that waits until all Antigravity processes exit before completing staged plugin updates, keeps sidebar and background storage unified, prevents duplicate updaters from interrupting active updates, and records diagnostic logs for troubleshooting.
- **Plugin Manager Icon & Display Name:** Updated the plugin manifest so Antigravity's Plugins view displays the Community Plugins title and icon.
- **Rich README Rendering (Images, Tables & GitHub-Flavored Markdown):** Uses a bundled Markdown renderer with strict sanitization to display README images, badges, tables, nested lists, and release notes cleanly inside the plugin details drawer.
- **Clearer Update Review & Scope Safety:** Displays all release notes since your installed version alongside permission diffs when reviewing updates, automatically closes the detail drawer after confirming an update, places a Back button in the top-left of the detail drawer with the README & Notes tab first, shows a prominent amber pending-restart notice, prevents duplicate pending updates or repeated update clicks, enforces single-scope installs with clear warnings, treats matched local plugins like standard updates, shows update actions directly in Details, and surfaces action errors inside the drawer.
- **Safer Installed Plugin Controls:** Highlights **Disable** (or **Enable** when paused) as the default card action for up-to-date installed plugins—with **Update** kept primary whenever an update is available—and moves **Uninstall** into the action dropdown menu to prevent accidental removals.

## [1.0.7] - 2026-11-27

### Added
- **Automated Release Publishing:** Added automated GitHub Release creation with changelog release notes alongside npm package publishing for tagged releases.

## [1.0.6] - 2026-11-27

### Improved
- **Streamlined Plugin Card & Header UI:** Added a custom marketplace icon and refined sidebar header, simplified upgrade buttons to `Update`, combined install/disable/uninstall actions into a contextual split button with bright `Install` and `Details` styling, replaced `Hide` with an eye icon aligned beside a larger star icon, and hid the project selector pill by default.
- **Cleaner Catalog & Installed Views:** Excluded the marketplace plugin itself from browsable and installed plugin listings so updates are handled exclusively through the dedicated marketplace update banner.

## [1.0.5] - 2026-11-27

### Improved
- **Expanded Plugin Discovery Documentation:** Updated plugin submission guidance to cover both `agy-plugin` and `antigravity-plugin` repository topics.

## [1.0.4] - 2026-11-27

### Improved
- **Instant Plugin Details & README Rendering:** Renders large and badge-rich plugin READMEs smoothly and responsively inside the details drawer, including complex links and image badges.
- **Snappy Drawer Navigation:** Keeps rapid plugin detail selections in sync so switching between plugins always displays the latest selected plugin information cleanly.

## [1.0.3] - 2026-11-27

### Improved
- **Collapsible Compact Filter Bar:** Moves category, surface, risk, credential, and sort controls into an expandable filter drawer with an active filter count badge and quick reset, keeping plugin cards immediately visible at the top of the sidebar.
- **Plugin Icons & Monogram Fallbacks:** Displays plugin and author icons across marketplace cards and detail drawer headers with clean two-letter monogram badges when no icon image is present.
- **Direct Details & Audit Navigation:** Adds dedicated Details and Audit actions on every plugin card along with hover tooltips and expandable descriptions.
- **Clearer Security Context & Tooltips:** Adds helpful tooltips across controls, risk tiers, and capability badges, and enriches security scan findings with plain-language capability context and clean source-inspection guidance.
- **Focused Collision Warnings:** Highlights genuine slash command, MCP server, and custom agent conflicts while allowing multiple plugins to subscribe to standard Antigravity lifecycle events seamlessly.
- **Version-Aware Plugin Tracking:** Compares full semantic versions (including prerelease tags) so locally installed plugins ahead of the catalog release display clear local-ahead status badges and accurate update counts.
- **Explicit Downgrade Confirmation:** Provides an optional registry adoption action with a clear version comparison and confirmation notice inside the security audit drawer when adopting an older catalog release over a newer local installation.

## [1.0.2] - 2026-11-27

### Added
- **Dedicated Sidebar Panel Integration:** Community Plugins now registers as a native sidebar view in the Google Antigravity App, syncing automatically with your active workspace and editor theme.
- **Responsive Compact Layout:** Adapts header controls, filters, plugin cards, and audit views cleanly to narrow sidebar panel widths.

## [1.0.1] - 2026-11-27

### Added
- **One-Command Installer & Setup:** Install and configure the Community Plugin Marketplace directly from your terminal with automated global or project-level setup and clean uninstallation support.
- **Ready-to-Use Bundled Sidebar Interface:** Ships with a pre-built sidebar interface right out of the box for instant startup with no extra build steps required.

## [1.0.0] - 2026-11-27

### Added
- **Sidebar Community Plugin Marketplace:** Browse, search, filter, favorite, and organize community-made Google Antigravity App plugins directly from the sidebar.
- **Signed Registry & Integrity Verification:** Verifies the community catalog and emergency denylist with digital signatures and immutable commit pinning before installing or updating plugins.
- **Security Audit Drawer & Permission Diffs:** Review security findings, risk tiers, and credential requirements prior to installation, and inspect newly added permissions before applying updates.
- **Global & Project-Scoped Management:** Install plugins globally or per project, pause plugins non-destructively by toggling them on or off, and uninstall cleanly.
- **Local Plugin Discovery & Collision Detection:** Automatically recognizes manually installed plugins for update tracking and warns about conflicting commands, servers, agents, or hooks.
- **Runtime & Platform Pre-Flight Checks:** Verifies required local runtimes and flags platform compatibility warnings before installing plugins with local servers or lifecycle hooks.
