#!/usr/bin/env node
/**
 * Antigravity 中文社区插件市场 — 上游变更只读比对脚本（sync-upstream.mjs）。
 *
 * 设计约束：
 * 1. 全程严格只读：仅调用 git rev-parse / git remote / git diff / git show，
 *    绝不修改工作区文件、索引、分支或当前 HEAD。
 * 2. 所有文本读写显式使用 UTF-8 编码。
 * 3. 当未配置 upstream remote 或目标 ref 不存在时，给出清晰中文报错与操作提示，不崩溃。
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOT = path.resolve(__dirname, "..");
export const DEFAULT_UPSTREAM_URL = "https://github.com/Domush/antigravity-community-marketplace";
export const MCP_TOOL_NAME_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

const SECURITY_FILES = new Set([
  "server/lib/catalog-verify.mjs",
  "server/lib/catalog.mjs",
  "server/lib/tarball.mjs",
  "server/lib/installer.mjs",
  "server/lib/preflight.mjs",
  "server/lib/self-update.mjs",
  "server/tools-mutating.mjs",
  "server/lib/service.mjs",
  "server/lib/pending-worker.mjs",
]);

const MCP_TOOL_FILES = new Set([
  "server/index.mjs",
  "server/tools-mutating.mjs",
]);

export const HIGHLIGHT_RULES = [
  {
    id: "mcpConfig",
    label: "mcp_config.json",
    hint: "请核查 mp 短 server key 与 64 字符工具名上限（参见 patches/001-mcp-short-server-key.md）。",
    matches: (relPath) => relPath === "mcp_config.json",
  },
  {
    id: "sidecarConfig",
    label: "sidecars/marketplace/sidecar.json",
    hint: "请核查 Windows 非 ASCII/空格路径 Electron-as-Node 回退逻辑（参见 patches/002-windows-sidecar-fallback.md）。",
    matches: (relPath) => relPath === "sidecars/marketplace/sidecar.json",
  },
  {
    id: "serverSecurity",
    label: "server/ 安全校验逻辑",
    hint: "请重点核查五大安全红线：Ed25519 签名、contentTreeSha256、防 symlink/zip-slip、denylist、visibility: [\"app\"]。",
    matches: (relPath) => SECURITY_FILES.has(relPath),
  },
  {
    id: "uiSources",
    label: "ui/src/（可能需要同步 i18n 词条）",
    hint: "请同步核对 i18n/en-US.json、i18n/zh-CN.json、i18n/glossary.json，并运行 npm run check:i18n。",
    matches: (relPath) => relPath.startsWith("ui/src/") || relPath === "ui/marketplace.html",
  },
  {
    id: "mcpTools",
    label: "MCP 工具列表",
    hint: "请核查新增/修改/删除的工具名、<= 64 字符硬上限及 visibility: [\"app\"] LLM 隔离。",
    matches: (relPath) => MCP_TOOL_FILES.has(relPath),
  },
  {
    id: "workflows",
    label: ".github/workflows/",
    hint: "请核查 CI 检查项、release.yml 白名单打包逻辑与 publish.yml 仅手动触发锁。",
    matches: (relPath) => relPath.startsWith(".github/workflows/"),
  },
];

function normalizeRepoPath(p) {
  return String(p || "").trim().replace(/\\/g, "/").replace(/^\.\//, "");
}

function toGitRemoteUrl(url) {
  const cleaned = String(url || DEFAULT_UPSTREAM_URL).trim().replace(/\/+$/, "");
  if (!cleaned) return `${DEFAULT_UPSTREAM_URL}.git`;
  return cleaned.endsWith(".git") ? cleaned : `${cleaned}.git`;
}

/**
 * 从 UPSTREAM.md 文本中解析当前锚定的基准版本、Commit SHA 与上游仓库 URL。
 */
