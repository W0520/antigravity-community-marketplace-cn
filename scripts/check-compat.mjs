#!/usr/bin/env node
/**
 * Antigravity 中文社区插件市场 — 强制验收门禁脚本（check-compat.mjs）。
 *
 * 5 大门禁：
 * 1. UTF-8 无 BOM 编码与个人绝对路径泄漏检查
 * 2. 关键 JSON 与全部 JS/MJS 语法检查（node --check）
 * 3. MCP 工具全限定名 <= 64 字符（静态提取 + 实时 stdio tools/list 双校验）
 * 4. 五大安全红线零降级校验（Ed25519 / contentTreeSha256 & 防 symlink / denylist / visibility: ["app"] / UI 审计产物）
 * 5. Windows 非 ASCII / 空格用户名 Sidecar 回退与 URI 编码自检
 */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSidecarConfig } from "./lib/windows-sidecar.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, "..");
const MCP_TOOL_NAME_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

const APP_ONLY_TOOLS = [
  "mp_get_bootstrap",
  "mp_check_updates",
  "mp_get_plugin_detail",
  "mp_install_plugin",
  "mp_toggle_plugin",
  "mp_uninstall_plugin",
  "mp_update_prefs",
  "mp_apply_pending_updates",
  "mp_cancel_pending_updates",
  "mp_self_update",
];

