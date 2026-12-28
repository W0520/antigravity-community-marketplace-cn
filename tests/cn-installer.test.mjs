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
});
