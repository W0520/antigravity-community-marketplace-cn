import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { runI18nChecks } from "../scripts/check-i18n.mjs";
import { renderDrawer } from "../ui/src/drawer.js";
import { buildAuditBlocks, buildDrawerFooterHtml, buildOverviewHtml } from "../ui/src/drawer-sections.js";
import { renderMarkdown } from "../ui/src/markdown.js";
import {
  computePermissionDiff,
  getFilteredPlugins,
  state,
} from "../ui/src/helpers.js";
import {
  detectDefaultLocale,
  getCategoryLabel,
  getLocale,
  LOCALE_STORAGE_KEY,
  matchesBilingualQuery,
  normalizeLocale,
  setLocale,
  t,
  translateWithFallback,
} from "../ui/src/i18n.js";
import { buildCardActionModel, renderCard } from "../ui/src/render.js";
import { renderAlerts } from "../ui/src/render-header.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

function createMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      data.set(k, String(v));
    },
    dump: () => Object.fromEntries(data.entries()),
  };
}

describe("i18n 语言检测、白名单与持久化", () => {
  afterEach(() => {
    setLocale("en-US", { persist: false });
  });

  it("纯 Node 无 DOM 环境默认回退 en-US，浏览器环境默认 zh-CN", () => {
    assert.equal(detectDefaultLocale({ hasDom: false }), "en-US");
    assert.equal(detectDefaultLocale({ hasDom: true, search: "", storage: createMemoryStorage() }), "zh-CN");
  });

  it("?lang= 仅接受 zh-CN / en-US 白名单，非法值忽略并回退", () => {
    assert.equal(normalizeLocale("zh-CN"), "zh-CN");
    assert.equal(normalizeLocale("en-US"), "en-US");
    assert.equal(normalizeLocale("fr-FR"), null);
    assert.equal(normalizeLocale("zh"), null);
    assert.equal(normalizeLocale("<script>"), null);

    const store = createMemoryStorage({ [LOCALE_STORAGE_KEY]: "en-US" });
    assert.equal(detectDefaultLocale({ hasDom: true, search: "?lang=zh-CN", storage: store }), "zh-CN");
    assert.equal(detectDefaultLocale({ hasDom: true, search: "?lang=en-US", storage: store }), "en-US");
    // 非法 ?lang= 被忽略，继续读取 storage
    assert.equal(detectDefaultLocale({ hasDom: true, search: "?lang=jp-JP", storage: store }), "en-US");
    // 非法 ?lang= 且无 storage 时回退默认 zh-CN
    assert.equal(
      detectDefaultLocale({ hasDom: true, search: "?lang=invalid", storage: createMemoryStorage() }),
      "zh-CN"
    );
  });

  it("localStorage 写入异常时优雅降级为内存态不抛错", () => {
    const brokenStorage = {
      getItem() {
        throw new Error("SecurityError");
      },
      setItem() {
        throw new Error("QuotaExceededError");
      },
    };
    assert.equal(detectDefaultLocale({ hasDom: true, search: "", storage: brokenStorage }), "zh-CN");
    assert.equal(setLocale("zh-CN", { persist: true, storage: brokenStorage }), "zh-CN");
    assert.equal(getLocale(), "zh-CN");
  });

  it("setLocale 支持持久化至 storage 并拒绝非法语言值", () => {
    const store = createMemoryStorage();
    setLocale("zh-CN", { persist: true, storage: store });
    assert.equal(store.getItem(LOCALE_STORAGE_KEY), "zh-CN");
    assert.equal(setLocale("es-ES", { persist: true, storage: store }), "zh-CN");
    assert.equal(store.getItem(LOCALE_STORAGE_KEY), "zh-CN");
  });
});

describe("i18n 插值安全与缺失 key 回退", () => {
  afterEach(() => {
    setLocale("en-US", { persist: false });
  });

  it("安全插值不吞掉数字 0，缺失变量转为空串而非 undefined", () => {
    setLocale("zh-CN", { persist: false });
    assert.equal(t("drawer.tabAudit", { count: 0 }), "安全审计 (0)");
    assert.equal(t("card.flags.highCount", { count: 0 }), "0 项高危");
    assert.equal(t("header.verifiedPluginsCount", {}), "已验证  个插件");
  });

  it("缺失词条优雅回退英文原文，绝不输出 undefined 或裸 key", () => {
    const partialZh = new Map([["header.brandTitle", "社区插件"]]);
    assert.equal(translateWithFallback(partialZh, "header.brandTitle"), "社区插件");
    assert.equal(translateWithFallback(partialZh, "actions.install"), "Install");
    assert.equal(translateWithFallback(partialZh, "missing.never.exists"), "");
    assert.equal(
      translateWithFallback(partialZh, "missing.never.exists", null, "Safe Fallback"),
      "Safe Fallback"
    );
    assert.equal(t("nonexistent.dotted.key"), "");
    assert.equal(t("nonexistent.dotted.key").includes("nonexistent"), false);
  });
});

