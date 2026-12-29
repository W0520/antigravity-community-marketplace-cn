#!/usr/bin/env node
/**
 * Antigravity 中文社区插件市场 — i18n 词典完整性与反硬编码校验门禁（check-i18n.mjs）。
 *
 * 校验项：
 * 1. UTF-8 无 BOM、JSON 合法性与同级重复 key 检查
 * 2. zh-CN / en-US 叶子 key 全量对称对齐与缺失报告（禁止空值/非字符串/裸 undefined）
 * 3. 占位符（{var} / {{var}}）一致性检查
 * 4. 核心术语与 i18n/glossary.json 一致性检查
 * 5. 源码引用 key 存在性检查（单/双引号 t("...") 与 data-i18n* 属性）
 *    以及 ui/marketplace.html / ui/src/*.js（排除注释）硬编码中文扫描
 *    说明：源码保持零硬编码中文；ui/dist/marketplace.html 因单文件构建机制内联词典属正常设计。
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, "..");

const I18N_FILES = [
  "i18n/glossary.json",
  "i18n/en-US.json",
  "i18n/zh-CN.json",
  "i18n/search-aliases.json",
];

// 核心术语校验规则：确保 glossary.json 中全部术语在 zh-CN.json 对应词条落地一致
const GLOSSARY_CHECKS = [
  { term: "Community Plugins", keys: ["header.brandTitle"], mode: "exact" },
  { term: "Global", keys: ["scope.global"], mode: "exact" },
  { term: "Project (Workspace)", keys: ["scope.project"], mode: "exact" },
  { term: "Recommended", keys: ["filters.sortRecommended"], mode: "includes" },
  { term: "Risk Tier", keys: ["card.riskBadge", "filters.riskAny"], mode: "includes" },
  { term: "Low", keys: ["security.riskLabel.low"], mode: "exact" },
  { term: "Elevated", keys: ["security.riskLabel.elevated"], mode: "exact" },
  { term: "High", keys: ["security.riskLabel.high"], mode: "exact" },
  { term: "Critical", keys: ["security.riskLabel.critical"], mode: "exact" },
  { term: "Security Audit", keys: ["drawer.tabAudit"], mode: "includes" },
  { term: "Permission Escalation Diff", keys: ["drawer.permissionDiffPrefix"], mode: "includes" },
  { term: "Pending Restart", keys: ["actions.pendingRestart"], mode: "exact" },
  { term: "Pre-Flight Check", keys: ["drawer.preflightTitle"], mode: "includes" },
  { term: "Enable", keys: ["actions.enable"], mode: "exact" },
  { term: "Disable", keys: ["actions.disable"], mode: "exact" },
  { term: "Uninstall", keys: ["actions.uninstallScope"], mode: "includes" },
  { term: "Update", keys: ["actions.updateTo"], mode: "includes" },
  { term: "Integrity mismatch", keys: ["errors.integrityMismatchHint"], mode: "includes" },
  { term: "Denylist", keys: ["alerts.revokedBody"], mode: "includes" },
];

const CJK_REGEX = /[\u4e00-\u9fff]/;
const PLACEHOLDER_REGEX = /\{\{?([a-zA-Z0-9_]+)\}?\}/g;
const T_CALL_REGEX = /\bt\s*\(\s*["']([^"']+)["']/g;
const DATA_I18N_ATTR_REGEX = /data-i18n(?:-(?:title|placeholder|aria-label|brand))?="([^"]+)"/g;

function readUtf8Strict(filePath) {
  const buf = fs.readFileSync(filePath);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const text = decoder.decode(buf);
  const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  return { text, hasBom };
}

/**
 * 扫描 JSON 原文中的同级重复 key（JSON.parse 默认会静默覆盖）。
 */
