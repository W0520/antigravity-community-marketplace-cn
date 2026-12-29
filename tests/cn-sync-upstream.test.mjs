import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  classifyChangedFiles,
  diffToolNames,
  formatSyncReport,
  parseGitDiffNameStatus,
  parseUpstreamMarkdown,
  readUpstreamBaseline,
  runSyncCheck,
} from "../scripts/sync-upstream.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

function runGit(cwd, args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(" ")} 失败: ${res.stderr || res.stdout}`);
  }
  return (res.stdout || "").trim();
}

function writeFile(root, rel, content) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

function createTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-mp-cn-sync-test-"));
  runGit(dir, ["init", "-b", "main"]);
  runGit(dir, ["config", "user.name", "Test User"]);
  runGit(dir, ["config", "user.email", "test@example.com"]);

  writeFile(dir, "plugin.json", JSON.stringify({ name: "agy-community-marketplace", version: "1.1.4" }, null, 2));
  writeFile(dir, "mcp_config.json", JSON.stringify({ mcpServers: { mp: { command: "node", args: [] } } }, null, 2));
  writeFile(dir, "sidecars/marketplace/sidecar.json", JSON.stringify({ command: "node", args: ["server.mjs"] }, null, 2));
  writeFile(dir, "server/index.mjs", 'server.registerTool("open_marketplace", {});\n');
  writeFile(dir, "server/lib/tarball.mjs", "export function computeContentTreeSha256() {}\n");
  writeFile(dir, "ui/src/main.js", 'export const label = "hello";\n');
  writeFile(dir, ".github/workflows/ci.yml", "name: CI\n");
  writeFile(dir, "README.md", "# Base\n");
  writeFile(dir, "UPSTREAM.md", "| 上游仓库 | `https://github.com/Domush/antigravity-community-marketplace` |\n| 当前基准版本 | `v1.1.4` |\n| 基准 Commit SHA | `0000000` |\n");

  runGit(dir, ["add", "."]);
  runGit(dir, ["commit", "-m", "base"]);
  const baseSha = runGit(dir, ["rev-parse", "HEAD"]);

  // 将锚定 SHA 写入 UPSTREAM.md（保留基线文件不变，以第二笔提交作为目标上游）
  writeFile(
    dir,
    "UPSTREAM.md",
    `| 上游仓库 | \`https://github.com/Domush/antigravity-community-marketplace\` |\n| 当前基准版本 | \`v1.1.4\` |\n| 基准 Commit SHA | \`${baseSha}\` |\n`
  );
  runGit(dir, ["add", "UPSTREAM.md"]);
  runGit(dir, ["commit", "-m", "anchor baseline"]);

  // 创建独立分支模拟上游新版本 v1.2.0
  runGit(dir, ["checkout", "-b", "fake-upstream", baseSha]);
  writeFile(dir, "mcp_config.json", JSON.stringify({ mcpServers: { mp: { command: "node", args: ["--new"] } } }, null, 2));
  writeFile(dir, "sidecars/marketplace/sidecar.json", JSON.stringify({ command: "node", args: ["server.mjs", "--flag"] }, null, 2));
  writeFile(dir, "server/index.mjs", 'server.registerTool("open_marketplace", {});\nserver.registerTool("mp_new_audit_tool", {});\n');
  writeFile(dir, "server/lib/tarball.mjs", "export function computeContentTreeSha256() { return true; }\n");
  writeFile(dir, "ui/src/main.js", 'export const label = "hello updated";\n');
  writeFile(dir, ".github/workflows/ci.yml", "name: CI v2\n");
  writeFile(dir, "README.md", "# Updated\n");
  runGit(dir, ["add", "."]);
  runGit(dir, ["commit", "-m", "upstream v1.2.0"]);
  const targetSha = runGit(dir, ["rev-parse", "HEAD"]);
  runGit(dir, ["tag", "v1.2.0"]);

  runGit(dir, ["checkout", "main"]);
  return { dir, baseSha, targetSha };
}

