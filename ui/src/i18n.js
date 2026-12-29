import enUS from "../../i18n/en-US.json" with { type: "json" };
import searchAliases from "../../i18n/search-aliases.json" with { type: "json" };
import zhCN from "../../i18n/zh-CN.json" with { type: "json" };

export const SUPPORTED_LOCALES = ["zh-CN", "en-US"];
export const DEFAULT_BROWSER_LOCALE = "zh-CN";
export const FALLBACK_LOCALE = "en-US";
export const LOCALE_STORAGE_KEY = "agy-mp-cn.locale";

function flattenDictionary(obj, prefix = "", out = new Map()) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      out.set(fullKey, value);
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      flattenDictionary(value, fullKey, out);
    }
  }
  return out;
}

const DICT_MAPS = {
  "en-US": flattenDictionary(enUS),
  "zh-CN": flattenDictionary(zhCN),
};

const EN_MAP = DICT_MAPS["en-US"];
const ZH_MAP = DICT_MAPS["zh-CN"];

export const RISK_LABEL_KEY_MAP = {
  low: "security.riskLabel.low",
  elevated: "security.riskLabel.elevated",
  high: "security.riskLabel.high",
  critical: "security.riskLabel.critical",
  unverified: "security.riskLabel.unverified",
};

export const CAPABILITY_LABEL_KEY_MAP = {
  runs_shell_hooks: "security.capabilities.runs_shell_hooks.label",
  runs_prompt_hooks: "security.capabilities.runs_prompt_hooks.label",
  accesses_gemini_dir: "security.capabilities.accesses_gemini_dir.label",
  unpinned_remote_runtime: "security.capabilities.unpinned_remote_runtime.label",
  prompt_injection_suspect: "security.capabilities.prompt_injection_suspect.label",
  credential_access: "security.capabilities.credential_access.label",
  process_spawn: "security.capabilities.process_spawn.label",
  dynamic_code_exec: "security.capabilities.dynamic_code_exec.label",
  mcp_local_exec: "security.capabilities.mcp_local_exec.label",
  network_external_mcp: "security.capabilities.network_external_mcp.label",
  network_outbound: "security.capabilities.network_outbound.label",
  telemetry_tracking: "security.capabilities.telemetry_tracking.label",
  fs_write_workspace: "security.capabilities.fs_write_workspace.label",
  cli_installer_fs: "security.capabilities.cli_installer_fs.label",
  fs_read_workspace: "security.capabilities.fs_read_workspace.label",
  fs_outside_workspace: "security.capabilities.fs_outside_workspace.label",
  contains_minified: "security.capabilities.contains_minified.label",
  prompt_mentions_shell: "security.capabilities.prompt_mentions_shell.label",
  prompt_rules_only: "security.capabilities.prompt_rules_only.label",
};

function hasDomEnvironment() {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

/**
 * Strictly allowlist supported locale identifiers.
 */
export function normalizeLocale(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed === "zh-CN" || trimmed === "en-US") return trimmed;
  return null;
}

/**
 * Resolve the initial locale:
 * - Pure Node (no DOM) defaults to en-US to preserve upstream unit test expectations.
 * - Browser / Webview checks ?lang= allowlist -> localStorage -> default zh-CN.
 */
export function detectDefaultLocale({
  hasDom = hasDomEnvironment(),
  search = hasDomEnvironment() ? window.location?.search || "" : "",
  storage = hasDomEnvironment() ? safeGetLocalStorage() : null,
} = {}) {
  if (!hasDom) return FALLBACK_LOCALE;

  if (typeof search === "string" && search.length > 0) {
    try {
      const params = new URLSearchParams(search);
      const fromQuery = normalizeLocale(params.get("lang"));
      if (fromQuery) return fromQuery;
    } catch {
      // Ignore malformed query string
    }
  }

  if (storage && typeof storage.getItem === "function") {
    try {
      const fromStorage = normalizeLocale(storage.getItem(LOCALE_STORAGE_KEY));
      if (fromStorage) return fromStorage;
    } catch {
      // Storage may be blocked inside sandboxed iframe
    }
  }

  return DEFAULT_BROWSER_LOCALE;
}

function safeGetLocalStorage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

let activeLocale = detectDefaultLocale();

export function getLocale() {
  return activeLocale;
}

export function setLocale(nextLocale, { persist = true, storage = safeGetLocalStorage() } = {}) {
  const normalized = normalizeLocale(nextLocale);
  if (!normalized) return activeLocale;
  activeLocale = normalized;

  if (hasDomEnvironment() && document.documentElement) {
    document.documentElement.lang = normalized;
  }

  if (persist && storage && typeof storage.setItem === "function") {
    try {
      storage.setItem(LOCALE_STORAGE_KEY, normalized);
    } catch {
      // Graceful in-memory fallback when storage is unavailable
    }
  }

  return activeLocale;
}

