# 补丁 001：缩短 MCP Server Key 以满足 64 字符上限

## 问题描述

Antigravity 的 `language_server` 强制校验所有注册 MCP 工具的全限定名匹配正则：

```text
^[a-zA-Z0-9_-]{1,64}$
```

工具全限定名拼接公式：

```text
mcp_<plugin.json:name>_<mcp_config.json:serverKey>_<toolName>
```

在上游 `Domush/antigravity-community-marketplace` `v1.1.4` 中：

- `plugin.json:name` = `agy-community-marketplace`（25 字符）
- `mcp_config.json:serverKey` = `community-marketplace`（21 字符）
- 前缀 `mcp_agy-community-marketplace_community-marketplace_` 已占 **52 字符**
- 拼接 11 个工具名后，全限定名长度达到 **68–77 字符**，全部超过 64 字符硬上限并被拒收。

## 修复方案

将 `mcp_config.json` 中的 `mcpServers` 键名由 `"community-marketplace"` 缩短为 `"mp"`，不改动 `server/index.mjs` 中 `McpServer` 实例名与其他核心逻辑。

- 新前缀 `mcp_agy-community-marketplace_mp_` = **33 字符**
- 11 个工具全限定名长度降至 **47–58 字符**（全部 `<= 64`）

## 全部 11 个工具长度对照

| 工具名 (`toolName`) | 原版全限定名长度 | 修复后全限定名 | 修复后长度 | 可见性 (`visibility`) |
| :--- | :---: | :--- | :---: | :--- |
| `open_marketplace` | 68 | `mcp_agy-community-marketplace_mp_open_marketplace` | 49 | `["model", "app"]` |
| `mp_get_bootstrap` | 68 | `mcp_agy-community-marketplace_mp_mp_get_bootstrap` | 49 | `["app"]` |
| `mp_check_updates` | 68 | `mcp_agy-community-marketplace_mp_mp_check_updates` | 49 | `["app"]` |
| `mp_get_plugin_detail` | 72 | `mcp_agy-community-marketplace_mp_mp_get_plugin_detail` | 53 | `["app"]` |
| `mp_install_plugin` | 69 | `mcp_agy-community-marketplace_mp_mp_install_plugin` | 50 | `["app"]` |
| `mp_toggle_plugin` | 68 | `mcp_agy-community-marketplace_mp_mp_toggle_plugin` | 49 | `["app"]` |
| `mp_uninstall_plugin` | 71 | `mcp_agy-community-marketplace_mp_mp_uninstall_plugin` | 52 | `["app"]` |
| `mp_update_prefs` | 67 | `mcp_agy-community-marketplace_mp_mp_update_prefs` | 48 | `["app"]` |
| `mp_apply_pending_updates` | 76 | `mcp_agy-community-marketplace_mp_mp_apply_pending_updates` | 57 | `["app"]` |
| `mp_cancel_pending_updates` | 77 | `mcp_agy-community-marketplace_mp_mp_cancel_pending_updates` | 58 | `["app"]` |
| `mp_self_update` | 66 | `mcp_agy-community-marketplace_mp_mp_self_update` | 47 | `["app"]` |

## 涉及文件

- `mcp_config.json`：键名 `"community-marketplace"` → `"mp"`
- `tests/config-normalization-and-version.test.mjs`：对应读取断言由 `mcpServers["community-marketplace"]` 适配为 `mcpServers["mp"]`

## 验收方式

运行 `npm run check:compat`，自动启动真实 MCP stdio server 并断言 `tools/list` 返回的全部工具全限定名长度 `<= 64` 且匹配 `^[a-zA-Z0-9_-]{1,64}$`。
