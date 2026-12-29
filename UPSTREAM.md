# 上游同步跟踪（UPSTREAM.md）

本文件记录 `antigravity-community-marketplace-cn` 当前跟踪的上游版本、精确 commit SHA 及全部最小化兼容性补丁，便于每次上游发版时低成本对比与合并。

## 1. 当前基准信息

| 项目 | 值 |
| :--- | :--- |
| 上游仓库 | `https://github.com/Domush/antigravity-community-marketplace` |
| 开源协议 | MIT License（保留原作者 `Phillip Webber` 版权声明） |
| 公共注册表 | `https://domush.github.io/antigravity-plugin-registry` |
| 当前基准版本 | `v1.1.5` |
| 基准 Commit SHA | `e60f5627305e56be24f8395817c602e389e1b0d0` |
| 当前中文版本号 | `v1.1.5-cn.2` |
| 安装策略 | 原地增强（覆盖前自动备份到 `~/.gemini/config/plugin-backups/agy-community-marketplace/`） |

## 2. 已应用的最小化补丁清单

| 补丁文档 | 影响范围 | 说明 |
| :--- | :--- | :--- |
| [patches/001-mcp-short-server-key.md](patches/001-mcp-short-server-key.md) | `mcp_config.json`, `tests/config-normalization-and-version.test.mjs` | 将 MCP server key 由 `community-marketplace` 缩短为 `mp`，使 11 个工具全限定名长度降至 47–58 字符（满足 `<= 64` 硬上限）。 |
| [patches/002-windows-sidecar-fallback.md](patches/002-windows-sidecar-fallback.md) | `scripts/lib/windows-sidecar.mjs`, `scripts/install.mjs`, `tests/cn-compat.test.mjs` | 安装/修复时自动探测 Windows 非 ASCII 或含空格路径，生成 `Antigravity.exe` + `ELECTRON_RUN_AS_NODE=1` + URI 编码 `--import=file:///...` 配置；仓库默认 `sidecar.json` 保持纯净跨平台默认值。 |
| 宿主静态显示标题中文化 | `plugin.json`, `sidecars/marketplace/sidecar.json`, `server/index.mjs`, `tests/sidecar-server.test.mjs` | 仅将面向用户的 6 处显示标题统一改为 `社区插件`（`plugin.json:name = "agy-community-marketplace"` 内部标识不变）；宿主静态清单标题不受侧边栏内嵌 `en-US` 语言切换开关影响。 |

## 3. 原地增强与 `mp_self_update` 注意事项

本分支采用**原地增强**模式安装至 `~/.gemini/config/plugins/agy-community-marketplace/`。

- 上游插件内置了 `mp_self_update`（侧边栏红色横幅的 `Update Now`），该功能会从上游注册表拉取原版压缩包并在重启后替换当前目录。
- **提醒**：在中文分支发布正式同步前，若在侧边栏误点击上游内置更新，可能会覆盖本地 `mp` 短 key 与 Windows Sidecar 启动修复。若不慎覆盖，只需在仓库根目录执行 `node scripts/install.mjs fix` 或重新执行 `node scripts/install.mjs install` 即可立即恢复。

## 4. 后续同步上游流程

1. 首次配置上游 remote（如已配置可跳过）：
   ```bash
   git remote add upstream https://github.com/Domush/antigravity-community-marketplace.git
   ```
2. 获取上游新标签或分支（不修改当前工作区）：
   ```bash
   git fetch upstream --tags
   # 或仅获取指定标签：git fetch --depth 1 upstream tag v<新版本>
   ```
3. 运行只读上游比对脚本（自动读取本文件锚定的基准 Commit SHA，不破坏当前分支）：
   ```bash
   npm run sync:check -- v<新版本>
   # 或指定 remote ref / FETCH_HEAD：
   node scripts/sync-upstream.mjs upstream/v<新版本>
   node scripts/sync-upstream.mjs --target FETCH_HEAD --json
   ```
   脚本会自动输出变更文件统计与增删行数，并重点高亮以下 6 类高风险区域：
   - `mcp_config.json`（核查 `mp` 短 server key 与 64 字符上限）
   - `sidecars/marketplace/sidecar.json`（核查 Windows 非 ASCII/空格路径回退逻辑）
   - `server/` 安全校验逻辑（核查五大安全红线）
   - `ui/src/`（提示同步更新 `i18n/en-US.json`、`i18n/zh-CN.json` 词条）
   - MCP 工具列表（静态比对增删工具与 64 字符全限定名校验）
   - `.github/workflows/`（核查 CI、`release.yml` 与 `publish.yml` 手动触发锁）
4. 合并并补齐补丁与词条后，运行全量门禁：`npm run build:ui && npm run verify`
5. 更新本文件、`CHANGELOG.md` 与 `PROMPT.md` 中的基准版本与 SHA。