export function parseUpstreamMarkdown(content) {
  if (typeof content !== "string" || content.trim().length === 0) {
    throw new Error("UPSTREAM.md 内容为空，无法读取上游基准 Commit SHA。");
  }

  const shaMatch = content.match(/基准\s*Commit\s*SHA\s*\|\s*`?([0-9a-fA-F]{7,40})`?\s*\|/i);
  if (!shaMatch) {
    throw new Error("未能在 UPSTREAM.md 中找到有效的「基准 Commit SHA」字段（期望 7–40 位十六进制 SHA）。");
  }

  const versionMatch = content.match(/当前基准版本\s*\|\s*`?([^|`\r\n]+?)`?\s*\|/);
  const urlMatch = content.match(/上游仓库\s*\|\s*`?(https?:\/\/[^|`\s]+?)`?\s*\|/i);

  return {
    baseSha: shaMatch[1].toLowerCase(),
    baseVersion: versionMatch ? versionMatch[1].trim() : null,
    upstreamUrl: urlMatch ? urlMatch[1].trim() : DEFAULT_UPSTREAM_URL,
  };
}

/**
 * 从仓库根目录的 UPSTREAM.md 读取上游基准信息。
 */
export function readUpstreamBaseline(rootDir = DEFAULT_ROOT) {
  const upstreamPath = path.join(path.resolve(rootDir), "UPSTREAM.md");
  if (!fs.existsSync(upstreamPath)) {
    throw new Error(`未找到 UPSTREAM.md 文件：${upstreamPath}`);
  }
  const content = fs.readFileSync(upstreamPath, "utf8").replace(/^\uFEFF/, "");
  return {
    ...parseUpstreamMarkdown(content),
    upstreamFile: upstreamPath,
  };
}

/**
 * 解析 `git diff --name-status` 输出。
 */
export function parseGitDiffNameStatus(output) {
  const entries = [];
  if (!output) return entries;
  for (const rawLine of String(output).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split("\t");
    if (parts.length < 2) continue;
    const status = parts[0].trim();
    const code = status[0];
    if ((code === "R" || code === "C") && parts.length >= 3) {
      entries.push({
        status,
        code,
        oldPath: normalizeRepoPath(parts[1]),
        path: normalizeRepoPath(parts[2]),
        insertions: null,
        deletions: null,
        binary: false,
      });
    } else {
      entries.push({
        status,
        code,
        oldPath: null,
        path: normalizeRepoPath(parts[1]),
        insertions: null,
        deletions: null,
        binary: false,
      });
    }
  }
  return entries;
}

/**
 * 解析 `git diff --numstat` 输出。
 */
export function parseGitDiffNumstat(output) {
  const map = new Map();
  if (!output) return map;
  for (const rawLine of String(output).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split("\t");
    if (parts.length < 3) continue;
    const insRaw = parts[0];
    const delRaw = parts[1];
    const filePath = normalizeRepoPath(parts[parts.length - 1]);
    const binary = insRaw === "-" || delRaw === "-";
    map.set(filePath, {
      insertions: binary ? null : Number(insRaw),
      deletions: binary ? null : Number(delRaw),
      binary,
    });
  }
  return map;
}

/**
 * 合并 name-status 与 numstat 并计算汇总统计。
 */
export function mergeDiffEntries(nameStatusEntries, numstatMap = new Map()) {
  const stats = {
    total: 0,
    added: 0,
    modified: 0,
    deleted: 0,
    renamed: 0,
    other: 0,
    insertions: 0,
    deletions: 0,
  };

  const merged = nameStatusEntries.map((entry) => {
    const num = numstatMap.get(entry.path) || null;
    const next = {
      ...entry,
      insertions: num ? num.insertions : null,
      deletions: num ? num.deletions : null,
      binary: num ? num.binary : false,
    };

    stats.total += 1;
    if (next.code === "A") stats.added += 1;
    else if (next.code === "M") stats.modified += 1;
    else if (next.code === "D") stats.deleted += 1;
    else if (next.code === "R") stats.renamed += 1;
    else stats.other += 1;

    if (typeof next.insertions === "number" && Number.isFinite(next.insertions)) {
      stats.insertions += next.insertions;
    }
    if (typeof next.deletions === "number" && Number.isFinite(next.deletions)) {
      stats.deletions += next.deletions;
    }
    return next;
  });

  return { entries: merged, stats };
}

/**
 * 按 6 大重点高亮类别对变更文件进行分类（单文件可同时命中多个类别，含重命名前后路径）。
 */
