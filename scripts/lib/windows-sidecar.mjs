/**
 * Windows 非 ASCII / 含空格用户名环境下 Sidecar 启动兼容性回退工具。
 *
 * 背景：
 * 在包含中文或空格用户名的 Windows 环境中，sidecar.json 直接配置 `"command": "node"`
 * 可能导致 Antigravity 启动侧边栏进程时反复崩溃（如 `'t' is not recognized as an internal or external command`）。
 * 启用回退时，改用 `Antigravity.exe` + `ELECTRON_RUN_AS_NODE=1` + 标准 URI 编码的
 * `--import=file:///.../sidecar_sdk/register_loader.js` 启动 `server.mjs`。
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * 判断字符串是否包含非 ASCII 字符或空白字符。
 * @param {unknown} value
 * @returns {boolean}
 */
export function hasNonAsciiOrSpace(value) {
  if (typeof value !== "string" || value.length === 0) {
    return false;
  }
  return /[^\x00-\x7F]/.test(value) || /\s/.test(value);
}

/**
 * 判断当前环境是否需要启用 Electron-as-Node Sidecar 启动回退。
 * @param {object} [options]
 * @param {string} [options.platform]
 * @param {string} [options.homeDir]
 * @param {string} [options.pluginDir]
 * @param {"auto"|"electron"|"node"} [options.mode]
 * @returns {boolean}
 */
export function needsElectronSidecarFallback({
  platform = process.platform,
  homeDir = os.homedir(),
  pluginDir = "",
  mode = "auto",
} = {}) {
  const normalizedMode = String(mode || "auto").toLowerCase();
  if (normalizedMode === "electron") return true;
  if (normalizedMode === "node") return false;
  if (normalizedMode !== "auto") {
    throw new Error(`不支持的 --sidecar-mode 参数: ${mode}（可选值: auto | electron | node）`);
  }
  if (platform !== "win32") return false;
  return hasNonAsciiOrSpace(homeDir) || hasNonAsciiOrSpace(pluginDir);
}

/**
 * 跨平台路径拼接：传入 Windows 盘符路径（如 Linux CI 下的虚拟路径 C:\Users\张三）时
 * 使用 path.win32.join，避免在非 Windows 宿主机上拼出混合斜杠。
 * @param {string} base
 * @param {...string} segments
 * @returns {string}
 */
function joinPlatformPath(base, ...segments) {
  return /^[A-Za-z]:\\/.test(base)
    ? path.win32.join(base, ...segments)
    : path.join(base, ...segments);
}

/**
 * 在常见安装位置中探测 Antigravity.exe。
 * @param {object} [options]
 * @param {NodeJS.ProcessEnv} [options.env]
 * @param {(p: string) => boolean} [options.existsSyncFn]
 * @param {string|null} [options.overridePath]
 * @returns {string|null}
 */