const PERSONAL_PATH_PATTERNS = [
  /[A-Za-z]:\\\\Users\\\\[^\\"\s]+/i,
  /[A-Za-z]:\\Users\\[^\\"\s]+/i,
  /[A-Za-z]:\/Users\/[^/"\s]+/i,
  /\/Users\/[^/"\s]+\//,
  /\/home\/[^/"\s]+\//,
];

function walkFiles(dir, { excludeDirs = new Set(), extensions = null } = {}, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (excludeDirs.has(entry.name)) continue;
      walkFiles(full, { excludeDirs, extensions }, out);
    } else if (entry.isFile()) {
      if (!extensions || extensions.has(path.extname(entry.name).toLowerCase())) {
        out.push(full);
      }
    }
  }
  return out;
}

function readUtf8Strict(filePath) {
  const buf = fs.readFileSync(filePath);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const text = decoder.decode(buf);
  const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  return { text, hasBom };
}

/**
 * 门禁 1：UTF-8 无 BOM 编码与个人隐私绝对路径检查
 */
function checkEncodingAndPrivacy(rootDir) {
  const errors = [];
  const textExts = new Set([".mjs", ".js", ".json", ".md", ".yml", ".yaml", ".css", ".html", ".svg"]);
  const excludeDirs = new Set(["node_modules", ".git", ".artifacts", ".docs"]);
  const files = walkFiles(rootDir, { excludeDirs, extensions: textExts });

  for (const file of files) {
    const rel = path.relative(rootDir, file).replace(/\\/g, "/");
    try {
      const { hasBom } = readUtf8Strict(file);
      if (hasBom && !rel.startsWith("ui/dist/")) {
        errors.push(`发现 UTF-8 BOM: ${rel}`);
      }
    } catch (err) {
      errors.push(`非合法 UTF-8 编码: ${rel} (${err.message})`);
    }
  }

  const manifestFiles = [
    "plugin.json",
    "mcp_config.json",
    "sidecars/marketplace/sidecar.json",
    "package.json",
  ];
  for (const rel of manifestFiles) {
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) continue;
    const text = fs.readFileSync(full, "utf8");
    for (const pattern of PERSONAL_PATH_PATTERNS) {
      if (pattern.test(text)) {
        errors.push(`清单文件疑似包含硬编码个人路径 (${pattern}): ${rel}`);
      }
    }
  }

  return {
    name: "门禁 1: UTF-8 编码与隐私路径检查",
    ok: errors.length === 0,
    detail: errors.length === 0 ? `已扫描 ${files.length} 个文本文件，均合法无 BOM 且清单无个人路径泄漏` : errors.join(" | "),
  };
}

/**
 * 门禁 2：JSON 与 JS/MJS 语法检查
 */
function checkSyntax(rootDir) {
  const errors = [];
  const jsonFiles = [
    "plugin.json",
    "mcp_config.json",
    "sidecars/marketplace/sidecar.json",
    "package.json",
  ];
  for (const rel of ["i18n/glossary.json", "i18n/en-US.json", "i18n/zh-CN.json", "i18n/search-aliases.json"]) {
    if (fs.existsSync(path.join(rootDir, rel))) {
      jsonFiles.push(rel);
    }
  }

  for (const rel of jsonFiles) {
    const full = path.join(rootDir, rel);
    try {
      const raw = fs.readFileSync(full, "utf8");
      JSON.parse(raw);
    } catch (err) {
      errors.push(`JSON 解析失败: ${rel} (${err.message})`);
    }
  }

  const codeDirs = ["server", "sidecars", "scripts", "tests", "ui/src"];
  const codeExts = new Set([".mjs", ".js"]);
  const codeFiles = [];
  for (const d of codeDirs) {
    walkFiles(path.join(rootDir, d), { excludeDirs: new Set(["node_modules"]), extensions: codeExts }, codeFiles);
  }

  for (const file of codeFiles) {
    const res = spawnSync(process.execPath, ["--check", file], {
      stdio: "pipe",
      encoding: "utf8",
    });
    if (res.status !== 0) {
      const rel = path.relative(rootDir, file).replace(/\\/g, "/");
      errors.push(`语法检查失败: ${rel}: ${(res.stderr || "").trim().split("\n")[0]}`);
    }
  }

  return {
    name: "门禁 2: JSON 与 JS/MJS 语法检查",
    ok: errors.length === 0,
    detail: errors.length === 0 ? `JSON (${jsonFiles.length}) 与代码文件 (${codeFiles.length}) 全部通过 node --check` : errors.join(" | "),
  };
}

function extractStaticTools(rootDir) {
  const files = [
    path.join(rootDir, "server", "index.mjs"),
    path.join(rootDir, "server", "tools-mutating.mjs"),
  ];
  const names = new Set();
  const re = /registerTool\(\s*["']([^"']+)["']/g;
  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    let match;
    while ((match = re.exec(content)) !== null) {
      names.add(match[1]);
    }
  }
  return [...names];
}

/**
 * 通过 NDJSON stdio JSON-RPC 连接真实 MCP server，拉取 initialize 与 tools/list 响应。
 */
export function queryMcpServerTools(rootDir, { timeoutMs = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-mp-cn-mcp-"));
    const serverEntry = path.join(rootDir, "server", "index.mjs");
    const child = spawn(process.execPath, [serverEntry, "--data-dir", tempDataDir], {
      cwd: rootDir,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdoutBuf = "";
    let stderrBuf = "";
    let settled = false;

    const cleanup = () => {
      for (const stream of [child.stdin, child.stdout, child.stderr]) {
        try {
          stream?.destroy();
        } catch {
          // ignore
        }
      }
      try {
        if (child.exitCode === null && !child.killed) {
          child.kill("SIGKILL");
        }
      } catch {
        // ignore
      }
      try {
        child.unref();
      } catch {
        // ignore
      }
      setTimeout(() => {
        try {
          fs.rmSync(tempDataDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
      }, 200).unref();
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      reject(err);
    };

    const finish = (tools) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve({ tools, stderr: stderrBuf });
    };

    const timer = setTimeout(() => {
      fail(new Error(`MCP stdio tools/list 超时 (${timeoutMs}ms)。stderr: ${stderrBuf.trim()}`));
    }, timeoutMs);

    child.on("error", (err) => fail(err));
    child.on("exit", (code, signal) => {
      if (!settled) {
        fail(new Error(`MCP server 提前退出 (code=${code}, signal=${signal})。stderr: ${stderrBuf.trim()}`));
      }
    });

    child.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString("utf8");
    });

    child.stdout.on("data", (chunk) => {
      stdoutBuf += chunk.toString("utf8");
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() ?? "";
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.id === 1 && msg.result) {
          child.stdin.write(
            `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`
          );
          child.stdin.write(
            `${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`
          );
        } else if (msg.id === 2) {
          if (msg.error) {
            fail(new Error(`tools/list 返回错误: ${JSON.stringify(msg.error)}`));
            return;
          }
          finish(msg.result?.tools || []);
          return;
        }
      }
    });

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "agy-mp-cn-compat-check", version: "1.0.0" },
        },
      })}\n`
    );
  });
}

/**
 * 门禁 3 & 门禁 4（部分）：MCP 工具名 <= 64 字符 + 动态 visibility 校验
 */
async function checkMcpToolsAndVisibility(rootDir) {
  const pluginJson = JSON.parse(fs.readFileSync(path.join(rootDir, "plugin.json"), "utf8"));
  const mcpConfig = JSON.parse(fs.readFileSync(path.join(rootDir, "mcp_config.json"), "utf8"));
  const pluginName = pluginJson.name;
  const serverKeys = Object.keys(mcpConfig.mcpServers || {});
  const staticTools = extractStaticTools(rootDir);

  if (serverKeys.length === 0) {
    return {
      toolGate: { name: "门禁 3: MCP 工具全限定名 <= 64 字符", ok: false, detail: "未配置任何 mcpServers" },
      visibilityErrors: ["mcp_config.json 未配置任何 mcpServers"],
    };
  }

  const { tools: dynamicTools } = await queryMcpServerTools(rootDir);
  const dynamicNames = dynamicTools.map((t) => t.name);
  const errors = [];
  const visibilityErrors = [];

  if (dynamicNames.length < 11) {
    errors.push(`动态 tools/list 返回工具数过少: ${dynamicNames.length}（预期 >= 11）`);
  }

  const staticSet = new Set(staticTools);
  const dynamicSet = new Set(dynamicNames);
  for (const name of staticSet) {
    if (!dynamicSet.has(name)) errors.push(`静态工具未在运行时注册: ${name}`);
  }
  for (const name of dynamicSet) {
    if (!staticSet.has(name)) errors.push(`运行时多出未静态登记的工具: ${name}`);
  }

  const rows = [];
  let maxLen = 0;
  for (const serverKey of serverKeys) {
    for (const toolName of dynamicNames) {
      const fqName = `mcp_${pluginName}_${serverKey}_${toolName}`;
      if (fqName.length > maxLen) maxLen = fqName.length;
      rows.push(`  - ${fqName} (${fqName.length})`);
      if (!MCP_TOOL_NAME_REGEX.test(fqName)) {
        errors.push(`工具名不符合 ^[a-zA-Z0-9_-]{1,64}$: ${fqName} (${fqName.length})`);
      }
    }
  }

  // LLM 隔离检查
  for (const tool of dynamicTools) {
    const vis = tool?._meta?.ui?.visibility;
    if (tool.name === "open_marketplace") {
      if (!Array.isArray(vis) || !vis.includes("model") || !vis.includes("app")) {
        visibilityErrors.push(`open_marketplace visibility 异常: ${JSON.stringify(vis)}`);
      }
    } else if (APP_ONLY_TOOLS.includes(tool.name)) {
      if (!Array.isArray(vis) || vis.length !== 1 || vis[0] !== "app") {
        visibilityErrors.push(`${tool.name} 必须严格为 visibility: ["app"]，实际为 ${JSON.stringify(vis)}`);
      }
    }
  }

  return {
    toolGate: {
      name: "门禁 3: MCP 工具全限定名 <= 64 字符（静态+实时 stdio）",
      ok: errors.length === 0,
      detail:
        errors.length === 0
          ? `共 ${dynamicNames.length} 个工具（与静态一致），最长 ${maxLen} 字符（<= 64）\n${rows.join("\n")}`
          : errors.join(" | "),
    },
    visibilityErrors,
    dynamicTools,
  };
}

/**
 * 门禁 4：五大安全红线零降级校验
 */
function checkSecurityInvariants(rootDir, visibilityErrors) {
  const errors = [...visibilityErrors];

  const read = (rel) => fs.readFileSync(path.join(rootDir, rel), "utf8");

  // 1. Ed25519 签名与防回滚
  const verifySrc = read("server/lib/catalog-verify.mjs");
  const catalogSrc = read("server/lib/catalog.mjs");
  for (const sym of ["DEFAULT_TRUSTED_PUBLIC_KEYS", "verifySignedArtifact", "SignatureVerificationError"]) {
    if (!verifySrc.includes(sym)) errors.push(`catalog-verify.mjs 缺失 ${sym}`);
  }
  if (!catalogSrc.includes("requireSignatures = true")) {
    errors.push("catalog.mjs 默认未开启 requireSignatures = true");
  }
  if (!catalogSrc.includes("verifySignedArtifact")) {
    errors.push("catalog.mjs 未调用 verifySignedArtifact");
  }

  // 2. contentTreeSha256 + 防 symlink / zip-slip
  const tarballSrc = read("server/lib/tarball.mjs");
  const installerSrc = read("server/lib/installer.mjs");
  for (const sym of ["computeContentTreeSha256", "resolveInside", "symlink", "Integrity mismatch"]) {
    if (!tarballSrc.includes(sym)) errors.push(`tarball.mjs 缺失安全校验标识 ${sym}`);
  }
  if (!installerSrc.includes("contentTreeSha256")) {
    errors.push("installer.mjs 未引用 contentTreeSha256");
  }

  // 3. 紧急黑名单 denylist
  if (!installerSrc.includes("denylist") || !catalogSrc.includes("denylist")) {
    errors.push("installer.mjs 或 catalog.mjs 缺失 denylist 拦截校验");
  }

  // 5. 安全审计产物 UI bundle
  const uiBundle = path.join(rootDir, "ui", "dist", "marketplace.html");
  if (!fs.existsSync(uiBundle) || fs.statSync(uiBundle).size === 0) {
    errors.push("ui/dist/marketplace.html 缺失或为空");
  }

  return {
    name: "门禁 4: 五大安全红线零降级校验",
    ok: errors.length === 0,
    detail:
      errors.length === 0
        ? "Ed25519 / contentTreeSha256+防symlink / denylist / visibility:[\"app\"] / UI 审计产物 全部完好"
        : errors.join(" | "),
  };
}

/**
 * 门禁 5：Windows 非 ASCII 用户名 Sidecar 回退自检
 */
function checkWindowsSidecarFallback(rootDir) {
  const errors = [];
  const baseSidecar = JSON.parse(
    fs.readFileSync(path.join(rootDir, "sidecars", "marketplace", "sidecar.json"), "utf8")
  );
  const fakeExe = "C:\\Users\\张三\\AppData\\Local\\Programs\\antigravity\\Antigravity.exe";
  const fakeLoader = "C:\\Users\\张三\\.gemini\\antigravity\\lib\\node_modules\\sidecar_sdk\\register_loader.js";

  const result = buildSidecarConfig(baseSidecar, {
    platform: "win32",
    homeDir: "C:\\Users\\张三",
    pluginDir: "C:\\Users\\张三\\.gemini\\config\\plugins\\agy-community-marketplace",
    mode: "auto",
    existsSyncFn: (p) => p === fakeExe || p === fakeLoader,
    env: { LOCALAPPDATA: "C:\\Users\\张三\\AppData\\Local" },
  });

  if (result.modeApplied !== "electron") {
    errors.push(`预期 modeApplied=electron，实际为 ${result.modeApplied}`);
  }
  if (result.config.env?.ELECTRON_RUN_AS_NODE !== "1") {
    errors.push("未注入 ELECTRON_RUN_AS_NODE=1");
  }
  const importArg = result.config.args?.[0] || "";
  if (!importArg.startsWith("--import=file:///") || !importArg.includes("%E5%BC%A0%E4%B8%89")) {
    errors.push(`--import 参数未正确 URI 编码中文字符: ${importArg}`);
  }

  return {
    name: "门禁 5: Windows 非 ASCII Sidecar 回退自检",
    ok: errors.length === 0,
    detail:
      errors.length === 0
        ? `虚拟中文路径自动启用 ELECTRON_RUN_AS_NODE=1，URI 编码正确 (${importArg})`
        : errors.join(" | "),
  };
}

function parseRootArg(argv) {
  const idx = argv.indexOf("--dir");
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(argv[idx + 1]);
  }
  return DEFAULT_ROOT;
}

async function main() {
  const rootDir = parseRootArg(process.argv.slice(2));
  const gates = [];

  gates.push(checkEncodingAndPrivacy(rootDir));
  gates.push(checkSyntax(rootDir));
  const { toolGate, visibilityErrors } = await checkMcpToolsAndVisibility(rootDir);
  gates.push(toolGate);
  gates.push(checkSecurityInvariants(rootDir, visibilityErrors));
  gates.push(checkWindowsSidecarFallback(rootDir));

  let allOk = true;
  console.log(`=== agy-mp-cn 兼容性与安全门禁检查 (${rootDir}) ===\n`);
  for (const gate of gates) {
    const tag = gate.ok ? "[PASS]" : "[FAIL]";
    console.log(`${tag} ${gate.name}\n  ${gate.detail.replace(/\n/g, "\n  ")}\n`);
    if (!gate.ok) allOk = false;
  }

  if (!allOk) {
    console.error("门禁检查未通过，请修复上述失败项后重试。");
    process.exit(1);
  }
  console.log("全部 5 项强制验收门禁通过！");
  process.exit(0);
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isMainModule()) {
  main().catch((err) => {
    console.error(`[ERROR] 门禁检查异常退出: ${err.message}`);
    process.exit(1);
  });
}