export function classifyChangedFiles(entries) {
  const categories = {};
  for (const rule of HIGHLIGHT_RULES) {
    categories[rule.id] = {
      id: rule.id,
      label: rule.label,
      hint: rule.hint,
      touched: false,
      files: [],
    };
  }

  for (const entry of entries) {
    const candidates = [entry.path];
    if (entry.oldPath && entry.oldPath !== entry.path) {
      candidates.push(entry.oldPath);
    }
    for (const rule of HIGHLIGHT_RULES) {
      if (candidates.some((p) => rule.matches(normalizeRepoPath(p)))) {
        const display = entry.oldPath && entry.oldPath !== entry.path
          ? `${entry.oldPath} -> ${entry.path}`
          : entry.path;
        if (!categories[rule.id].files.includes(display)) {
          categories[rule.id].files.push(display);
        }
        categories[rule.id].touched = true;
      }
    }
  }

  return categories;
}

/**
 * 从源码文本中静态提取 registerTool("...") 工具名列表。
 */
export function extractToolNamesFromSource(sourceText) {
  const names = [];
  const seen = new Set();
  if (!sourceText) return names;
  const re = /registerTool\(\s*["']([^"']+)["']/g;
  let match;
  while ((match = re.exec(sourceText)) !== null) {
    if (!seen.has(match[1])) {
      seen.add(match[1]);
      names.push(match[1]);
    }
  }
  return names;
}

/**
 * 对比基线与目标版本的 MCP 工具列表，并校验 64 字符上限与合法字符。
 */
export function diffToolNames(
  baseTools,
  targetTools,
  { pluginName = "agy-community-marketplace", serverKey = "mp" } = {}
) {
  const baseSet = new Set(baseTools);
  const targetSet = new Set(targetTools);
  const added = [...targetSet].filter((name) => !baseSet.has(name)).sort();
  const removed = [...baseSet].filter((name) => !targetSet.has(name)).sort();
  const unchanged = [...targetSet].filter((name) => baseSet.has(name)).sort();

  const violations = [];
  for (const toolName of [...targetSet].sort()) {
    const fqName = `mcp_${pluginName}_${serverKey}_${toolName}`;
    if (!MCP_TOOL_NAME_REGEX.test(fqName)) {
      violations.push({ toolName, fqName, length: fqName.length });
    }
  }

  return { added, removed, unchanged, violations };
}

function runGitReadOnly(cwd, args) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) {
    return {
      ok: false,
      status: 1,
      stdout: "",
      stderr: result.error.message,
    };
  }
  return {
    ok: result.status === 0,
    status: result.status ?? 1,
    stdout: result.stdout || "",
    stderr: result.stderr || "",
  };
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function extractToolsAtRevision(rootDir, rev) {
  const names = [];
  const seen = new Set();
  for (const rel of ["server/index.mjs", "server/tools-mutating.mjs"]) {
    const shown = runGitReadOnly(rootDir, ["show", `${rev}:${rel}`]);
    if (!shown.ok) continue;
    for (const toolName of extractToolNamesFromSource(shown.stdout)) {
      if (!seen.has(toolName)) {
        seen.add(toolName);
        names.push(toolName);
      }
    }
  }
  return names;
}

/**
 * 执行上游同步只读比对（绝不修改工作区）。
 */