export function initLocale(options = {}) {
  const detected = detectDefaultLocale(options);
  return setLocale(detected, { persist: false });
}

export function hasTranslationKey(key, locale = activeLocale) {
  const map = DICT_MAPS[normalizeLocale(locale) || FALLBACK_LOCALE];
  return Boolean(map && map.has(key));
}

function interpolate(template, vars) {
  if (!vars || typeof vars !== "object") return template;
  return template.replace(/\{\{?([a-zA-Z0-9_]+)\}?\}/g, (_, name) => {
    const val = vars[name];
    return String(val ?? "");
  });
}

/**
 * Translate a key using a custom dictionary map (useful for unit-testing fallback behavior).
 */
export function translateWithFallback(primaryMap, key, vars = null, fallback = "") {
  const hasPrimary = primaryMap instanceof Map && primaryMap.has(key);
  const template = hasPrimary
    ? primaryMap.get(key)
    : EN_MAP.has(key)
      ? EN_MAP.get(key)
      : typeof fallback === "string" && fallback.length > 0
        ? fallback
        : "";
  if (!template) return "";
  return interpolate(template, vars);
}

/**
 * Translate a key against the active locale, gracefully falling back to en-US
 * and never returning undefined or a raw dotted key.
 */
export function t(key, vars = null, fallback = "") {
  const currentMap = DICT_MAPS[activeLocale] || EN_MAP;
  return translateWithFallback(currentMap, key, vars, fallback);
}

/**
 * Apply static translations to elements marked with data-i18n* attributes.
 */
export function applyStaticTranslations(root = hasDomEnvironment() ? document : null) {
  if (!root || typeof root.querySelectorAll !== "function") return;

  if (typeof document !== "undefined" && root === document) {
    document.title = t("header.pageTitle");
    if (document.documentElement) {
      document.documentElement.lang = activeLocale;
    }
  }

  for (const el of root.querySelectorAll("[data-i18n]")) {
    const key = el.getAttribute("data-i18n");
    if (!key) continue;
    const translated = t(key);
    if (translated) el.textContent = translated;
  }

  for (const el of root.querySelectorAll("[data-i18n-title]")) {
    const key = el.getAttribute("data-i18n-title");
    if (!key) continue;
    const translated = t(key);
    if (translated) el.setAttribute("title", translated);
  }

  for (const el of root.querySelectorAll("[data-i18n-placeholder]")) {
    const key = el.getAttribute("data-i18n-placeholder");
    if (!key) continue;
    const translated = t(key);
    if (translated) el.setAttribute("placeholder", translated);
  }

  for (const el of root.querySelectorAll("[data-i18n-aria-label]")) {
    const key = el.getAttribute("data-i18n-aria-label");
    if (!key) continue;
    const translated = t(key);
    if (translated) el.setAttribute("aria-label", translated);
  }

  for (const el of root.querySelectorAll("[data-i18n-brand]")) {
    const key = el.getAttribute("data-i18n-brand");
    const brandName = el.getAttribute("data-brand-name") || "Everything Antigravity";
    const template = key ? t(key) : "";
    if (!template || typeof document === "undefined") continue;
    const marker = "{brand}";
    const idx = template.indexOf(marker);
    if (idx === -1) {
      el.textContent = template;
      continue;
    }
    const before = template.slice(0, idx);
    const after = template.slice(idx + marker.length);
    const strong = document.createElement("strong");
    strong.textContent = brandName;
    el.replaceChildren(
      ...(before ? [document.createTextNode(before)] : []),
      strong,
      ...(after ? [document.createTextNode(after)] : [])
    );
  }
}