function findDuplicateJsonKeys(jsonText) {
  const duplicates = [];
  const stack = [];
  let i = 0;
  const len = jsonText.length;

  function skipWs() {
    while (i < len && /\s/.test(jsonText[i])) i += 1;
  }

  function readString() {
    if (jsonText[i] !== '"') return null;
    i += 1;
    let out = "";
    while (i < len) {
      const ch = jsonText[i++];
      if (ch === "\\") {
        out += ch + (jsonText[i++] ?? "");
        continue;
      }
      if (ch === '"') return out;
      out += ch;
    }
    return out;
  }

  while (i < len) {
    skipWs();
    const ch = jsonText[i];
    if (ch === "{") {
      stack.push({ type: "object", keys: new Set(), expectKey: true });
      i += 1;
    } else if (ch === "}") {
      stack.pop();
      i += 1;
      const top = stack[stack.length - 1];
      if (top && top.type === "object") top.expectKey = false;
    } else if (ch === "[") {
      stack.push({ type: "array" });
      i += 1;
    } else if (ch === "]") {
      stack.pop();
      i += 1;
    } else if (ch === ",") {
      const top = stack[stack.length - 1];
      if (top && top.type === "object") top.expectKey = true;
      i += 1;
    } else if (ch === ":") {
      const top = stack[stack.length - 1];
      if (top && top.type === "object") top.expectKey = false;
      i += 1;
    } else if (ch === '"') {
      const str = readString();
      skipWs();
      const top = stack[stack.length - 1];
      if (top && top.type === "object" && top.expectKey && jsonText[i] === ":") {
        if (top.keys.has(str)) {
          const objPath = stack
            .filter((s) => s.type === "object" && s.lastKey)
            .map((s) => s.lastKey)
            .join(".");
          duplicates.push(objPath ? `${objPath}.${str}` : str);
        }
        top.keys.add(str);
        top.lastKey = str;
      }
    } else {
      i += 1;
    }
  }
  return duplicates;
}

function flattenEntries(obj, prefix = "", out = new Map(), badValues = []) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    badValues.push(`${prefix || "<root>"}: 必须为普通对象`);
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") {
      if (v.trim().length === 0) badValues.push(`${fullKey}: 存在空字符串`);
      if (/\bundefined\b/.test(v)) badValues.push(`${fullKey}: 文案包含裸 undefined`);
      out.set(fullKey, v);
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      flattenEntries(v, fullKey, out, badValues);
    } else {
      badValues.push(`${fullKey}: 叶子值类型非法 (${Array.isArray(v) ? "array" : typeof v})`);
    }
  }
  return out;
}

function extractPlaceholders(str) {
  const set = new Set();
  for (const match of str.matchAll(PLACEHOLDER_REGEX)) {
    set.add(match[1]);
  }
  return [...set].sort();
}

/**
 * 剥离 JS 源码中的单行与块级注释（保留字符串字面量与换行符以便精确报告行号）。
 */
function stripJsComments(source) {
  let out = "";
  let i = 0;
  const len = source.length;
  let state = "code"; // code | single | double | template | lineComment | blockComment

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (state === "lineComment") {
      if (ch === "\n") {
        out += "\n";
        state = "code";
      }
      i += 1;
      continue;
    }
    if (state === "blockComment") {
      if (ch === "*" && next === "/") {
        state = "code";
        i += 2;
        continue;
      }
      if (ch === "\n") out += "\n";
      i += 1;
      continue;
    }
    if (state === "single" || state === "double" || state === "template") {
      const quote = state === "single" ? "'" : state === "double" ? '"' : "`";
      out += ch;
      if (ch === "\\" && i + 1 < len) {
        out += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) state = "code";
      i += 1;
      continue;
    }

    if (ch === "/" && next === "/") {
      state = "lineComment";
      i += 2;
      continue;
    }
    if (ch === "/" && next === "*") {
      state = "blockComment";
      i += 2;
      continue;
    }
    if (ch === "'") state = "single";
    else if (ch === '"') state = "double";
    else if (ch === "`") state = "template";

    out += ch;
    i += 1;
  }
  return out;
}

function stripHtmlComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ""));
}

function findCjkLines(text) {
  const hits = [];
  const lines = text.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    if (CJK_REGEX.test(lines[idx])) {
      hits.push({ line: idx + 1, sample: lines[idx].trim().slice(0, 80) });
    }
  }
  return hits;
}

function validateSearchAliases(data) {
  const errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return ["search-aliases.json 根节点必须为对象"];
  }
  for (const section of ["categories", "keywords", "plugins"]) {
    const map = data[section];
    if (!map || typeof map !== "object" || Array.isArray(map)) {
      errors.push(`search-aliases.json 缺少合法对象字段: ${section}`);
      continue;
    }
    for (const [k, list] of Object.entries(map)) {
      if (!Array.isArray(list) || list.length === 0 || list.some((item) => typeof item !== "string" || !item.trim())) {
        errors.push(`search-aliases.json ${section}.${k} 必须为非空字符串数组`);
      }
    }
  }
  return errors;
}