export function runSyncCheck({
  rootDir = DEFAULT_ROOT,
  targetRef = null,
  baseRef = null,
  remoteName = "upstream",
} = {}) {
  const resolvedRoot = path.resolve(rootDir);

  let baseline;
  try {
    baseline = readUpstreamBaseline(resolvedRoot);
  } catch (err) {
    return {
      ok: false,
      errorCode: "BASELINE_READ_ERROR",
      message: err.message,
      hints: ["请确认仓库根目录存在合法的 UPSTREAM.md 且包含「基准 Commit SHA」表格行。"],
    };
  }

  const effectiveBase = baseRef || baseline.baseSha;
  const gitRemoteUrl = toGitRemoteUrl(baseline.upstreamUrl);

  const insideGit = runGitReadOnly(resolvedRoot, ["rev-parse", "--is-inside-work-tree"]);
  if (!insideGit.ok) {
    return {
      ok: false,
      errorCode: "NOT_GIT_REPO",
      message: `当前目录不是有效的 git 仓库：${resolvedRoot}`,
      hints: ["请在项目 git 仓库根目录执行，或通过 --dir <仓库路径> 指定。"],
      baseline,
    };
  }

  const remoteCheck = runGitReadOnly(resolvedRoot, ["remote", "get-url", remoteName]);
  const hasRemote = remoteCheck.ok;
  const configuredRemoteUrl = hasRemote ? remoteCheck.stdout.trim() : null;

  let resolvedTargetInput = targetRef ? String(targetRef).trim() : null;
  if (!resolvedTargetInput) {
    const defaultCandidate = `${remoteName}/main`;
    const checkDefault = runGitReadOnly(resolvedRoot, ["rev-parse", "--verify", `${defaultCandidate}^{commit}`]);
    if (checkDefault.ok) {
      resolvedTargetInput = defaultCandidate;
    } else if (!hasRemote) {
      return {
        ok: false,
        errorCode: "MISSING_REMOTE",
        message: `未传入目标 ref，且本地尚未配置 "${remoteName}" remote。`,
        hints: [
          `请先添加上游 remote：git remote add ${remoteName} ${gitRemoteUrl}`,
          `然后拉取标签或分支：git fetch ${remoteName} --tags`,
          `再执行比对：node scripts/sync-upstream.mjs ${remoteName}/v<新版本>`,
        ],
        baseline,
      };
    } else {
      return {
        ok: false,
        errorCode: "MISSING_TARGET",
        message: `请指定要对比的上游 ref 或 tag（未找到默认分支 ${defaultCandidate}）。`,
        hints: [
          `示例：node scripts/sync-upstream.mjs ${remoteName}/v1.2.0`,
          `示例：node scripts/sync-upstream.mjs --target v1.2.0`,
          `如需先拉取远端：git fetch ${remoteName} --tags`,
        ],
        baseline,
      };
    }
  }

  const targetCommit = runGitReadOnly(resolvedRoot, [
    "rev-parse",
    "--verify",
    `${resolvedTargetInput}^{commit}`,
  ]);

  if (!targetCommit.ok) {
    const isRemotePrefixed = resolvedTargetInput.startsWith(`${remoteName}/`);
    const tagCandidate = resolvedTargetInput.replace(new RegExp(`^${remoteName}/`), "");
    if (!hasRemote) {
      return {
        ok: false,
        errorCode: "MISSING_REMOTE",
        message: `本地尚未配置 "${remoteName}" remote，且无法解析目标 ref "${resolvedTargetInput}"。`,
        hints: [
          `1. 添加上游 remote：git remote add ${remoteName} ${gitRemoteUrl}`,
          `2. 拉取上游标签：git fetch ${remoteName} --tags`,
          `3. 重新运行比对：node scripts/sync-upstream.mjs ${resolvedTargetInput}`,
        ],
        baseline,
        targetRef: resolvedTargetInput,
      };
    }

    const fetchHint = isRemotePrefixed
      ? `git fetch ${remoteName} tag ${tagCandidate} 或 git fetch ${remoteName} --tags`
      : `git fetch ${remoteName} tag ${resolvedTargetInput} 或 git fetch ${remoteName} --tags`;

    return {
      ok: false,
      errorCode: "REF_NOT_FOUND",
      message: `本地不存在指定的上游 ref "${resolvedTargetInput}"（当前 ${remoteName}: ${configuredRemoteUrl}）。`,
      hints: [
        `请先拉取目标 ref/tag：${fetchHint}`,
        "提示：使用 FETCH_HEAD 时可直接运行 node scripts/sync-upstream.mjs FETCH_HEAD",
      ],
      baseline,
      targetRef: resolvedTargetInput,
    };
  }

  const baseCommit = runGitReadOnly(resolvedRoot, [
    "rev-parse",
    "--verify",
    `${effectiveBase}^{commit}`,
  ]);

  if (!baseCommit.ok) {
    return {
      ok: false,
      errorCode: "BASE_NOT_FOUND",
      message: `本地 git 对象库中找不到基准 commit "${effectiveBase}"（可能为浅克隆）。`,
      hints: [
        hasRemote
          ? `请拉取基准 commit：git fetch ${remoteName} ${effectiveBase}`
          : `请先添加 remote 并拉取基准 commit：git remote add ${remoteName} ${gitRemoteUrl} && git fetch ${remoteName} ${effectiveBase}`,
        "也可通过 --base <本地可解析的commit或tag> 临时指定对比起点。",
      ],
      baseline,
      targetRef: resolvedTargetInput,
    };
  }

  const baseSha = baseCommit.stdout.trim();
  const targetSha = targetCommit.stdout.trim();
  const diffRange = `${baseSha}..${targetSha}`;

  const nameStatusRes = runGitReadOnly(resolvedRoot, ["diff", "--name-status", diffRange]);
  if (!nameStatusRes.ok) {
    return {
      ok: false,
      errorCode: "DIFF_FAILED",
      message: `执行 git diff --name-status ${diffRange} 失败：${nameStatusRes.stderr.trim() || "未知错误"}`,
      hints: ["请确认两个 commit 均已在本地对象库中完整存在。"],
      baseline,
      targetRef: resolvedTargetInput,
    };
  }

  const numstatRes = runGitReadOnly(resolvedRoot, ["diff", "--numstat", diffRange]);
  const nameStatusEntries = parseGitDiffNameStatus(nameStatusRes.stdout);
  const numstatMap = numstatRes.ok ? parseGitDiffNumstat(numstatRes.stdout) : new Map();
  const { entries: files, stats } = mergeDiffEntries(nameStatusEntries, numstatMap);
  const highlights = classifyChangedFiles(files);

  const pluginJson = readJsonSafe(path.join(resolvedRoot, "plugin.json"));
  const mcpConfig = readJsonSafe(path.join(resolvedRoot, "mcp_config.json"));
  const pluginName = pluginJson?.name || "agy-community-marketplace";
  const serverKey = Object.keys(mcpConfig?.mcpServers || {})[0] || "mp";

  const baseTools = extractToolsAtRevision(resolvedRoot, baseSha);
  const targetTools = extractToolsAtRevision(resolvedRoot, targetSha);
  const toolDiff = diffToolNames(baseTools, targetTools, { pluginName, serverKey });

  return {
    ok: true,
    rootDir: resolvedRoot,
    remoteName,
    hasRemote,
    configuredRemoteUrl,
    baseline,
    baseRef: effectiveBase,
    baseSha,
    targetRef: resolvedTargetInput,
    targetSha,
    stats,
    files,
    highlights,
    toolDiff,
  };
}