describe("中文模式下 UI 实际渲染与安全证据保留", () => {
  const prevState = {
    catalog: state.catalog,
    installed: state.installed,
    pendingUpdates: state.pendingUpdates,
    selfUpdate: state.selfUpdate,
    dismissedSelfUpdate: state.dismissedSelfUpdate,
    clientVersion: state.clientVersion,
    openActionMenuId: state.openActionMenuId,
  };

  afterEach(() => {
    Object.assign(state, prevState);
    setLocale("en-US", { persist: false });
  });

  it("卡片与操作菜单在 zh-CN 下正确汉化并对齐术语表", () => {
    setLocale("zh-CN", { persist: false });
    const plugin = {
      id: "acme/demo",
      name: "Acme Demo",
      summary: "English plugin summary kept verbatim.",
      author: { login: "acme" },
      version: "1.2.0",
      surface: { hasSidebarUi: false, components: ["mcp_stdio"] },
      categories: ["productivity"],
      tags: [],
      requiresCredentials: true,
      stats: { stars: 99, pushedAt: "2026-12-20T00:00:00Z" },
      security: {
        riskTier: "elevated",
        capabilities: ["credential_access"],
        findingCounts: { critical: 0, high: 1, medium: 2, low: 0 },
      },
    };

    const actionModel = buildCardActionModel(plugin, [], false, []);
    assert.equal(actionModel.mainAction.label, "安装");
    assert.equal(actionModel.menuItems[0].label, "安装（当前项目）");

    const html = renderCard(plugin);
    assert.ok(html.includes("风险等级：偏高"));
    assert.ok(html.includes("1 项高危"));
    assert.ok(html.includes("2 项中危"));
    assert.ok(html.includes("访问凭据路径"));
    assert.ok(html.includes("需要 API 密钥 / OAuth"));
    assert.ok(html.includes("详情"));
    // 外部插件名、作者名与英文简介保留原样
    assert.ok(html.includes("Acme Demo"));
    assert.ok(html.includes("English plugin summary kept verbatim."));
    assert.equal(getCategoryLabel("productivity"), "效率 (productivity)");
  });

  it("安全审计抽屉在 zh-CN 下汉化外围文案并严格保留原始 GitHub 链接、规则 ID 与代码片段", () => {
    setLocale("zh-CN", { persist: false });
    const summary = {
      id: "acme/audit-demo",
      name: "Audit Demo",
      version: "2.0.0",
      release: { ref: "v2.0.0", sha: "0123456789abcdef0123456789abcdef01234567", contentTreeSha256: "abcdef1234567890" },
    };
    const targetInstall = {
      id: "acme/audit-demo",
      slug: "acme--audit-demo",
      scope: "global",
      version: "1.9.0",
      capabilities: ["fs_read_workspace"],
    };
    const findings = [
      {
        id: "JS_DYNAMIC_EVAL",
        layer: "semgrep",
        severity: "high",
        file: "src/runner.js",
        line: 42,
        message: "Avoid calling eval() with untrusted input.",
        snippet: "return eval(userCode);",
        githubBlobUrl: "https://github.com/acme/audit-demo/blob/0123456789abcdef/src/runner.js#L42",
      },
    ];
    const diff = computePermissionDiff(targetInstall.capabilities, ["fs_read_workspace", "dynamic_code_exec"]);
    const html = buildAuditBlocks({
      summary,
      detail: { latestReleaseNotes: "- Fixed bug" },
      collisions: [],
      preflight: {
        platform: "win32",
        arch: "x64",
        warnings: [{ severity: "warning", message: "Missing uvx binary.", hint: "Install uv." }],
        hasBlockers: true,
      },
      findings,
      targetCaps: ["fs_read_workspace", "dynamic_code_exec"],
      targetInstall,
      diff,
      pending: { type: "update", scope: "global" },
      isAhead: false,
      isUpdate: true,
    });

    assert.ok(html.includes("权限变更对比："));
    assert.ok(html.includes("（检测到权限提升）"));
    assert.ok(html.includes("系统与运行时安装前环境检查（win32 / x64）"));
    assert.ok(html.includes("静态扫描发现 (1)"));
    assert.ok(html.includes("查看源码行"));
    // 审计原始证据必须原样保留
    assert.ok(html.includes("JS_DYNAMIC_EVAL"));
    assert.ok(html.includes("(semgrep)"));
    assert.ok(html.includes("Avoid calling eval() with untrusted input."));
    assert.ok(html.includes("return eval(userCode);"));
    assert.ok(html.includes("https://github.com/acme/audit-demo/blob/0123456789abcdef/src/runner.js#L42"));

    const footer = buildDrawerFooterHtml({
      summary,
      installs: [targetInstall],
      pending: { type: "update", scope: "global" },
      pendingUpdates: [],
      isAhead: false,
      isBusy: false,
    });
    assert.ok(footer.includes("确认更新（全局）"));
  });

  it("mp_self_update 自更新横幅在中英双语下均提示覆盖风险与恢复命令", () => {
    const prevDoc = globalThis.document;
    const alertsEl = { innerHTML: "" };
    globalThis.document = {
      getElementById(id) {
        return id === "alerts" ? alertsEl : null;
      },
    };
    try {
      state.clientVersion = "1.1.4";
      state.installed = [];
      state.pendingUpdates = [];
      state.dismissedSelfUpdate = false;
      state.catalog = {
        plugins: [],
        marketplaceClient: { latestVersion: "1.2.0", releaseUrl: "https://github.com/Domush/antigravity-community-marketplace/releases" },
      };
      state.selfUpdate = { canSelfUpdate: true, latestVersion: "1.2.0" };

      setLocale("zh-CN", { persist: false });
      renderAlerts();
      assert.ok(alertsEl.innerHTML.includes("中文分支风险提示："));
      assert.ok(alertsEl.innerHTML.includes("mp_self_update"));
      assert.ok(alertsEl.innerHTML.includes("node scripts/install.mjs fix"));
      assert.ok(alertsEl.innerHTML.includes("立即更新"));

      setLocale("en-US", { persist: false });
      renderAlerts();
      assert.ok(alertsEl.innerHTML.includes("CN Edition Notice:"));
      assert.ok(alertsEl.innerHTML.includes("mp_self_update"));
      assert.ok(alertsEl.innerHTML.includes("node scripts/install.mjs fix"));
      assert.ok(alertsEl.innerHTML.includes("Update Now"));
    } finally {
      globalThis.document = prevDoc;
    }
  });
});