export function runI18nChecks(rootDir = DEFAULT_ROOT) {
  const checks = [];
  const parsedDocs = {};

  // 1. UTF-8 无 BOM、JSON 合法性与重复 key
  const jsonErrors = [];
  for (const rel of I18N_FILES) {
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) {
      jsonErrors.push(`缺失文件: ${rel}`);
      continue;
    }
    try {
      const { text, hasBom } = readUtf8Strict(full);
      if (hasBom) jsonErrors.push(`发现 UTF-8 BOM: ${rel}`);
      const dups = findDuplicateJsonKeys(text);
      if (dups.length > 0) jsonErrors.push(`${rel} 存在重复 key: ${dups.join(", ")}`);
      parsedDocs[rel] = JSON.parse(text);
    } catch (err) {
      jsonErrors.push(`${rel} 读取或解析失败: ${err.message}`);
    }
  }
  checks.push({
    name: "检查 1: i18n JSON 合法性、UTF-8 无 BOM 与重复 key",
    ok: jsonErrors.length === 0,
    detail:
      jsonErrors.length === 0
        ? `已校验 ${I18N_FILES.length} 个词典文件，全部合法无 BOM 且无重复 key`
        : jsonErrors.join(" | "),
  });

  if (!parsedDocs["i18n/en-US.json"] || !parsedDocs["i18n/zh-CN.json"]) {
    return { ok: false, checks, missingInZh: [], extraInZh: [] };
  }

  // 2. Key 全量对称对齐与缺失报告
  const badValues = [];
  const enMap = flattenEntries(parsedDocs["i18n/en-US.json"], "", new Map(), badValues);
  const zhMap = flattenEntries(parsedDocs["i18n/zh-CN.json"], "", new Map(), badValues);

  const missingInZh = [...enMap.keys()].filter((k) => !zhMap.has(k));
  const extraInZh = [...zhMap.keys()].filter((k) => !enMap.has(k));
  const alignErrors = [];
  if (missingInZh.length > 0) alignErrors.push(`zh-CN 缺失 ${missingInZh.length} 个 key: ${missingInZh.join(", ")}`);
  if (extraInZh.length > 0) alignErrors.push(`zh-CN 多出 ${extraInZh.length} 个 key: ${extraInZh.join(", ")}`);
  if (badValues.length > 0) alignErrors.push(badValues.join("; "));

  checks.push({
    name: "检查 2: zh-CN / en-US Key 对齐与缺失报告",
    ok: alignErrors.length === 0,
    detail:
      alignErrors.length === 0
        ? `en-US 与 zh-CN 均含 ${enMap.size} 个叶子 key，100% 对称对齐，无缺失、无空值`
        : alignErrors.join(" | "),
  });

  // 3. 占位符一致性
  const placeholderErrors = [];
  for (const [key, enVal] of enMap.entries()) {
    if (!zhMap.has(key)) continue;
    const zhVal = zhMap.get(key);
    const enPh = extractPlaceholders(enVal);
    const zhPh = extractPlaceholders(zhVal);
    if (enPh.join(",") !== zhPh.join(",")) {
      placeholderErrors.push(`${key}: en-US=[${enPh.join(",")}] vs zh-CN=[${zhPh.join(",")}]`);
    }
  }
  checks.push({
    name: "检查 3: 占位符 ({var} / {{var}}) 一致性",
    ok: placeholderErrors.length === 0,
    detail:
      placeholderErrors.length === 0
        ? `已检查全部 ${enMap.size} 个词条，占位符完全一致`
        : placeholderErrors.join(" | "),
  });

  // 4. 核心术语与 glossary.json 一致性
  const glossaryTerms = parsedDocs["i18n/glossary.json"]?.terms || {};
  const termErrors = [];
  for (const rule of GLOSSARY_CHECKS) {
    const expected = glossaryTerms[rule.term];
    if (!expected) {
      termErrors.push(`glossary.json 缺失核心术语定义: ${rule.term}`);
      continue;
    }
    for (const key of rule.keys) {
      const actual = zhMap.get(key);
      if (!actual) {
        termErrors.push(`zh-CN 缺失术语校验 key: ${key}`);
        continue;
      }
      const matched = rule.mode === "exact" ? actual === expected : actual.includes(expected);
      if (!matched) {
        termErrors.push(`术语不一致 ${rule.term} (${key}): 期望 ${rule.mode} "${expected}"，实际为 "${actual}"`);
      }
    }
  }
  checks.push({
    name: "检查 4: 核心术语与 i18n/glossary.json 一致性",
    ok: termErrors.length === 0,
    detail:
      termErrors.length === 0
        ? `全部 ${GLOSSARY_CHECKS.length} 条核心术语规则与 glossary.json 一致`
        : termErrors.join(" | "),
  });

  // 5. 源码引用 key 存在性、硬编码中文防泄漏与 search-aliases 结构检查
  const sourceErrors = [];
  const referencedKeys = new Set();

  const htmlPath = path.join(rootDir, "ui", "marketplace.html");
  if (fs.existsSync(htmlPath)) {
    const html = readUtf8Strict(htmlPath).text;
    for (const match of html.matchAll(DATA_I18N_ATTR_REGEX)) {
      referencedKeys.add(match[1]);
    }
    const strippedHtml = stripHtmlComments(html);
    for (const hit of findCjkLines(strippedHtml)) {
      sourceErrors.push(`ui/marketplace.html:${hit.line} 存在硬编码中文: ${hit.sample}`);
    }
  }

  const uiSrcDir = path.join(rootDir, "ui", "src");
  if (fs.existsSync(uiSrcDir)) {
    for (const entry of fs.readdirSync(uiSrcDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".js")) continue;
      const full = path.join(uiSrcDir, entry.name);
      const src = readUtf8Strict(full).text;
      const stripped = stripJsComments(src);

      for (const match of stripped.matchAll(T_CALL_REGEX)) {
        referencedKeys.add(match[1]);
      }
      for (const hit of findCjkLines(stripped)) {
        sourceErrors.push(`ui/src/${entry.name}:${hit.line} 存在硬编码中文: ${hit.sample}`);
      }
    }
  }

  for (const key of [...referencedKeys].sort()) {
    if (!enMap.has(key)) sourceErrors.push(`源码引用了 en-US.json 中不存在的 key: ${key}`);
    if (!zhMap.has(key)) sourceErrors.push(`源码引用了 zh-CN.json 中不存在的 key: ${key}`);
  }

  if (parsedDocs["i18n/search-aliases.json"]) {
    sourceErrors.push(...validateSearchAliases(parsedDocs["i18n/search-aliases.json"]));
  }

  checks.push({
    name: "检查 5: 源码引用 key、反硬编码中文与搜索别名结构",
    ok: sourceErrors.length === 0,
    detail:
      sourceErrors.length === 0
        ? `已验证 ${referencedKeys.size} 个源码引用 key 全部存在，源码无硬编码中文，search-aliases.json 结构合法`
        : sourceErrors.join(" | "),
  });

  return {
    ok: checks.every((c) => c.ok),
    checks,
    missingInZh,
    extraInZh,
  };
}

function parseRootArg(argv) {
  const idx = argv.indexOf("--dir");
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(argv[idx + 1]);
  }
  return DEFAULT_ROOT;
}

function main() {
  const rootDir = parseRootArg(process.argv.slice(2));
  const result = runI18nChecks(rootDir);

  console.log(`=== agy-mp-cn i18n 词典与源码检查 (${rootDir}) ===\n`);
  for (const check of result.checks) {
    const tag = check.ok ? "[PASS]" : "[FAIL]";
    console.log(`${tag} ${check.name}\n  ${check.detail}\n`);
  }
  console.log("说明：源码（ui/marketplace.html 与 ui/src/*.js）保持零硬编码中文；ui/dist/marketplace.html 因单文件构建机制包含内联词典属正常设计。");

  if (!result.ok) {
    console.error("\ni18n 检查未通过，请修复上述问题后重试。");
    process.exit(1);
  }
  console.log("\n全部 5 项 i18n 检查通过！");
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
  main();
}