export function getCategoryLabel(rawCategory) {
  const value = String(rawCategory ?? "");
  if (activeLocale !== "zh-CN") return value;
  const aliases = searchAliases?.categories?.[value.toLowerCase()];
  if (Array.isArray(aliases) && aliases.length > 0 && typeof aliases[0] === "string") {
    return `${aliases[0]} (${value})`;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Bilingual Search Engine (Word-Boundary Guard + WeakMap Cache)
// ---------------------------------------------------------------------------
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isAsciiTerm(str) {
  return /^[a-z0-9_.-]+$/i.test(str);
}

const COMPILED_KEYWORD_ALIASES = Object.entries(searchAliases?.keywords || {})
  .filter(([term, aliases]) => term && Array.isArray(aliases) && aliases.length > 0)
  .map(([term, aliases]) => {
    const lower = term.toLowerCase();
    const pattern = isAsciiTerm(lower)
      ? new RegExp(`(?<![a-z0-9])${escapeRegExp(lower)}(?![a-z0-9])`, "i")
      : new RegExp(escapeRegExp(lower), "i");
    return { term: lower, pattern, aliases };
  });

const CATEGORY_ALIASES = Object.fromEntries(
  Object.entries(searchAliases?.categories || {}).map(([k, v]) => [k.toLowerCase(), v])
);

const PLUGIN_ALIASES = Object.fromEntries(
  Object.entries(searchAliases?.plugins || {}).map(([k, v]) => [k.toLowerCase(), v])
);

const searchHaystackCache = new WeakMap();

export function buildPluginSearchText(plugin) {
  if (!plugin || typeof plugin !== "object") return "";
  const cached = searchHaystackCache.get(plugin);
  if (cached !== undefined) return cached;

  const baseParts = [
    plugin.id,
    plugin.name,
    plugin.summary,
    plugin.author?.login,
    ...(Array.isArray(plugin.categories) ? plugin.categories : []),
    ...(Array.isArray(plugin.tags) ? plugin.tags : []),
  ].filter((v) => typeof v === "string" && v.length > 0);

  const baseText = baseParts.join(" ").toLowerCase();
  const extraParts = [];

  // Plugin-specific Chinese aliases
  const idLower = typeof plugin.id === "string" ? plugin.id.toLowerCase() : "";
  const pluginAliasList = idLower ? PLUGIN_ALIASES[idLower] : null;
  if (Array.isArray(pluginAliasList)) {
    extraParts.push(...pluginAliasList);
  }

  // Category Chinese aliases
  if (Array.isArray(plugin.categories)) {
    for (const cat of plugin.categories) {
      const list = CATEGORY_ALIASES[String(cat || "").toLowerCase()];
      if (Array.isArray(list)) extraParts.push(...list);
    }
  }

  // Keyword Chinese aliases with strict ASCII word boundaries
  for (const entry of COMPILED_KEYWORD_ALIASES) {
    if (entry.pattern.test(baseText)) {
      extraParts.push(...entry.aliases);
    }
  }

  // Risk tier label in both languages
  const riskTier = plugin.security?.riskTier || "unverified";
  const riskKey = RISK_LABEL_KEY_MAP[riskTier];
  if (riskKey) {
    const zhRisk = ZH_MAP.get(riskKey);
    const enRisk = EN_MAP.get(riskKey);
    if (zhRisk) {
      extraParts.push(zhRisk);
      const badgeTpl = ZH_MAP.get("card.riskBadge");
      if (badgeTpl) extraParts.push(interpolate(badgeTpl, { tier: zhRisk }));
      if (riskTier === "low") extraParts.push(ZH_MAP.get("filters.riskLow") || "");
    }
    if (enRisk) extraParts.push(enRisk);
  }

  // Security capability labels in both languages
  if (Array.isArray(plugin.security?.capabilities)) {
    for (const cap of plugin.security.capabilities) {
      const key = CAPABILITY_LABEL_KEY_MAP[cap];
      if (!key) continue;
      const zhCap = ZH_MAP.get(key);
      const enCap = EN_MAP.get(key);
      if (zhCap) extraParts.push(zhCap);
      if (enCap) extraParts.push(enCap);
    }
  }

  // Surface labels
  if (plugin.surface?.hasSidebarUi) {
    extraParts.push(ZH_MAP.get("filters.surfaceSidebarUi") || "");
    extraParts.push(EN_MAP.get("filters.surfaceSidebarUi") || "");
  }
  const components = Array.isArray(plugin.surface?.components) ? plugin.surface.components : [];
  if (components.includes("mcp_stdio")) {
    extraParts.push(ZH_MAP.get("filters.surfaceMcpStdio") || "");
    extraParts.push(EN_MAP.get("filters.surfaceMcpStdio") || "");
  }
  if (components.includes("hooks")) {
    extraParts.push(ZH_MAP.get("filters.surfaceHooks") || "");
    extraParts.push(EN_MAP.get("filters.surfaceHooks") || "");
  }

  const haystack = `${baseText} ${extraParts.filter(Boolean).join(" ").toLowerCase()}`;
  searchHaystackCache.set(plugin, haystack);
  return haystack;
}

export function matchesBilingualQuery(plugin, rawQuery) {
  const q = String(rawQuery ?? "").trim().toLowerCase();
  if (!q) return true;
  const haystack = buildPluginSearchText(plugin);
  if (haystack.includes(q)) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return false;
  return tokens.every((tok) => haystack.includes(tok));
}