describe("sync-upstream 基准读取与分类高亮单元测试", () => {
  it("正确读取当前仓库 UPSTREAM.md 中锚定的 Commit SHA、版本与上游 URL", () => {
    const baseline = readUpstreamBaseline(ROOT_DIR);
    assert.equal(baseline.baseSha, "55eca48c39ca074ded4a26590e1618b2f3f62a0f");
    assert.equal(baseline.baseVersion, "v1.1.4");
    assert.equal(baseline.upstreamUrl, "https://github.com/Domush/antigravity-community-marketplace");
  });

  it("UPSTREAM.md 缺失有效 Commit SHA 时抛出友好中文错误", () => {
    assert.throws(() => parseUpstreamMarkdown(""), /内容为空/);
    assert.throws(() => parseUpstreamMarkdown("| 当前基准版本 | `v1.1.4` |"), /基准 Commit SHA/);
  });

  it("正确分类高亮 6 类重点变更且不误报普通文件（含重命名路径）", () => {
    const entries = parseGitDiffNameStatus([
      "M\tmcp_config.json",
      "M\tsidecars/marketplace/sidecar.json",
      "M\tserver/lib/catalog-verify.mjs",
      "M\tserver/tools-mutating.mjs",
      "A\tui/src/new-panel.js",
      "R100\t.github/workflows/old.yml\t.github/workflows/release.yml",
      "M\tREADME.md",
    ].join("\n"));

    const result = classifyChangedFiles(entries);
    assert.equal(result.mcpConfig.touched, true);
    assert.deepEqual(result.mcpConfig.files, ["mcp_config.json"]);
    assert.equal(result.sidecarConfig.touched, true);
    assert.deepEqual(result.sidecarConfig.files, ["sidecars/marketplace/sidecar.json"]);
    assert.equal(result.serverSecurity.touched, true);
    assert.equal(result.serverSecurity.files.length, 2);
    assert.equal(result.mcpTools.touched, true);
    assert.deepEqual(result.mcpTools.files, ["server/tools-mutating.mjs"]);
    assert.equal(result.uiSources.touched, true);
    assert.deepEqual(result.uiSources.files, ["ui/src/new-panel.js"]);
    assert.equal(result.workflows.touched, true);
    assert.deepEqual(result.workflows.files, [".github/workflows/old.yml -> .github/workflows/release.yml"]);

    const allHighlighted = Object.values(result).flatMap((c) => c.files);
    assert.equal(allHighlighted.some((f) => f === "README.md"), false);
  });

  it("diffToolNames 能识别增删工具与超过 64 字符的违规工具名", () => {
    const diff = diffToolNames(
      ["open_marketplace", "mp_old_tool"],
      ["open_marketplace", "mp_new_tool", "this_tool_name_is_deliberately_way_too_long_for_antigravity_limit"],
      { pluginName: "agy-community-marketplace", serverKey: "mp" }
    );
    assert.deepEqual(diff.added, [
      "mp_new_tool",
      "this_tool_name_is_deliberately_way_too_long_for_antigravity_limit",
    ]);
    assert.deepEqual(diff.removed, ["mp_old_tool"]);
    assert.equal(diff.violations.length, 1);
    assert.ok(diff.violations[0].length > 64);
  });
});

describe("sync-upstream 只读 Git 比对与缺失 ref 友好报错测试", () => {
  it("缺失 upstream remote 与缺失 ref 时返回中文报错及提示且不修改工作区", () => {
    const { dir } = createTempRepo();
    try {
      const missingRemote = runSyncCheck({ rootDir: dir, targetRef: "upstream/v9.9.9" });
      assert.equal(missingRemote.ok, false);
      assert.equal(missingRemote.errorCode, "MISSING_REMOTE");
      const remoteText = formatSyncReport(missingRemote);
      assert.match(remoteText, /git remote add upstream/);
      assert.match(remoteText, /git fetch/);

      // CLI 调用也不崩溃、退出码为 1
      const cli = spawnSync(
        process.execPath,
        [path.join(ROOT_DIR, "scripts", "sync-upstream.mjs"), "upstream/v9.9.9", "--dir", dir],
        { encoding: "utf8" }
      );
      assert.equal(cli.status, 1);
      assert.match(cli.stdout, /git remote add upstream/);
      assert.match(cli.stdout, /git fetch/);
      assert.equal(cli.stderr.includes("Error:"), false);

      // 配置 remote 后查询不存在的 tag，返回 REF_NOT_FOUND
      runGit(dir, ["remote", "add", "upstream", "https://github.com/Domush/antigravity-community-marketplace.git"]);
      const missingRef = runSyncCheck({ rootDir: dir, targetRef: "upstream/v9.9.9" });
      assert.equal(missingRef.ok, false);
      assert.equal(missingRef.errorCode, "REF_NOT_FOUND");
      assert.match(formatSyncReport(missingRef), /git fetch upstream/);

      assert.equal(runGit(dir, ["status", "--porcelain"]), "");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("正常对比基线 SHA 与模拟上游 tag 时输出完整统计、6 类高亮与工具差异", () => {
    const { dir, baseSha, targetSha } = createTempRepo();
    try {
      const result = runSyncCheck({ rootDir: dir, targetRef: "v1.2.0" });
      assert.equal(result.ok, true);
      assert.equal(result.baseSha, baseSha);
      assert.equal(result.targetSha, targetSha);
      assert.equal(result.stats.total, 7);
      assert.equal(result.stats.modified, 7);

      assert.equal(result.highlights.mcpConfig.touched, true);
      assert.equal(result.highlights.sidecarConfig.touched, true);
      assert.equal(result.highlights.serverSecurity.touched, true);
      assert.equal(result.highlights.uiSources.touched, true);
      assert.equal(result.highlights.mcpTools.touched, true);
      assert.equal(result.highlights.workflows.touched, true);
      assert.deepEqual(result.toolDiff.added, ["mp_new_audit_tool"]);
      assert.deepEqual(result.toolDiff.removed, []);

      const report = formatSyncReport(result);
      assert.match(report, /变更统计: 共 7 个文件/);
      assert.match(report, /mp_new_audit_tool/);
      assert.match(report, /可能需要同步 i18n 词条/);

      assert.equal(runGit(dir, ["status", "--porcelain"]), "");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
