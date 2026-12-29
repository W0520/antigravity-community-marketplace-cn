# 补丁 002：Windows 非 ASCII / 含空格用户名 Sidecar 启动回退

## 问题描述

在用户目录包含中文字符（非 ASCII）或空格的 Windows 10/11 环境中，上游 `sidecars/marketplace/sidecar.json` 直接配置：

```json
{
  "command": "node",
  "args": ["server.mjs"]
}
```

会导致 Antigravity 启动侧边栏 Sidecar 时反复崩溃，典型日志报错：

```text
't' is not recognized as an internal or external command
```

并在重试 10 次后被停用。

## 修复方案

1. **仓库默认保持纯净**：仓库内的 `sidecars/marketplace/sidecar.json` 不写入任何个人绝对路径，保持上游跨平台默认值 `"command": "node"`。
2. **安装/修复期动态适配**：新增 `scripts/lib/windows-sidecar.mjs`，在 `scripts/install.mjs install` 或 `fix` 时：
   - 当检测到 Windows 平台且 `os.homedir()` 或插件目标目录含非 ASCII 字符或空白字符时（`--sidecar-mode=auto` 默认行为）：
     - 自动探测 `Antigravity.exe` 与 `sidecar_sdk/register_loader.js`；
     - 将目标 `sidecars/marketplace/sidecar.json` 改写为：
       - `command`: 探测到的 `Antigravity.exe` 绝对路径
       - `args`: `["--import=file:///...<URI编码后的路径>.../sidecar_sdk/register_loader.js", "server.mjs"]`
       - `env`: 保留原配置并注入 `"ELECTRON_RUN_AS_NODE": "1"`
   - 文件路径通过 `pathToFileURL()` 标准 URI 编码，例如中文目录名 `张三` 会被编码为 `%E5%BC%A0%E4%B8%89`，空格编码为 `%20`。
   - 若缺失 `Antigravity.exe` 或 `register_loader.js`，则优雅降级回 `"command": "node"` 并输出清晰的中文警告与手动指定参数提示（`--antigravity-exe` / `--register-loader`）。

## 涉及文件

- `scripts/lib/windows-sidecar.mjs`（新增）
- `scripts/install.mjs`（调用 `buildSidecarConfig` 与 `doctor` 诊断）
- `tests/cn-compat.test.mjs`（含单元测试及 Windows 本机 Electron-as-Node 回归冒烟测试）

## 手动切换模式

```bash
# 自动探测（默认）
node scripts/install.mjs fix --sidecar-mode auto

# 强制启用 Electron-as-Node 回退
node scripts/install.mjs fix --sidecar-mode electron

# 强制使用系统 node
node scripts/install.mjs fix --sidecar-mode node
```
