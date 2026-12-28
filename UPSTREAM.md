# 上游同步跟踪（UPSTREAM.md）

本文件记录 `antigravity-community-marketplace-cn` 当前跟踪的上游版本、精确 commit SHA 及全部最小化兼容性补丁，便于每次上游发版时低成本对比与合并。

## 1. 当前基准信息

| 项目 | 值 |
| :--- | :--- |
| 上游仓库 | `https://github.com/Domush/antigravity-community-marketplace` |
| 开源协议 | MIT License（保留原作者 `Phillip Webber` 版权声明） |
| 公共注册表 | `https://domush.github.io/antigravity-plugin-registry` |
| 当前基准版本 | `v1.1.4` |
| 基准 Commit SHA | `55eca48c39ca074ded4a26590e1618b2f3f62a0f` |
| 规划中文版本号 | `v1.1.4-cn.1` |
| 安装策略 | 原地增强（覆盖前自动备份到 `~/.gemini/config/plugin-backups/agy-community-marketplace/`） |

## 2. 已应用的最小化补丁清单

| 补丁文档 | 影响范围 | 说明 |
| :--- | :--- | :--- |
| [patches/001-mcp-short-server-key.md](patches/001-mcp-short-server-key.md) | `mcp_config.json`, `tests/config-normalization-and-version.test.mjs` | 将 MCP server key 由 `community-marketplace` 缩短为 `mp`，使 11 个工具全限定名长度降至 47–58 字符（满足 `<= 64` 硬上限）。 |
| [patches/002-windows-sidecar-fallback.md](patches/002-windows-sidecar-fallback.md) | `scripts/lib/windows-sidecar.mjs`, `scripts/install.mjs`, `tests/cn-compat.test.mjs` | 安装/修复时自动探测 Windows 非 ASCII 或含空格路径，生成 `Antigravity.exe` + `ELECTRON_RUN_AS_NODE=1` + URI 编码 `--import=file:///...` 配置；仓库默认 `sidecar.json` 保持纯净跨平台默认值。 |

## 3. 原地增强与 `mp_self_update` 注意事项

本分支采用**原地增强**模式安装至 `~/.gemini/config/plugins/agy-community-marketplace/`。

- 上游插件内置了 `mp_self_update`（侧边栏红色横幅的 `Update Now`），该功能会从上游注册表拉取原版压缩包并在重启后替换当前目录。
- **提醒**：在中文分支发布正式同步前，若在侧边栏误点击上游内置更新，可能会覆盖本地 `mp` 短 key 与 Windows Sidecar 启动修复。若不慎覆盖，只需在仓库根目录执行 `node scripts/install.mjs fix` 或重新执行 `node scripts/install.mjs install` 即可立即恢复。

## 4. 后续同步上游流程

1. 获取新标签：`git fetch --depth 1 upstream tag v<新版本>`
2. 对比差异：`git diff 55eca48c39ca074ded4a26590e1618b2f3f62a0f..FETCH_HEAD --stat`
3. 重点检查：`mcp_config.json`、`sidecars/marketplace/sidecar.json`、新增/变更 MCP 工具、五大安全机制与 UI 文案变更。
4. 运行全量门禁：`npm run build:ui && npm run verify`
5. 更新本文件、`CHANGELOG.md` 与 `PROMPT.md` 中的基准版本与 SHA。
