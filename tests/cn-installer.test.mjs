import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  runDoctor,
  runFix,
  runInstall,
  runRollback,
  runUninstall,
} from "../scripts/install.mjs";

let sandboxDir;
let targetDir;
let backupRoot;

function writeJson(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(obj, null, 2)}\n`, "utf8");
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

beforeEach(() => {
  sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-mp-cn-inst-test-"));
  targetDir = path.join(sandboxDir, "plugins", "agy-community-marketplace");
  backupRoot = path.join(sandboxDir, "plugin-backups", "agy-community-marketplace");
});

afterEach(() => {
  fs.rmSync(sandboxDir, { recursive: true, force: true });
});

describe("install.mjs 原地增强安装 / 备份 / 回滚 / 修复 / 卸载 / 诊断", () => {
  it("全新 install --skip-deps 写入短 serverKey mp 与合法 sidecar.json", () => {
    const res = runInstall({
      targetDir,
      backupRoot,
      sidecarMode: "node",
      skipDeps: true,
    });
    assert.equal(res.command, "install");
    assert.equal(res.backupId, null);

    const mcp = readJson(path.join(targetDir, "mcp_config.json"));
    assert.ok(mcp.mcpServers.mp);
    assert.equal(mcp.mcpServers["community-marketplace"], undefined);

    const sidecar = readJson(path.join(targetDir, "sidecars", "marketplace", "sidecar.json"));
    assert.equal(sidecar.command, "node");
    assert.deepEqual(sidecar.args, ["server.mjs"]);
  });

  it("覆盖安装前自动备份到 plugins/ 目录之外，并可通过 rollback 精确还原原版", () => {
    // 构造模拟上游原版插件（使用超长的 community-marketplace serverKey）
    writeJson(path.join(targetDir, "plugin.json"), { name: "agy-community-marketplace", version: "1.1.4" });
    writeJson(path.join(targetDir, "mcp_config.json"), {
      mcpServers: {
        "community-marketplace": {
          command: "node",
          args: ["${PLUGIN_ROOT}/server/index.mjs"],
        },
      },
    });
    writeJson(path.join(targetDir, "sidecars", "marketplace", "sidecar.json"), {
      command: "node",
      args: ["server.mjs"],
    });
    fs.writeFileSync(path.join(targetDir, "ORIGINAL_MARKER.txt"), "upstream-v1.1.4", "utf8");

    const installRes = runInstall({
      targetDir,
      backupRoot,
      sidecarMode: "node",
      skipDeps: true,
    });
    assert.ok(installRes.backupId);
    // 确认备份在独立目录而非 plugins/ 内部
    assert.equal(installRes.backupRoot.includes(`${path.sep}plugins${path.sep}`), false);
    assert.equal(fs.existsSync(path.join(targetDir, "ORIGINAL_MARKER.txt")), false);
    assert.ok(readJson(path.join(targetDir, "mcp_config.json")).mcpServers.mp);

    const rollbackRes = runRollback({ targetDir, backupRoot });
    assert.equal(rollbackRes.backupId, installRes.backupId);
    assert.equal(fs.readFileSync(path.join(targetDir, "ORIGINAL_MARKER.txt"), "utf8"), "upstream-v1.1.4");
    const restoredMcp = readJson(path.join(targetDir, "mcp_config.json"));
    assert.ok(restoredMcp.mcpServers["community-marketplace"]);
    assert.equal(restoredMcp.mcpServers.mp, undefined);
  });

  it("fix 仅修补 mcp_config.json 与 sidecar.json，且 doctor 在修复前报 fail、修复后报 pass", () => {
    // 先安装再模拟退回旧的超长 serverKey 与 Windows 中文路径未配置回退
    runInstall({
      targetDir,
      backupRoot,
      sidecarMode: "node",
      skipDeps: true,
    });
    writeJson(path.join(targetDir, "mcp_config.json"), {
      mcpServers: {
        "community-marketplace": {
          command: "node",
          args: ["${PLUGIN_ROOT}/server/index.mjs"],
        },
      },
    });

    const beforeDoc = runDoctor({
      targetDir,
      platform: "win32",
      homeDir: "C:\\Users\\alice",
    });
    assert.equal(beforeDoc.ok, false);
    const mcpCheckBefore = beforeDoc.checks.find((c) => c.name === "MCP serverKey 与工具名长度");
    assert.equal(mcpCheckBefore.status, "fail");

    const fixRes = runFix({
      targetDir,
      backupRoot,
      sidecarMode: "node",
      platform: "win32",
      homeDir: "C:\\Users\\alice",
    });
    assert.equal(fixRes.mcpKeyChanged, true);
    assert.ok(fixRes.backupId);

    const afterDoc = runDoctor({
      targetDir,
      platform: "win32",
      homeDir: "C:\\Users\\alice",
    });
    assert.equal(afterDoc.checks.find((c) => c.name === "MCP serverKey 与工具名长度").status, "pass");
    assert.equal(afterDoc.checks.find((c) => c.name === "核心运行文件").status, "pass");
  });

  it("uninstall 安全移除插件目录并保留外部备份", () => {
    writeJson(path.join(targetDir, "plugin.json"), { name: "agy-community-marketplace", version: "1.1.4" });
    writeJson(path.join(targetDir, "mcp_config.json"), { mcpServers: { mp: { command: "node", args: [] } } });
    runInstall({ targetDir, backupRoot, sidecarMode: "node", skipDeps: true });

    const res = runUninstall({ targetDir, backupRoot });
    assert.equal(res.removed, true);
    assert.equal(res.backupPreserved, true);
    assert.equal(fs.existsSync(targetDir), false);
    assert.equal(fs.existsSync(backupRoot), true);
  });

  it("暂存/依赖安装阶段失败时，原有 target 完整保留且暂存目录已清理", () => {
    writeJson(path.join(targetDir, "plugin.json"), { name: "agy-community-marketplace", version: "1.1.4" });
    fs.writeFileSync(path.join(targetDir, "ORIGINAL_MARKER.txt"), "keep-me", "utf8");

    assert.throws(
      () =>
        runInstall({
          targetDir,
          backupRoot,
          sidecarMode: "node",
          skipDeps: false,
          runNpmInstallFn: () => ({ ok: false, status: 1, stdout: "", stderr: "mock npm fail" }),
        }),
      /暂存目录运行时依赖安装失败.*退出码 1/
    );

    assert.equal(fs.existsSync(path.join(targetDir, "plugin.json")), true);
    assert.equal(fs.readFileSync(path.join(targetDir, "ORIGINAL_MARKER.txt"), "utf8"), "keep-me");
    assert.equal(fs.existsSync(path.join(backupRoot, ".staging")), false);
  });

  it("切换阶段遇 EPERM / EBUSY 时抛出含错误码与退出 Antigravity 提示的友好中文错误，不含乱码前缀", () => {
    writeJson(path.join(targetDir, "plugin.json"), { name: "agy-community-marketplace", version: "1.1.4" });
    fs.writeFileSync(path.join(targetDir, "ORIGINAL_MARKER.txt"), "intact", "utf8");

    for (const code of ["EPERM", "EBUSY"]) {
      assert.throws(
        () =>
          runInstall({
            targetDir,
            backupRoot,
            sidecarMode: "node",
            skipDeps: true,
            renameSyncFn: () => {
              const err = new Error(`${code}: operation not permitted, rename '\\\\?\\C:\\Users\\garbled'`);
              err.code = code;
              throw err;
            },
          }),
        (err) => {
          assert.equal(err.code, code);
          assert.ok(err.message.includes("退出 Antigravity"), err.message);
          assert.ok(err.message.includes(code), err.message);
          assert.ok(err.message.includes(targetDir), err.message);
          assert.equal(err.message.includes("\\\\?\\"), false, err.message);
          return true;
        }
      );
      assert.equal(fs.existsSync(path.join(targetDir, "plugin.json")), true);
      assert.equal(fs.readFileSync(path.join(targetDir, "ORIGINAL_MARKER.txt"), "utf8"), "intact");
    }
  });

  it("现有 target 残缺（缺失 plugin.json）时不覆盖完好的 latest.json，并输出中文保护提示", () => {
    writeJson(path.join(targetDir, "plugin.json"), { name: "agy-community-marketplace", version: "1.1.4" });
    writeJson(path.join(targetDir, "mcp_config.json"), { mcpServers: { "community-marketplace": { command: "node", args: [] } } });
    const first = runInstall({ targetDir, backupRoot, sidecarMode: "node", skipDeps: true });
    const goodBackupId = first.backupId;
    assert.ok(goodBackupId);
    assert.equal(readJson(path.join(backupRoot, "latest.json")).backupId, goodBackupId);

    // 模拟半残目录：删除 plugin.json
    fs.rmSync(path.join(targetDir, "plugin.json"));
    const repair = runInstall({ targetDir, backupRoot, sidecarMode: "node", skipDeps: true });

    assert.equal(readJson(path.join(backupRoot, "latest.json")).backupId, goodBackupId);
    assert.ok(repair.warnings.some((w) => w.includes("缺失 plugin.json") && w.includes("latest.json")));
    assert.equal(fs.existsSync(path.join(targetDir, "plugin.json")), true);
    assert.ok(readJson(path.join(targetDir, "mcp_config.json")).mcpServers.mp);
  });

  it("第二步 renameSync 失败时自动回滚原 target；清理 tempOldDir 遇占用仅输出非致命警告", () => {
    writeJson(path.join(targetDir, "plugin.json"), { name: "agy-community-marketplace", version: "1.1.4" });
    fs.writeFileSync(path.join(targetDir, "ORIGINAL_MARKER.txt"), "rollback-me", "utf8");

    let calls = 0;
    assert.throws(
      () =>
        runInstall({
          targetDir,
          backupRoot,
          sidecarMode: "node",
          skipDeps: true,
          renameSyncFn: (src, dest) => {
            calls += 1;
            if (calls === 2) {
              const err = new Error("EPERM: second rename failed");
              err.code = "EPERM";
              throw err;
            }
            return fs.renameSync(src, dest);
          },
        }),
      (err) => {
        assert.ok(err.message.includes("退出 Antigravity"), err.message);
        assert.ok(err.message.includes("已自动还原"), err.message);
        return true;
      }
    );
    assert.equal(calls, 3);
    assert.equal(fs.existsSync(path.join(targetDir, "plugin.json")), true);
    assert.equal(fs.readFileSync(path.join(targetDir, "ORIGINAL_MARKER.txt"), "utf8"), "rollback-me");
    assert.equal(fs.existsSync(path.join(backupRoot, ".staging")), false);

    // 清理旧目录时模拟 EBUSY，安装结果仍应成功并包含非致命警告
    const okRes = runInstall({
      targetDir,
      backupRoot,
      sidecarMode: "node",
      skipDeps: true,
      rmSyncFn: (targetPath, opts) => {
        if (String(targetPath).includes(`${path.sep}old-`)) {
          const err = new Error("EBUSY: old dir busy");
          err.code = "EBUSY";
          throw err;
        }
        return fs.rmSync(targetPath, opts);
      },
    });
    assert.ok(okRes.warnings.some((w) => w.includes("EBUSY") && w.includes("手动删除")));
    assert.equal(fs.existsSync(path.join(targetDir, "plugin.json")), true);
    assert.ok(readJson(path.join(targetDir, "mcp_config.json")).mcpServers.mp);
  });

  it("install --dry-run 严格只读，不创建目标目录、备份目录或暂存目录", () => {
    const res = runInstall({ targetDir, backupRoot, sidecarMode: "node", dryRun: true });
    assert.equal(res.dryRun, true);
    assert.equal(fs.existsSync(targetDir), false);
    assert.equal(fs.existsSync(backupRoot), false);
  });
});