describe("中英双语搜索、词边界防误命中与 WeakMap 缓存失效", () => {
  const prevState = {
    catalog: state.catalog,
    tab: state.tab,
    query: state.query,
    author: state.author,
    category: state.category,
    surface: state.surface,
    maxRisk: state.maxRisk,
    sort: state.sort,
    noCredsOnly: state.noCredsOnly,
    npmOnly: state.npmOnly,
    showHidden: state.showHidden,
    prefs: state.prefs,
    installed: state.installed,
  };

  afterEach(() => {
    Object.assign(state, prevState);
  });

  it("支持中文别名、分类、能力与混合多词检索，且短 ASCII 词严格词边界防误命中", () => {
    const contextPlugin = {
      id: "Domush/antigravity-plugin-context-mode",
      name: "Context Mode",
      summary: "Compress context window and save tokens.",
      author: { login: "Domush" },
      categories: ["productivity"],
      tags: ["context"],
      surface: { hasSidebarUi: true, components: ["mcp_stdio"] },
      security: { riskTier: "low", capabilities: ["mcp_local_exec"] },
    };
    const digitalPlugin = {
      id: "acme/digital-studio",
      name: "Digital Studio",
      summary: "Hosted on GitHub for email and daily planning.",
      author: { login: "acme" },
      categories: ["design"],
      tags: ["creative"],
      surface: { hasSidebarUi: false, components: ["skills"] },
      security: { riskTier: "elevated", capabilities: ["prompt_rules_only"] },
    };
    const realGitPlugin = {
      id: "acme/git-helper",
      name: "Git Helper",
      summary: "Manage git commits and branches.",
      author: { login: "acme" },
      categories: ["development"],
      tags: ["git"],
      surface: { hasSidebarUi: false, components: ["skills"] },
      security: { riskTier: "low", capabilities: ["prompt_rules_only"] },
    };

    // 插件别名、风险等级与混合多词命中
    assert.equal(matchesBilingualQuery(contextPlugin, "上下文模式"), true);
    assert.equal(matchesBilingualQuery(contextPlugin, "低风险 本地 MCP"), true);
    assert.equal(matchesBilingualQuery(contextPlugin, "效率"), true);

    // 严格词边界：git 不得误命中 digital / github；ai 不得误命中 email / daily
    assert.equal(matchesBilingualQuery(digitalPlugin, "版本控制"), false);
    assert.equal(matchesBilingualQuery(digitalPlugin, "人工智能"), false);
    assert.equal(matchesBilingualQuery(realGitPlugin, "版本控制"), true);

    // WeakMap 缓存失效：同 ID 新对象（模拟目录刷新/hydration）立即生效
    const v1 = { id: "acme/cache-test", name: "Old Name", summary: "Plain helper", categories: [], tags: [] };
    const v2 = { id: "acme/cache-test", name: "New Name", summary: "PostgreSQL database connector", categories: [], tags: [] };
    assert.equal(matchesBilingualQuery(v1, "数据库"), false);
    assert.equal(matchesBilingualQuery(v2, "数据库"), true);

    state.tab = "browse";
    state.author = "";
    state.category = "all";
    state.surface = "all";
    state.maxRisk = "all";
    state.sort = "default";
    state.noCredsOnly = false;
    state.npmOnly = false;
    state.showHidden = false;
    state.prefs = { favorites: [], hidden: [] };
    state.installed = [];
    state.catalog = { plugins: [contextPlugin, digitalPlugin, realGitPlugin] };

    state.query = "上下文模式";
    assert.deepEqual(getFilteredPlugins().map((p) => p.id), ["Domush/antigravity-plugin-context-mode"]);
    state.query = "版本控制";
    assert.deepEqual(getFilteredPlugins().map((p) => p.id), ["acme/git-helper"]);
  });
});

