#!/usr/bin/env node
/**
 * Antigravity 中文社区插件市场 — 跨平台原地增强安装 / 备份 / 回滚 / 修复 / 卸载 / 诊断脚本。
 *
 * 设计约束：
 * 1. 采用原地增强模式，默认目标目录：~/.gemini/config/plugins/agy-community-marketplace
 * 2. 备份根目录位于插件目录之外：~/.gemini/config/plugin-backups/agy-community-marketplace/
 *    （绝不放在 plugins/ 目录下，避免被 Antigravity 误识别为第二个插件）
 * 3. `doctor` 子命令严格只读，不会修改任何文件或目录。
 * 4. 所有文本读写显式使用 UTF-8 编码。
 */

import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildSidecarConfig,
  detectAntigravityExecutable,
  detectSidecarRegisterLoader,
  hasNonAsciiOrSpace,
  needsElectronSidecarFallback,
} from "./lib/windows-sidecar.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_SOURCE_DIR = path.resolve(__dirname, "..");
export const PLUGIN_DIR_NAME = "agy-community-marketplace";
export const LEGACY_PLUGIN_DIR_NAME = "antigravity-community-marketplace";
export const KNOWN_COEXIST_PLUGINS = ["antigravity-token-usage", "agy-capsule", "agy-fast"];
export const MCP_TOOL_NAME_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

const RUNTIME_FILES = [
  "plugin.json",
  "icon.svg",
  "mcp_config.json",
  "package.json",
  "package-lock.json",
  "LICENSE",
  "README.md",
  "CHANGELOG.md",
];
const RUNTIME_DIRS = ["server", "sidecars"];
const UI_BUNDLE_REL = path.join("ui", "dist", "marketplace.html");

export function getDefaultTargetDir(homeDir = os.homedir()) {
  return path.join(homeDir, ".gemini", "config", "plugins", PLUGIN_DIR_NAME);
}

export function getDefaultBackupRoot(homeDir = os.homedir()) {
  return path.join(homeDir, ".gemini", "config", "plugin-backups", PLUGIN_DIR_NAME);
}

function readJsonUtf8(filePath) {
  const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  return JSON.parse(raw);
}

function writeJsonUtf8(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function formatBackupId(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const rand = crypto.randomBytes(2).toString("hex");
  return `${stamp}-${rand}`;
}

function copyDirectoryRecursive(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirectoryRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    } else if (entry.isSymbolicLink()) {
      const target = fs.readlinkSync(srcPath);
      fs.symlinkSync(target, destPath);
    }
  }
}

/**
 * 保证 MCP serverKey 使用短名 `mp`，避免全限定工具名超过 64 字符上限。
 */
export function normalizeMcpConfig(mcpConfig) {
  const cloned = JSON.parse(JSON.stringify(mcpConfig || {}));
  if (!cloned.mcpServers || typeof cloned.mcpServers !== "object") {
    return { config: cloned, changed: false };
  }
  if (Object.prototype.hasOwnProperty.call(cloned.mcpServers, "community-marketplace")) {
    const serverDef = cloned.mcpServers["community-marketplace"];
    delete cloned.mcpServers["community-marketplace"];
    if (!Object.prototype.hasOwnProperty.call(cloned.mcpServers, "mp")) {
      cloned.mcpServers.mp = serverDef;
    }
    return { config: cloned, changed: true };
  }
  return { config: cloned, changed: false };
}

/**
 * 静态提取 MCP 工具名列表。
 */