/**
 * 将比对结果格式化为清晰易读的中文报告。
 */
export function formatSyncReport(result) {
  if (!result.ok) {
    const lines = [`[FAIL] ${result.message}`];
    if (result.hints && result.hints.length > 0) {
      lines.push("排查与操作提示：");
      for (const hint of result.hints) {
        lines.push(`  - ${hint}`);
      }
    }
    return lines.join("\n");
  }

  const lines = [];
  lines.push("=== 上游同步只读比对报告（未修改工作区） ===");
  lines.push(
    `基准版本: ${result.baseline.baseVersion || "未标注"} (${result.baseSha.slice(0, 12)})`
  );
  lines.push(`目标 Ref: ${result.targetRef} (${result.targetSha.slice(0, 12)})`);
  lines.push(
    `变更统计: 共 ${result.stats.total} 个文件（新增 ${result.stats.added} / 修改 ${result.stats.modified} / 删除 ${result.stats.deleted} / 重命名 ${result.stats.renamed}${result.stats.other ? ` / 其他 ${result.stats.other}` : ""}），+${result.stats.insertions} / -${result.stats.deletions} 行`
  );

  lines.push("");
  lines.push("重点高亮检查：");
  for (const rule of HIGHLIGHT_RULES) {
    const info = result.highlights[rule.id];
    if (info && info.touched) {
      lines.push(`  [ALERT] ${info.label}（${info.files.length} 个文件）`);
      for (const f of info.files) {
        lines.push(`    - ${f}`);
      }
      lines.push(`    建议: ${info.hint}`);
    } else {
      lines.push(`  [OK] ${rule.label}: 未触及`);
    }
  }

  const { added, removed, violations } = result.toolDiff;
  if (added.length > 0 || removed.length > 0 || violations.length > 0) {
    lines.push("");
    lines.push("MCP 工具列表静态差异：");
    if (added.length > 0) lines.push(`  - 新增工具 (${added.length}): ${added.join(", ")}`);
    if (removed.length > 0) lines.push(`  - 移除工具 (${removed.length}): ${removed.join(", ")}`);
    if (violations.length > 0) {
      lines.push(
        `  - [WARN] 全限定名超限/非法 (${violations.length}): ${violations
          .map((v) => `${v.fqName} (${v.length})`)
          .join(", ")}`
      );
    }
  }

  lines.push("");
  if (result.files.length === 0) {
    lines.push("变更文件清单: 无文件差异（基准与目标指向同一代码树）。");
  } else {
    lines.push("变更文件清单：");
    for (const f of result.files) {
      const label = f.oldPath && f.oldPath !== f.path ? `${f.oldPath} -> ${f.path}` : f.path;
      const statText = f.binary
        ? "binary"
        : typeof f.insertions === "number" && typeof f.deletions === "number"
          ? `+${f.insertions}/-${f.deletions}`
          : "";
      lines.push(`  ${f.status.padEnd(5)} ${label}${statText ? ` (${statText})` : ""}`);
    }
  }

  lines.push("");
  lines.push("后续建议: 完成合并后请运行 `npm run build:ui && npm run verify`，并同步更新 UPSTREAM.md、CHANGELOG.md 与 PROMPT.md。");
  return lines.join("\n");
}