describe("scripts/check-i18n.mjs 门禁脚本验证", () => {
  it("当前仓库通过全部 5 项 i18n 校验", () => {
    const res = runI18nChecks(ROOT_DIR);
    assert.equal(res.ok, true, JSON.stringify(res.checks.filter((c) => !c.ok)));
  });

  it("能准确拦截缺失 key、占位符不一致与源码硬编码中文", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-i18n-neg-"));
    try {
      fs.mkdirSync(path.join(tmpDir, "i18n"), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, "ui", "src"), { recursive: true });
      fs.copyFileSync(path.join(ROOT_DIR, "i18n", "glossary.json"), path.join(tmpDir, "i18n", "glossary.json"));
      fs.copyFileSync(path.join(ROOT_DIR, "i18n", "search-aliases.json"), path.join(tmpDir, "i18n", "search-aliases.json"));

      fs.writeFileSync(
        path.join(tmpDir, "i18n", "en-US.json"),
        JSON.stringify({ header: { brandTitle: "Community Plugins", greeting: "Hi {name}" }, extra: "Only EN" }, null, 2),
        "utf8"
      );
      fs.writeFileSync(
        path.join(tmpDir, "i18n", "zh-CN.json"),
        JSON.stringify({ header: { brandTitle: "社区插件", greeting: "你好 {user}" } }, null, 2),
        "utf8"
      );
      fs.writeFileSync(
        path.join(tmpDir, "ui", "marketplace.html"),
        `<h1 data-i18n="header.missingKey">Title</h1>\n`,
        "utf8"
      );
      fs.writeFileSync(
        path.join(tmpDir, "ui", "src", "sample.js"),
        `// 中文注释允许\nexport const msg = "硬编码中文";\nexport const bad = t('header.alsoMissing');\n`,
        "utf8"
      );

      const res = runI18nChecks(tmpDir);
      assert.equal(res.ok, false);
      assert.deepEqual(res.missingInZh, ["extra"]);
      const check3 = res.checks.find((c) => c.name.includes("检查 3"));
      const check5 = res.checks.find((c) => c.name.includes("检查 5"));
      assert.equal(check3.ok, false);
      assert.match(check3.detail, /header\.greeting/);
      assert.equal(check5.ok, false);
      assert.match(check5.detail, /硬编码中文/);
      assert.match(check5.detail, /header\.missingKey/);
      assert.match(check5.detail, /header\.alsoMissing/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("发布说明小标题白名单映射与抽屉语言切换按钮", () => {
  it("仅在 zh-CN 下按精确白名单翻译发布说明小标题，不影响正文、非白名单标题及 README", () => {
    const summary = {
      id: "acme/notes-demo",
      name: "Notes Demo",
      version: "1.2.0",
      security: { riskTier: "low", capabilities: [] },
    };
    const detail = {
      release: { ref: "v1.2.0", sha: "a".repeat(40) },
      latestReleaseNotes: [
        "### Added",
        "- Keep `Added` literal in body text.",
        "### Improved:",
        "### fixed：",
        "### CHANGED",
        "### Removed",
        "### Deprecated",
        "### Security",
        "### Breaking",
        "### Breaking Changes:",
        "### Custom Notes",
      ].join("\n"),
      readmeMarkdown: "### Added\nReadme body stays verbatim.",
    };

    setLocale("zh-CN", { persist: false });
    const zhHtml = buildOverviewHtml(summary, detail, "1.1.0");
    assert.ok(zhHtml.includes('<h3 class="md-h3">新增</h3>'));
    assert.ok(zhHtml.includes('<h3 class="md-h3">改进</h3>'));
    assert.ok(zhHtml.includes('<h3 class="md-h3">修复</h3>'));
    assert.ok(zhHtml.includes('<h3 class="md-h3">变更</h3>'));
    assert.ok(zhHtml.includes('<h3 class="md-h3">移除</h3>'));
    assert.ok(zhHtml.includes('<h3 class="md-h3">已弃用</h3>'));
    assert.ok(zhHtml.includes('<h3 class="md-h3">安全</h3>'));
    assert.ok(zhHtml.includes('<h3 class="md-h3">破坏性变更</h3>'));
    assert.ok(zhHtml.includes('<h3 class="md-h3">Custom Notes</h3>'));
    assert.ok(zhHtml.includes('<code class="md-code">Added</code>'));
    // README 面板中的 ### Added 必须保持英文原样
    const readmePart = zhHtml.split("<h3>README</h3>")[1] || "";
    assert.ok(readmePart.includes('<h3 class="md-h3">Added</h3>'));

    setLocale("en-US", { persist: false });
    const enHtml = buildOverviewHtml(summary, detail, "1.1.0");
    assert.ok(enHtml.includes('<h3 class="md-h3">Added</h3>'));
    assert.ok(enHtml.includes('<h3 class="md-h3">Improved:</h3>'));
    assert.ok(enHtml.includes('<h3 class="md-h3">Breaking Changes:</h3>'));
    assert.equal(enHtml.includes('<h3 class="md-h3">新增</h3>'), false);
  });

  it("renderMarkdown 的 headingTranslator 返回值经过 HTML 转义", () => {
    const html = renderMarkdown("### Added", {
      headingTranslator: () => '<script>alert("x")</script>&test',
    });
    assert.equal(html.includes("<script>"), false);
    assert.ok(html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;test"));
  });

  it("renderDrawer 在头部渲染 data-toggle-lang 且不重复 btn-lang-toggle ID，切换语言保留当前 subTab", () => {
    const prevDoc = globalThis.document;
    const prevCatalog = state.catalog;
    const prevDrawer = { ...state.drawer };
    const drawerContent = { innerHTML: "" };
    globalThis.document = {
      getElementById(id) {
        return id === "drawer-content" ? drawerContent : null;
      },
    };
    try {
      state.catalog = {
        plugins: [
          {
            id: "acme/drawer-lang",
            name: "Drawer Lang",
            version: "1.0.0",
            security: { riskTier: "low", capabilities: [] },
          },
        ],
      };
      state.drawer = {
        open: true,
        pluginId: "acme/drawer-lang",
        subTab: "audit",
        pendingAction: null,
        loading: false,
        detail: { detail: { securityReport: { findings: [], capabilities: [] } }, liveCollisions: [], preflight: null },
        error: null,
        actionError: null,
      };

      setLocale("zh-CN", { persist: false });
      renderDrawer();
      assert.ok(drawerContent.innerHTML.includes("data-toggle-lang"));
      assert.equal(drawerContent.innerHTML.includes('id="btn-lang-toggle"'), false);
      assert.ok(drawerContent.innerHTML.includes(">EN</button>"));
      assert.ok(drawerContent.innerHTML.includes('class="mp-tab is-active" data-drawer-tab="audit"'));

      setLocale("en-US", { persist: false });
      renderDrawer();
      assert.ok(drawerContent.innerHTML.includes(">中文</button>"));
      assert.ok(drawerContent.innerHTML.includes('class="mp-tab is-active" data-drawer-tab="audit"'));
    } finally {
      globalThis.document = prevDoc;
      state.catalog = prevCatalog;
      state.drawer = prevDrawer;
    }
  });
});