export function extractStaticToolNames(rootDir) {
  const files = [
    path.join(rootDir, "server", "index.mjs"),
    path.join(rootDir, "server", "tools-mutating.mjs"),
  ];
  const names = [];
  const seen = new Set();
  const re = /registerTool\(\s*["']([^"']+)["']/g;
  for (const filePath of files) {
    if (!fs.existsSync(filePath)) continue;
    const text = fs.readFileSync(filePath, "utf8");
    let match;
    while ((match = re.exec(text)) !== null) {
      if (!seen.has(match[1])) {
        seen.add(match[1]);
        names.push(match[1]);
      }
    }
  }
  return names;
}

function validateSourceBundle(sourceDir) {
  const missing = [];
  for (const file of RUNTIME_FILES) {
    if (!fs.existsSync(path.join(sourceDir, file))) {
      missing.push(file);
    }
  }
  for (const dir of RUNTIME_DIRS) {
    if (!fs.existsSync(path.join(sourceDir, dir))) {
      missing.push(`${dir}/`);
    }
  }
  if (!fs.existsSync(path.join(sourceDir, UI_BUNDLE_REL))) {
    missing.push(`${UI_BUNDLE_REL}（请先运行 npm run build:ui）`);
  }
  if (missing.length > 0) {
    throw new Error(`源目录缺少必要运行文件: ${missing.join(", ")}`);
  }
}

function createBackupSnapshot({ targetDir, backupRoot, reason = "install", updateLatest = true }) {
  const backupId = formatBackupId();
  const backupDir = path.join(backupRoot, backupId);
  const snapshotDir = path.join(backupDir, "plugin");
  const intact = isTargetInstallIntact(targetDir);

  fs.mkdirSync(backupDir, { recursive: true });
  copyDirectoryRecursive(targetDir, snapshotDir);

  let previousVersion = null;
  const pluginJsonPath = path.join(targetDir, "plugin.json");
  if (fs.existsSync(pluginJsonPath)) {
    try {
      previousVersion = readJsonUtf8(pluginJsonPath).version || null;
    } catch {
      previousVersion = null;
    }
  }

  const manifest = {
    backupId,
    createdAt: new Date().toISOString(),
    reason,
    sourcePath: targetDir,
    snapshotDir,
    previousVersion,
    intact,
    hadMcpConfig: fs.existsSync(path.join(targetDir, "mcp_config.json")),
    hadSidecarConfig: fs.existsSync(path.join(targetDir, "sidecars", "marketplace", "sidecar.json")),
  };

  writeJsonUtf8(path.join(backupDir, "backup-manifest.json"), manifest);
  if (updateLatest) {
    writeJsonUtf8(path.join(backupRoot, "latest.json"), {
      backupId,
      createdAt: manifest.createdAt,
      manifestPath: path.join(backupDir, "backup-manifest.json"),
      snapshotDir,
    });
  }

  return manifest;
}

function createConfigBackup({ targetDir, backupRoot, reason = "fix" }) {
  const backupId = formatBackupId();
  const backupDir = path.join(backupRoot, backupId);
  fs.mkdirSync(backupDir, { recursive: true });

  const files = [
    "mcp_config.json",
    path.join("sidecars", "marketplace", "sidecar.json"),
  ];
  const saved = [];
  for (const rel of files) {
    const src = path.join(targetDir, rel);
    if (fs.existsSync(src)) {
      const dest = path.join(backupDir, "plugin", rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
      saved.push(rel);
    }
  }
  const manifest = {
    backupId,
    createdAt: new Date().toISOString(),
    reason,
    sourcePath: targetDir,
    savedFiles: saved,
  };
  writeJsonUtf8(path.join(backupDir, "backup-manifest.json"), manifest);
  return manifest;
}

function runNpmInstallProd(targetDir) {
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(npmCmd, ["ci", "--omit=dev"], {
    cwd: targetDir,
    stdio: "pipe",
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  return {
    ok: result.status === 0,
    status: result.status,
    stdout: result.stdout || "",
    stderr: result.stderr || "",
  };
}

function filesEqual(fileA, fileB) {
  if (!fs.existsSync(fileA) || !fs.existsSync(fileB)) return false;
  return fs.readFileSync(fileA).equals(fs.readFileSync(fileB));
}

function isLockBusyError(err) {
  return err?.code === "EPERM" || err?.code === "EBUSY" || err?.code === "EACCES";
}

function buildFriendlyLockError(err, targetDir, actionLabel, extraHint = "") {
  const code = err?.code || "LOCKED";
  const suffix = extraHint ? ` ${extraHint}` : "";
  const wrapped = new Error(
    `${actionLabel}失败（${code}）：目标目录 ${targetDir} 可能正被占用。` +
      `请先完全退出 Antigravity（含系统托盘与后台 Sidecar 进程），确认无占用后重试。${suffix}`,
    { cause: err }
  );
  wrapped.code = code;
  return wrapped;
}

function isPathInside(candidatePath, parentDir) {
  const rel = path.relative(path.resolve(parentDir), path.resolve(candidatePath));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function resolveStagingBaseDir(resolvedTarget, resolvedBackupRoot) {
  const pluginsDir = path.dirname(resolvedTarget);
  const targetRoot = path.parse(resolvedTarget).root.toLowerCase();
  const backupRoot = path.parse(resolvedBackupRoot).root.toLowerCase();

  if (targetRoot === backupRoot && !isPathInside(resolvedBackupRoot, pluginsDir)) {
    return path.join(resolvedBackupRoot, ".staging");
  }
  return path.join(path.dirname(pluginsDir), ".agy-install-staging");
}

function isTargetInstallIntact(targetDir) {
  return fs.existsSync(path.join(targetDir, "plugin.json"));
}

function readExistingLatestBackupId(backupRoot) {
  const latestPath = path.join(backupRoot, "latest.json");
  if (!fs.existsSync(latestPath)) return null;
  try {
    return readJsonUtf8(latestPath).backupId || null;
  } catch {
    return null;
  }
}

function removeDirQuietly(dirPath, rmSyncFn = fs.rmSync) {
  if (!dirPath) return;
  try {
    if (fs.existsSync(dirPath)) {
      rmSyncFn(dirPath, { recursive: true, force: true });
    }
  } catch {
    // 尽力清理暂存目录，不覆盖主错误
  }
}

/**
 * 原地增强安装（覆盖前自动备份到插件目录之外）。
 */
export function runInstall({
  sourceDir = DEFAULT_SOURCE_DIR,
  targetDir = getDefaultTargetDir(),
  backupRoot = getDefaultBackupRoot(),
  sidecarMode = "auto",
  antigravityExeOverride = null,
  registerLoaderOverride = null,
  skipDeps = false,
  dryRun = false,
  platform = process.platform,
  homeDir = os.homedir(),
  env = process.env,
  existsSyncFn = fs.existsSync,
  renameSyncFn = fs.renameSync,
  rmSyncFn = fs.rmSync,
  runNpmInstallFn = runNpmInstallProd,
} = {}) {
  validateSourceBundle(sourceDir);

  const resolvedSource = path.resolve(sourceDir);
  const resolvedTarget = path.resolve(targetDir);
  const resolvedBackupRoot = path.resolve(backupRoot);

  const baseSidecar = readJsonUtf8(path.join(resolvedSource, "sidecars", "marketplace", "sidecar.json"));
  const sidecarResult = buildSidecarConfig(baseSidecar, {
    platform,
    homeDir,
    pluginDir: resolvedTarget,
    mode: sidecarMode,
    env,
    existsSyncFn,
    antigravityExeOverride,
    registerLoaderOverride,
  });

  const baseMcp = readJsonUtf8(path.join(resolvedSource, "mcp_config.json"));
  const mcpResult = normalizeMcpConfig(baseMcp);

  const targetExists = fs.existsSync(resolvedTarget);
  let backupManifest = null;
  let depsResult = { skipped: true, ok: true, reason: "skipDeps" };
  const warnings = [...sidecarResult.warnings];

  if (dryRun) {
    return {
      command: "install",
      dryRun: true,
      sourceDir: resolvedSource,
      targetDir: resolvedTarget,
      backupRoot: resolvedBackupRoot,
      wouldBackup: targetExists,
      sidecarModeApplied: sidecarResult.modeApplied,
      sidecarReason: sidecarResult.reason,
      warnings,
    };
  }

  let rollbackBackupId = null;
  if (targetExists) {
    const targetIntact = isTargetInstallIntact(resolvedTarget);
    if (targetIntact) {
      backupManifest = createBackupSnapshot({
        targetDir: resolvedTarget,
        backupRoot: resolvedBackupRoot,
        reason: "install",
        updateLatest: true,
      });
      rollbackBackupId = backupManifest.backupId;
    } else {
      const existingLatestId = readExistingLatestBackupId(resolvedBackupRoot);
      backupManifest = createBackupSnapshot({
        targetDir: resolvedTarget,
        backupRoot: resolvedBackupRoot,
        reason: "install-incomplete",
        updateLatest: false,
      });
      rollbackBackupId = existingLatestId || backupManifest.backupId;
      warnings.push(
        existingLatestId
          ? `检测到现有目标目录缺失 plugin.json（疑似残缺安装），已单独留存现场快照 ${backupManifest.backupId}，并跳过更新 latest.json 以保护原有完好备份 ${existingLatestId}。如需回滚至完好版本，可执行：node scripts/install.mjs rollback --backup ${existingLatestId}`
          : `检测到现有目标目录缺失 plugin.json（疑似残缺安装），已单独留存现场快照 ${backupManifest.backupId}，未更新 latest.json。本次将继续从暂存目录干净修复安装。`
      );
    }
  }

  const prevLockPath = path.join(resolvedTarget, "package-lock.json");
  const nextLockPath = path.join(resolvedSource, "package-lock.json");
  const lockChanged = !filesEqual(prevLockPath, nextLockPath);
  const prevNodeModules = path.join(resolvedTarget, "node_modules");
  const hadNodeModules = fs.existsSync(prevNodeModules);

  const stagingBaseDir = resolveStagingBaseDir(resolvedTarget, resolvedBackupRoot);
  const stagingDir = path.join(stagingBaseDir, `install-${formatBackupId()}`);
  let tempOldDir = null;

  try {
    fs.mkdirSync(stagingDir, { recursive: true });

    for (const file of RUNTIME_FILES) {
      fs.copyFileSync(path.join(resolvedSource, file), path.join(stagingDir, file));
    }
    for (const dir of RUNTIME_DIRS) {
      copyDirectoryRecursive(path.join(resolvedSource, dir), path.join(stagingDir, dir));
    }
    const stagedUiBundle = path.join(stagingDir, UI_BUNDLE_REL);
    fs.mkdirSync(path.dirname(stagedUiBundle), { recursive: true });
    fs.copyFileSync(path.join(resolvedSource, UI_BUNDLE_REL), stagedUiBundle);

    // 写入短 server key mcp_config.json 与按最终目标路径 resolvedTarget 适配的 sidecar.json
    writeJsonUtf8(path.join(stagingDir, "mcp_config.json"), mcpResult.config);
    writeJsonUtf8(
      path.join(stagingDir, "sidecars", "marketplace", "sidecar.json"),
      sidecarResult.config
    );

    // 在暂存目录完成依赖准备；失败时不切换，保证原目标目录完整保留
    if (skipDeps) {
      depsResult = { skipped: true, ok: true, reason: "--skip-deps" };
    } else if (hadNodeModules && !lockChanged) {
      try {
        copyDirectoryRecursive(prevNodeModules, path.join(stagingDir, "node_modules"));
      } catch (err) {
        if (isLockBusyError(err)) {
          throw buildFriendlyLockError(err, resolvedTarget, "复用现有 node_modules 失败", "原目标插件目录保持完好。");
        }
        throw err;
      }
      depsResult = { skipped: true, ok: true, reason: "node_modules 已存在且 package-lock.json 未变更" };
    } else {
      const installRes = runNpmInstallFn(stagingDir);
      depsResult = { skipped: false, ...installRes };
      if (!depsResult.ok) {
        const detail = (depsResult.stderr || depsResult.stdout || "").trim().slice(0, 400);
        throw new Error(
          `暂存目录运行时依赖安装失败（退出码 ${depsResult.status}），已中止切换并完整保留原目标目录 ${resolvedTarget}。` +
            `${detail ? ` 详情: ${detail}` : ""}`
        );
      }
    }

    // 原子切换至目标目录
    fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true });

    if (targetExists) {
      tempOldDir = path.join(stagingBaseDir, `old-${formatBackupId()}`);
      try {
        renameSyncFn(resolvedTarget, tempOldDir);
      } catch (err) {
        if (isLockBusyError(err)) {
          throw buildFriendlyLockError(err, resolvedTarget, "切换目标插件目录", "原目标插件目录保持完好。");
        }
        if (err?.code === "EXDEV") {
          const exdevErr = new Error(
            `切换目标插件目录失败（EXDEV）：暂存目录与目标目录 ${resolvedTarget} 不在同一盘符，无法原子切换；原目标目录保持完好。`,
            { cause: err }
          );
          exdevErr.code = "EXDEV";
          throw exdevErr;
        }
        throw err;
      }

      try {
        renameSyncFn(stagingDir, resolvedTarget);
      } catch (err) {
        let restored = false;
        try {
          if (fs.existsSync(tempOldDir) && !fs.existsSync(resolvedTarget)) {
            renameSyncFn(tempOldDir, resolvedTarget);
            restored = true;
          }
        } catch {
          restored = false;
        }

        if (restored) {
          if (isLockBusyError(err)) {
            throw buildFriendlyLockError(err, resolvedTarget, "写入新插件目录", "已自动还原原有插件目录。");
          }
          const wrapped = new Error(
            `写入新插件目录失败（${err?.code || "ERROR"}），已自动还原原有插件目录 ${resolvedTarget}：${err.message}`,
            { cause: err }
          );
          wrapped.code = err?.code;
          throw wrapped;
        }

        throw new Error(
          `写入新插件目录失败（${err?.code || "ERROR"}），且自动还原原目录失败。` +
            `原有目录仍保留在 ${tempOldDir}，请手动移回 ${resolvedTarget}` +
            `${rollbackBackupId ? `，或执行：node scripts/install.mjs rollback --backup ${rollbackBackupId}` : ""}。`,
          { cause: err }
        );
      }

      // 新安装已就位，清理旧目录（若仅因占用失败只记录非致命提示）
      try {
        rmSyncFn(tempOldDir, { recursive: true, force: true });
      } catch (cleanErr) {
        warnings.push(
          `新版本已成功安装，但旧目录临时副本清理失败（${cleanErr?.code || "ERROR"}）：${tempOldDir}。` +
            `请在退出 Antigravity 后手动删除该临时目录。`
        );
      }
    } else {
      try {
        renameSyncFn(stagingDir, resolvedTarget);
      } catch (err) {
        if (isLockBusyError(err)) {
          throw buildFriendlyLockError(err, resolvedTarget, "安装插件目录");
        }
        if (err?.code === "EXDEV") {
          try {
            copyDirectoryRecursive(stagingDir, resolvedTarget);
          } catch (copyErr) {
            removeDirQuietly(resolvedTarget, rmSyncFn);
            throw copyErr;
          }
        } else {
          throw err;
        }
      }
    }
  } finally {
    removeDirQuietly(stagingDir, rmSyncFn);
    try {
      if (fs.existsSync(stagingBaseDir) && fs.readdirSync(stagingBaseDir).length === 0) {
        fs.rmdirSync(stagingBaseDir);
      }
    } catch {
      // 忽略空暂存根目录清理失败
    }
  }

  return {
    command: "install",
    dryRun: false,
    sourceDir: resolvedSource,
    targetDir: resolvedTarget,
    backupRoot: resolvedBackupRoot,
    backupId: backupManifest?.backupId || null,
    sidecarModeApplied: sidecarResult.modeApplied,
    sidecarReason: sidecarResult.reason,
    depsResult,
    warnings,
    notices: [
      "当前为原地增强模式：请避免在侧边栏误点击上游内置的「Update Now（mp_self_update）」，以免上游包覆盖本中文/兼容性补丁。",
      rollbackBackupId
        ? `如需回滚至原版，可执行：node scripts/install.mjs rollback --backup ${rollbackBackupId}`
        : "首次安装无历史备份可回滚。",
    ],
  };
}

/**
 * 从备份快照安全回滚目标插件目录。
 */
export function runRollback({
  targetDir = getDefaultTargetDir(),
  backupRoot = getDefaultBackupRoot(),
  backupId = null,
  dryRun = false,
} = {}) {
  const resolvedTarget = path.resolve(targetDir);
  const resolvedBackupRoot = path.resolve(backupRoot);

  let selectedId = backupId;
  if (!selectedId) {
    const latestPath = path.join(resolvedBackupRoot, "latest.json");
    if (!fs.existsSync(latestPath)) {
      throw new Error(`未找到最新备份记录: ${latestPath}`);
    }
    selectedId = readJsonUtf8(latestPath).backupId;
  }

  const backupDir = path.join(resolvedBackupRoot, selectedId);
  const snapshotDir = path.join(backupDir, "plugin");
  if (!fs.existsSync(snapshotDir)) {
    throw new Error(`备份快照不存在: ${snapshotDir}`);
  }

  if (dryRun) {
    return {
      command: "rollback",
      dryRun: true,
      targetDir: resolvedTarget,
      backupId: selectedId,
      snapshotDir,
    };
  }

  const parentDir = path.dirname(resolvedTarget);
  fs.mkdirSync(parentDir, { recursive: true });
  const tempOldDir = path.join(
    parentDir,
    `.${path.basename(resolvedTarget)}.rollback-tmp-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`
  );
  const hadExisting = fs.existsSync(resolvedTarget);

  if (hadExisting) {
    try {
      fs.renameSync(resolvedTarget, tempOldDir);
    } catch (err) {
      if (isLockBusyError(err)) {
        throw buildFriendlyLockError(err, resolvedTarget, "回滚切换目标插件目录");
      }
      throw err;
    }
  }

  try {
    copyDirectoryRecursive(snapshotDir, resolvedTarget);
  } catch (err) {
    // 失败时尽可能还原原目标目录
    if (fs.existsSync(resolvedTarget)) {
      fs.rmSync(resolvedTarget, { recursive: true, force: true });
    }
    if (hadExisting && fs.existsSync(tempOldDir)) {
      fs.renameSync(tempOldDir, resolvedTarget);
    }
    throw new Error(`回滚失败，已尝试恢复原目录: ${err.message}`);
  }

  if (hadExisting && fs.existsSync(tempOldDir)) {
    fs.rmSync(tempOldDir, { recursive: true, force: true });
  }

  return {
    command: "rollback",
    dryRun: false,
    targetDir: resolvedTarget,
    backupId: selectedId,
    snapshotDir,
  };
}

/**
 * 仅原地修补已安装插件的 mcp_config.json 与 sidecars/marketplace/sidecar.json。
 */
export function runFix({
  targetDir = getDefaultTargetDir(),
  backupRoot = getDefaultBackupRoot(),
  sidecarMode = "auto",
  antigravityExeOverride = null,
  registerLoaderOverride = null,
  dryRun = false,
  platform = process.platform,
  homeDir = os.homedir(),
  env = process.env,
  existsSyncFn = fs.existsSync,
} = {}) {
  const resolvedTarget = path.resolve(targetDir);
  const resolvedBackupRoot = path.resolve(backupRoot);

  const mcpPath = path.join(resolvedTarget, "mcp_config.json");
  const sidecarPath = path.join(resolvedTarget, "sidecars", "marketplace", "sidecar.json");

  if (!fs.existsSync(mcpPath) || !fs.existsSync(sidecarPath)) {
    throw new Error(`目标插件目录不完整（缺少 mcp_config.json 或 sidecar.json）: ${resolvedTarget}`);
  }

  const currentMcp = readJsonUtf8(mcpPath);
  const mcpResult = normalizeMcpConfig(currentMcp);

  const currentSidecar = readJsonUtf8(sidecarPath);
  const sidecarResult = buildSidecarConfig(currentSidecar, {
    platform,
    homeDir,
    pluginDir: resolvedTarget,
    mode: sidecarMode,
    env,
    existsSyncFn,
    antigravityExeOverride,
    registerLoaderOverride,
  });

  if (dryRun) {
    return {
      command: "fix",
      dryRun: true,
      targetDir: resolvedTarget,
      mcpKeyChanged: mcpResult.changed,
      sidecarModeApplied: sidecarResult.modeApplied,
      sidecarReason: sidecarResult.reason,
      warnings: sidecarResult.warnings,
    };
  }

  const backupManifest = createConfigBackup({
    targetDir: resolvedTarget,
    backupRoot: resolvedBackupRoot,
    reason: "fix",
  });

  writeJsonUtf8(mcpPath, mcpResult.config);
  writeJsonUtf8(sidecarPath, sidecarResult.config);

  return {
    command: "fix",
    dryRun: false,
    targetDir: resolvedTarget,
    backupId: backupManifest.backupId,
    mcpKeyChanged: mcpResult.changed,
    sidecarModeApplied: sidecarResult.modeApplied,
    sidecarReason: sidecarResult.reason,
    warnings: sidecarResult.warnings,
  };
}

/**
 * 卸载目标插件目录（保留外部备份目录）。
 */
export function runUninstall({
  targetDir = getDefaultTargetDir(),
  backupRoot = getDefaultBackupRoot(),
  dryRun = false,
} = {}) {
  const resolvedTarget = path.resolve(targetDir);
  const resolvedBackupRoot = path.resolve(backupRoot);
  const existed = fs.existsSync(resolvedTarget);

  if (!dryRun && existed) {
    try {
      fs.rmSync(resolvedTarget, { recursive: true, force: true });
    } catch (err) {
      if (isLockBusyError(err)) {
        throw buildFriendlyLockError(err, resolvedTarget, "卸载目标插件目录");
      }
      throw err;
    }
  }

  return {
    command: "uninstall",
    dryRun,
    targetDir: resolvedTarget,
    removed: existed,
    backupRoot: resolvedBackupRoot,
    backupPreserved: fs.existsSync(resolvedBackupRoot),
  };
}

/**
 * 严格只读环境诊断。
 */
export function runDoctor({
  targetDir = getDefaultTargetDir(),
  platform = process.platform,
  homeDir = os.homedir(),
  env = process.env,
  existsSyncFn = fs.existsSync,
} = {}) {
  const resolvedTarget = path.resolve(targetDir);
  const checks = [];
  const pushCheck = (name, status, detail) => checks.push({ name, status, detail });

  // 1. Node.js 版本
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  pushCheck(
    "Node.js 版本",
    nodeMajor >= 22 ? "pass" : "fail",
    `当前 v${process.versions.node}（要求 >= v22.0.0）`
  );

  // 2. 插件目录与核心文件
  if (!fs.existsSync(resolvedTarget)) {
    pushCheck("目标插件目录", "fail", `目录不存在: ${resolvedTarget}`);
    return {
      command: "doctor",
      ok: false,
      targetDir: resolvedTarget,
      checks,
    };
  }

  const requiredChecks = [
    "plugin.json",
    "mcp_config.json",
    path.join("sidecars", "marketplace", "sidecar.json"),
    path.join("server", "index.mjs"),
    path.join("ui", "dist", "marketplace.html"),
  ];
  const missingFiles = requiredChecks.filter((rel) => !fs.existsSync(path.join(resolvedTarget, rel)));
  pushCheck(
    "核心运行文件",
    missingFiles.length === 0 ? "pass" : "fail",
    missingFiles.length === 0 ? "核心文件齐全" : `缺失: ${missingFiles.join(", ")}`
  );

  // 3. MCP 工具全限定名 <= 64 字符校验
  try {
    const pluginJson = readJsonUtf8(path.join(resolvedTarget, "plugin.json"));
    const mcpConfig = readJsonUtf8(path.join(resolvedTarget, "mcp_config.json"));
    const pluginName = pluginJson.name;
    const serverKeys = Object.keys(mcpConfig.mcpServers || {});
    const toolNames = extractStaticToolNames(resolvedTarget);

    if (serverKeys.length === 0) {
      pushCheck("MCP serverKey 与工具名长度", "fail", "mcp_config.json 未配置任何 mcpServers");
    } else if (toolNames.length === 0) {
      pushCheck("MCP serverKey 与工具名长度", "warn", "未能从 server/ 中静态提取到工具名");
    } else {
      const violations = [];
      let maxLen = 0;
      for (const serverKey of serverKeys) {
        for (const toolName of toolNames) {
          const fqName = `mcp_${pluginName}_${serverKey}_${toolName}`;
          if (fqName.length > maxLen) maxLen = fqName.length;
          if (!MCP_TOOL_NAME_REGEX.test(fqName)) {
            violations.push(`${fqName} (${fqName.length})`);
          }
        }
      }
      if (violations.length === 0) {
        pushCheck(
          "MCP serverKey 与工具名长度",
          "pass",
          `serverKey=[${serverKeys.join(", ")}]，共 ${toolNames.length} 个工具，最长 ${maxLen} 字符（<= 64）`
        );
      } else {
        pushCheck(
          "MCP serverKey 与工具名长度",
          "fail",
          `发现 ${violations.length} 个超限/非法工具名（最长 ${maxLen} 字符）: ${violations.slice(0, 3).join(", ")}`
        );
      }
    }
  } catch (err) {
    pushCheck("MCP serverKey 与工具名长度", "fail", `解析配置失败: ${err.message}`);
  }

  // 4. Windows Sidecar 非 ASCII / 空格路径兼容诊断
  try {
    const sidecarPath = path.join(resolvedTarget, "sidecars", "marketplace", "sidecar.json");
    const sidecar = readJsonUtf8(sidecarPath);
    const needsFallback = needsElectronSidecarFallback({
      platform,
      homeDir,
      pluginDir: resolvedTarget,
      mode: "auto",
    });

    if (!needsFallback) {
      pushCheck(
        "Sidecar 启动配置",
        "pass",
        `当前环境无需 Electron 回退，command=${sidecar.command}`
      );
    } else {
      const exePath = detectAntigravityExecutable({ env, existsSyncFn });
      const loaderPath = detectSidecarRegisterLoader({ homeDir, existsSyncFn });
      const hasElectronEnv = sidecar.env?.ELECTRON_RUN_AS_NODE === "1";
      const importArg = Array.isArray(sidecar.args)
        ? sidecar.args.find((a) => String(a).startsWith("--import=file:///"))
        : null;
      const isEncoded = importArg ? !hasNonAsciiOrSpace(importArg) : false;

      if (hasElectronEnv && importArg && isEncoded && sidecar.command !== "node") {
        pushCheck(
          "Sidecar 启动配置",
          "pass",
          `已启用 ELECTRON_RUN_AS_NODE=1 且 --import file URI 已正确编码`
        );
      } else {
        const hints = [];
        if (sidecar.command === "node") hints.push('仍为 "command": "node"');
        if (!hasElectronEnv) hints.push("缺少 ELECTRON_RUN_AS_NODE=1");
        if (!importArg) hints.push("缺少 --import=file:///... 参数");
        else if (!isEncoded) hints.push("--import 参数包含未编码的非 ASCII 或空格字符");
        if (!exePath) hints.push("未探测到 Antigravity.exe");
        if (!loaderPath) hints.push("未探测到 sidecar_sdk/register_loader.js");

        pushCheck(
          "Sidecar 启动配置",
          "fail",
          `Windows 路径含非 ASCII/空格字符但回退未就绪（${hints.join("；")}）`
        );
      }
    }
  } catch (err) {
    pushCheck("Sidecar 启动配置", "fail", `解析 sidecar.json 失败: ${err.message}`);
  }

  // 5. 同级 plugins/ 目录共存与重复入口检查（严格只读）
  const pluginsParent = path.dirname(resolvedTarget);
  if (fs.existsSync(pluginsParent)) {
    const siblings = fs
      .readdirSync(pluginsParent, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    const coexistFound = KNOWN_COEXIST_PLUGINS.filter((name) => siblings.includes(name));
    const hasLegacyDir = siblings.includes(LEGACY_PLUGIN_DIR_NAME);
    if (hasLegacyDir) {
      pushCheck(
        "插件共存检查",
        "warn",
        `检测到旧目录 ${LEGACY_PLUGIN_DIR_NAME} 与当前目录并存，可能产生重复入口；共存插件: ${coexistFound.join(", ") || "无"}`
      );
    } else {
      pushCheck(
        "插件共存检查",
        "pass",
        `未发现目录冲突；检测到共存插件: ${coexistFound.join(", ") || "无"}`
      );
    }
  }

  const ok = checks.every((c) => c.status !== "fail");
  return {
    command: "doctor",
    ok,
    targetDir: resolvedTarget,
    checks,
  };
}

function parseCliArgs(argv) {
  const command = argv[0];
  const flags = {};
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--skip-deps") flags.skipDeps = true;
    else if (arg === "--dry-run") flags.dryRun = true;
    else if (arg === "--json") flags.json = true;
    else if (arg === "--help" || arg === "-h") flags.help = true;
    else if (
      [
        "--target",
        "--project",
        "--backup-dir",
        "--sidecar-mode",
        "--antigravity-exe",
        "--register-loader",
        "--backup",
      ].includes(arg)
    ) {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`参数 ${arg} 缺少值`);
      }
      flags[arg.slice(2)] = value;
      i += 1;
    } else {
      throw new Error(`未知参数: ${arg}`);
    }
  }
  return { command, flags };
}

function printHelp() {
  console.log(`用法: node scripts/install.mjs <命令> [选项]

命令:
  install    原地增强安装（覆盖前自动备份到 ~/.gemini/config/plugin-backups/）
  rollback   从备份快照一键回滚
  fix        仅原地修补已安装插件的 mcp_config.json 与 sidecar.json
  uninstall  卸载目标插件目录（保留外部备份目录）
  doctor     严格只读环境诊断

选项:
  --target <dir>            指定目标插件目录
  --project <workspaceDir>  按项目工作区作用域安装（<workspaceDir>/.agents/plugins/${PLUGIN_DIR_NAME}）
  --backup-dir <dir>        指定备份根目录（必须位于 plugins/ 目录之外）
  --sidecar-mode <mode>     Sidecar 启动模式：auto（默认）| electron | node
  --antigravity-exe <path>  手动指定 Antigravity.exe 路径
  --register-loader <path>  手动指定 sidecar_sdk/register_loader.js 路径
  --backup <id>             rollback 时指定备份 ID（默认使用 latest.json）
  --skip-deps               install 时跳过 npm ci --omit=dev
  --dry-run                 演练模式，不写入任何文件
  --json                    以 JSON 格式输出结果
  --help, -h                显示帮助信息`);
}

function formatResultText(result) {
  const lines = [];
  if (result.command === "doctor") {
    lines.push(`诊断目标: ${result.targetDir}`);
    for (const c of result.checks) {
      const icon = c.status === "pass" ? "[PASS]" : c.status === "warn" ? "[WARN]" : "[FAIL]";
      lines.push(`${icon} ${c.name}: ${c.detail}`);
    }
    lines.push(result.ok ? "总体结果: 全部关键项通过" : "总体结果: 存在失败项，请按提示修复");
    return lines.join("\n");
  }

  lines.push(`命令: ${result.command}${result.dryRun ? " (dry-run)" : ""}`);
  if (result.targetDir) lines.push(`目标目录: ${result.targetDir}`);
  if (result.backupId) lines.push(`备份 ID: ${result.backupId}`);
  if (result.sidecarModeApplied) {
    lines.push(`Sidecar 模式: ${result.sidecarModeApplied}（${result.sidecarReason}）`);
  }
  if (result.mcpKeyChanged !== undefined) {
    lines.push(`MCP serverKey 修补: ${result.mcpKeyChanged ? "已从 community-marketplace 改为 mp" : "无需变更"}`);
  }
  if (result.removed !== undefined) {
    lines.push(`插件目录移除: ${result.removed ? "已删除" : "原本不存在"}`);
  }
  if (result.backupPreserved !== undefined) {
    lines.push(`外部备份保留: ${result.backupPreserved ? "是" : "无备份"}`);
  }
  for (const w of result.warnings || []) lines.push(`[WARN] ${w}`);
  for (const n of result.notices || []) lines.push(`[NOTE] ${n}`);
  return lines.join("\n");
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
  try {
    const { command, flags } = parseCliArgs(process.argv.slice(2));
    if (!command || command === "--help" || command === "-h" || flags.help) {
      printHelp();
      process.exit(0);
    }

    const targetDir = flags.target
      ? path.resolve(flags.target)
      : flags.project
        ? path.join(path.resolve(flags.project), ".agents", "plugins", PLUGIN_DIR_NAME)
        : getDefaultTargetDir();
    const backupRoot = flags["backup-dir"] ? path.resolve(flags["backup-dir"]) : getDefaultBackupRoot();

    let result;
    if (command === "install") {
      result = runInstall({
        targetDir,
        backupRoot,
        sidecarMode: flags["sidecar-mode"] || "auto",
        antigravityExeOverride: flags["antigravity-exe"] || null,
        registerLoaderOverride: flags["register-loader"] || null,
        skipDeps: Boolean(flags.skipDeps),
        dryRun: Boolean(flags.dryRun),
      });
    } else if (command === "rollback") {
      result = runRollback({
        targetDir,
        backupRoot,
        backupId: flags.backup || null,
        dryRun: Boolean(flags.dryRun),
      });
    } else if (command === "fix") {
      result = runFix({
        targetDir,
        backupRoot,
        sidecarMode: flags["sidecar-mode"] || "auto",
        antigravityExeOverride: flags["antigravity-exe"] || null,
        registerLoaderOverride: flags["register-loader"] || null,
        dryRun: Boolean(flags.dryRun),
      });
    } else if (command === "uninstall") {
      result = runUninstall({
        targetDir,
        backupRoot,
        dryRun: Boolean(flags.dryRun),
      });
    } else if (command === "doctor") {
      result = runDoctor({ targetDir });
    } else {
      throw new Error(`未知命令: ${command}`);
    }

    if (flags.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(formatResultText(result));
    }

    if (command === "doctor" && !result.ok) {
      process.exit(1);
    }
    if (command === "install" && result.depsResult && !result.depsResult.ok) {
      process.exit(1);
    }
  } catch (err) {
    console.error(`[ERROR] ${err.message}`);
    process.exit(1);
  }
}