export function detectAntigravityExecutable({
  env = process.env,
  existsSyncFn = fs.existsSync,
  overridePath = null,
} = {}) {
  const candidates = [];
  if (overridePath) candidates.push(overridePath);
  if (env.ANTIGRAVITY_EXE) candidates.push(env.ANTIGRAVITY_EXE);
  if (env.LOCALAPPDATA) {
    candidates.push(joinPlatformPath(env.LOCALAPPDATA, "Programs", "antigravity", "Antigravity.exe"));
    candidates.push(joinPlatformPath(env.LOCALAPPDATA, "Programs", "Antigravity", "Antigravity.exe"));
  }
  if (env.ProgramFiles) {
    candidates.push(joinPlatformPath(env.ProgramFiles, "Antigravity", "Antigravity.exe"));
    candidates.push(joinPlatformPath(env.ProgramFiles, "antigravity", "Antigravity.exe"));
  }

  for (const candidate of candidates) {
    if (candidate && existsSyncFn(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * 探测 sidecar_sdk 的 register_loader.js 路径。
 * @param {object} [options]
 * @param {string} [options.homeDir]
 * @param {(p: string) => boolean} [options.existsSyncFn]
 * @param {string|null} [options.overridePath]
 * @returns {string|null}
 */
export function detectSidecarRegisterLoader({
  homeDir = os.homedir(),
  existsSyncFn = fs.existsSync,
  overridePath = null,
} = {}) {
  const candidates = [];
  if (overridePath) candidates.push(overridePath);
  if (homeDir) {
    candidates.push(
      joinPlatformPath(homeDir, ".gemini", "antigravity", "lib", "node_modules", "sidecar_sdk", "register_loader.js")
    );
    candidates.push(
      joinPlatformPath(homeDir, ".gemini", "config", "node_modules", "sidecar_sdk", "register_loader.js")
    );
  }

  for (const candidate of candidates) {
    if (candidate && existsSyncFn(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * 将 register_loader.js 路径编码为标准 file:// URI 并拼装为 Node --import 参数。
 * 使用 pathToFileURL 确保中文、空格等字符被正确 URI 编码（例如 `张三` -> `%E5%BC%A0%E4%B8%89`）。
 * @param {string} registerLoaderPath
 * @returns {string}
 */
export function encodeLoaderImportArg(registerLoaderPath) {
  if (!registerLoaderPath || typeof registerLoaderPath !== "string") {
    throw new TypeError("encodeLoaderImportArg 需要非空的 registerLoaderPath 字符串。");
  }
  // 在 Linux/macOS 下对传入的 Windows 风格路径（如单元测试虚拟路径 C:\Users\张三\...）做兼容转换
  if (/^[A-Za-z]:\\/.test(registerLoaderPath)) {
    const normalized = registerLoaderPath.replace(/\\/g, "/");
    const encoded = normalized
      .split("/")
      .map((seg, idx) => (idx === 0 ? seg : encodeURIComponent(seg)))
      .join("/");
    return `--import=file:///${encoded}`;
  }
  return `--import=${pathToFileURL(path.resolve(registerLoaderPath)).href}`;
}

/**
 * 基于基础 sidecar.json 生成适配当前环境的配置对象。
 * @param {object} baseConfig
 * @param {object} [options]
 * @returns {{
 *   config: object,
 *   modeApplied: "electron"|"node",
 *   reason: string,
 *   warnings: string[],
 *   antigravityExe: string|null,
 *   registerLoaderPath: string|null
 * }}
 */
export function buildSidecarConfig(baseConfig, options = {}) {
  const {
    platform = process.platform,
    homeDir = os.homedir(),
    pluginDir = "",
    mode = "auto",
    env = process.env,
    existsSyncFn = fs.existsSync,
    antigravityExeOverride = null,
    registerLoaderOverride = null,
  } = options;

  if (!baseConfig || typeof baseConfig !== "object" || Array.isArray(baseConfig)) {
    throw new TypeError("buildSidecarConfig 需要合法的 sidecar.json 对象。");
  }

  const cloned = JSON.parse(JSON.stringify(baseConfig));
  const warnings = [];
  const shouldFallback = needsElectronSidecarFallback({ platform, homeDir, pluginDir, mode });

  if (!shouldFallback) {
    cloned.command = "node";
    cloned.args = ["server.mjs"];
    if (cloned.env && typeof cloned.env === "object") {
      delete cloned.env.ELECTRON_RUN_AS_NODE;
      if (Object.keys(cloned.env).length === 0) {
        delete cloned.env;
      }
    }
    return {
      config: cloned,
      modeApplied: "node",
      reason:
        mode === "node"
          ? "已通过 --sidecar-mode=node 显式指定使用系统 node。"
          : "当前路径为纯 ASCII 且不含空格（或非 Windows 环境），使用跨平台默认 node 模式。",
      warnings,
      antigravityExe: null,
      registerLoaderPath: null,
    };
  }

  const antigravityExe = detectAntigravityExecutable({
    env,
    existsSyncFn,
    overridePath: antigravityExeOverride,
  });
  const registerLoaderPath = detectSidecarRegisterLoader({
    homeDir,
    existsSyncFn,
    overridePath: registerLoaderOverride,
  });

  if (!antigravityExe || !registerLoaderPath) {
    const missing = [];
    if (!antigravityExe) missing.push("Antigravity.exe");
    if (!registerLoaderPath) missing.push("sidecar_sdk/register_loader.js");

    warnings.push(
      `检测到需要启用 Windows Electron-as-Node 回退，但未找到: ${missing.join(", ")}。` +
        `已自动降级回 "command": "node"。如侧边栏启动报 "'t' is not recognized"，` +
        `请使用 --antigravity-exe 与 --register-loader 手动指定路径后重新执行 fix。`
    );

    cloned.command = "node";
    cloned.args = ["server.mjs"];
    if (cloned.env && typeof cloned.env === "object") {
      delete cloned.env.ELECTRON_RUN_AS_NODE;
      if (Object.keys(cloned.env).length === 0) {
        delete cloned.env;
      }
    }

    return {
      config: cloned,
      modeApplied: "node",
      reason: `缺失 ${missing.join(" / ")}，优雅降级为 node 模式。`,
      warnings,
      antigravityExe,
      registerLoaderPath,
    };
  }

  cloned.command = antigravityExe;
  cloned.args = [encodeLoaderImportArg(registerLoaderPath), "server.mjs"];
  cloned.env = {
    ...(cloned.env && typeof cloned.env === "object" ? cloned.env : {}),
    ELECTRON_RUN_AS_NODE: "1",
  };

  return {
    config: cloned,
    modeApplied: "electron",
    reason:
      mode === "electron"
        ? "已通过 --sidecar-mode=electron 显式启用 Electron-as-Node 启动模式。"
        : "检测到 Windows 用户目录或插件路径包含非 ASCII/空格字符，已自动启用 Electron-as-Node 回退。",
    warnings,
    antigravityExe,
    registerLoaderPath,
  };
}