function parseCliArgs(argv) {
  const opts = {
    targetRef: null,
    baseRef: null,
    remoteName: "upstream",
    rootDir: DEFAULT_ROOT,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--json") {
      opts.json = true;
    } else if (arg === "--target") {
      const val = argv[i + 1];
      if (!val || val.startsWith("--")) throw new Error("参数 --target 缺少值");
      opts.targetRef = val;
      i += 1;
    } else if (arg.startsWith("--target=")) {
      opts.targetRef = arg.slice("--target=".length);
    } else if (arg === "--base") {
      const val = argv[i + 1];
      if (!val || val.startsWith("--")) throw new Error("参数 --base 缺少值");
      opts.baseRef = val;
      i += 1;
    } else if (arg.startsWith("--base=")) {
      opts.baseRef = arg.slice("--base=".length);
    } else if (arg === "--remote") {
      const val = argv[i + 1];
      if (!val || val.startsWith("--")) throw new Error("参数 --remote 缺少值");
      opts.remoteName = val;
      i += 1;
    } else if (arg.startsWith("--remote=")) {
      opts.remoteName = arg.slice("--remote=".length);
    } else if (arg === "--dir") {
      const val = argv[i + 1];
      if (!val || val.startsWith("--")) throw new Error("参数 --dir 缺少值");
      opts.rootDir = path.resolve(val);
      i += 1;
    } else if (arg.startsWith("--dir=")) {
      opts.rootDir = path.resolve(arg.slice("--dir=".length));
    } else if (arg.startsWith("-")) {
      throw new Error(`未知参数: ${arg}`);
    } else if (!opts.targetRef) {
      opts.targetRef = arg;
    } else {
      throw new Error(`多余的位置参数: ${arg}`);
    }
  }

  return opts;
}

function printHelp() {
  console.log(`用法: node scripts/sync-upstream.mjs [目标ref/tag] [选项]

只读比对 UPSTREAM.md 中锚定的上游基准 commit 与指定上游 ref/tag 的变更差异，
不会修改工作区文件、索引、分支或 HEAD。

示例:
  node scripts/sync-upstream.mjs upstream/v1.2.0
  node scripts/sync-upstream.mjs --target v1.2.0
  npm run sync:check -- FETCH_HEAD

选项:
  --target <ref>    指定要对比的目标上游 ref/tag（也可作为首个位置参数传入）
  --base <ref>      临时覆盖 UPSTREAM.md 中的基准 Commit SHA
  --remote <name>   上游 remote 名称（默认: upstream）
  --dir <path>      指定仓库根目录（默认: 当前项目根目录）
  --json            以 JSON 格式输出结果
  --help, -h        显示帮助信息`);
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
    const opts = parseCliArgs(process.argv.slice(2));
    if (opts.help) {
      printHelp();
      process.exit(0);
    }

    const result = runSyncCheck({
      rootDir: opts.rootDir,
      targetRef: opts.targetRef,
      baseRef: opts.baseRef,
      remoteName: opts.remoteName,
    });

    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(formatSyncReport(result));
    }

    if (!result.ok) {
      process.exit(1);
    }
  } catch (err) {
    console.error(`[ERROR] ${err.message}`);
    process.exit(1);
  }
}
