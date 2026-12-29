import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { queryMcpServerTools } from "../scripts/check-compat.mjs";
import {
  buildSidecarConfig,
  detectAntigravityExecutable,
  detectSidecarRegisterLoader,
  encodeLoaderImportArg,
  hasNonAsciiOrSpace,
  needsElectronSidecarFallback,
} from "../scripts/lib/windows-sidecar.mjs";
import { createSidecarApp } from "../sidecars/marketplace/server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

describe("windows-sidecar 回退工具单元测试", () => {
  it("正确识别非 ASCII 与空白字符路径", () => {
    assert.equal(hasNonAsciiOrSpace("C:\\Users\\张三"), true);
    assert.equal(hasNonAsciiOrSpace("C:\\Users\\Test User"), true);
    assert.equal(hasNonAsciiOrSpace("C:\\Users\\alice"), false);
    assert.equal(hasNonAsciiOrSpace("/home/alice"), false);
    assert.equal(hasNonAsciiOrSpace(""), false);
  });

  it("按平台与模式决定是否启用 Electron-as-Node 回退", () => {
    assert.equal(
      needsElectronSidecarFallback({ platform: "win32", homeDir: "C:\\Users\\张三", mode: "auto" }),
      true
    );
    assert.equal(
      needsElectronSidecarFallback({ platform: "win32", homeDir: "C:\\Users\\Test User", mode: "auto" }),
      true
    );
    assert.equal(
      needsElectronSidecarFallback({ platform: "win32", homeDir: "C:\\Users\\alice", mode: "auto" }),
      false
    );
    assert.equal(
      needsElectronSidecarFallback({ platform: "linux", homeDir: "/home/张三", mode: "auto" }),
      false
    );
    assert.equal(
      needsElectronSidecarFallback({ platform: "linux", homeDir: "/home/alice", mode: "electron" }),
      true
    );
    assert.equal(
      needsElectronSidecarFallback({ platform: "win32", homeDir: "C:\\Users\\张三", mode: "node" }),
      false
    );
  });

  it("正确编码中文和空格路径为 file:// URI --import 参数", () => {
    const encodedCn = encodeLoaderImportArg(
      "C:\\Users\\张三\\.gemini\\antigravity\\lib\\node_modules\\sidecar_sdk\\register_loader.js"
    );
    assert.equal(
      encodedCn,
      "--import=file:///C:/Users/%E5%BC%A0%E4%B8%89/.gemini/antigravity/lib/node_modules/sidecar_sdk/register_loader.js"
    );

    const encodedSpace = encodeLoaderImportArg(
      "C:\\Users\\Test User\\.gemini\\config\\node_modules\\sidecar_sdk\\register_loader.js"
    );
    assert.equal(
      encodedSpace,
      "--import=file:///C:/Users/Test%20User/.gemini/config/node_modules/sidecar_sdk/register_loader.js"
    );
  });

  it("缺失 Antigravity.exe 时优雅降级回 node 并输出中文告警", () => {
    const base = {
      command: "node",
      args: ["server.mjs"],
      env: { ELECTRON_RUN_AS_NODE: "1" },
      restart_policy: "always",
    };
    const res = buildSidecarConfig(base, {
      platform: "win32",
      homeDir: "C:\\Users\\张三",
      mode: "auto",
      existsSyncFn: () => false,
    });
    assert.equal(res.modeApplied, "node");
    assert.equal(res.config.command, "node");
    assert.deepEqual(res.config.args, ["server.mjs"]);
    assert.equal(res.config.env, undefined);
    assert.ok(res.warnings.length > 0);
    assert.match(res.warnings[0], /优雅|降级/);
  });
});

describe("MCP 64 字符上限与 visibility 端到端协议测试", () => {
  it("initialize + tools/list 返回全部 11 个工具，全限定名 <= 64 且变更工具严格 app-only", async () => {
    const pluginJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "plugin.json"), "utf8"));
    const mcpConfig = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "mcp_config.json"), "utf8"));
    const [serverKey] = Object.keys(mcpConfig.mcpServers);
    assert.equal(serverKey, "mp");

    const { tools } = await queryMcpServerTools(ROOT_DIR);
    assert.equal(tools.length, 11);

    for (const tool of tools) {
      const fqName = `mcp_${pluginJson.name}_${serverKey}_${tool.name}`;
      assert.match(fqName, /^[a-zA-Z0-9_-]{1,64}$/);
      assert.ok(fqName.length <= 64, `${fqName} 长度 ${fqName.length} 超过 64`);
      if (tool.name === "open_marketplace") {
        assert.deepEqual(tool._meta?.ui?.visibility, ["model", "app"]);
      } else {
        assert.deepEqual(tool._meta?.ui?.visibility, ["app"]);
      }
    }
  });
});

describe("Sidecar standalone 启动与 Windows Electron-as-Node 回归冒烟测试", () => {
  it("createSidecarApp standalone 随机端口正常提供 /api/health 与 /", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-mp-cn-sidecar-"));
    const app = await createSidecarApp({ dataDir: tempDir, port: 0, sdkModule: null });
    try {
      const { mode, port } = await app.start();
      assert.equal(mode, "standalone");
      assert.ok(port > 0);

      const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(healthRes.status, 200);
      const healthJson = await healthRes.json();
      assert.equal(healthJson.status, "ok");

      const pageRes = await fetch(`http://127.0.0.1:${port}/`);
      assert.equal(pageRes.status, 200);
      const html = await pageRes.text();
      assert.match(html, /\/preload\.js/);
    } finally {
      await app.stop();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("Windows 真机 Electron-as-Node 回退启动回归测试（无 Antigravity 时自动跳过）", async (t) => {
    if (process.platform !== "win32") {
      t.skip("非 Windows 环境跳过真机 Electron-as-Node 冒烟测试");
      return;
    }
    const exePath = detectAntigravityExecutable();
    const loaderPath = detectSidecarRegisterLoader();
    if (!exePath || !loaderPath) {
      t.skip("本机未检测到 Antigravity.exe 或 register_loader.js，跳过真机测试");
      return;
    }

    const baseSidecar = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, "sidecars", "marketplace", "sidecar.json"), "utf8")
    );
    const built = buildSidecarConfig(baseSidecar, {
      mode: "electron",
      antigravityExeOverride: exePath,
      registerLoaderOverride: loaderPath,
    });
    assert.equal(built.modeApplied, "electron");

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-mp-cn-electron-"));
    const sidecarCwd = path.join(ROOT_DIR, "sidecars", "marketplace");

    const child = spawn(
      built.config.command,
      [...built.config.args, "--data-dir", tempDir],
      {
        cwd: sidecarCwd,
        env: {
          ...process.env,
          ...built.config.env,
          ANTIGRAVITY_SIDECAR_WEB_PORT: "0",
        },
        stdio: ["ignore", "pipe", "pipe"],
      }
    );

    let stdout = "";
    let stderr = "";
    try {
      const boundPort = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Electron-as-Node sidecar 启动超时。stdout=${stdout}, stderr=${stderr}`));
        }, 15000);
        child.stdout.on("data", (chunk) => {
          stdout += chunk.toString("utf8");
          const match = stdout.match(/127\.0\.0\.1:(\d+)/);
          if (match) {
            clearTimeout(timer);
            resolve(Number(match[1]));
          }
        });
        child.stderr.on("data", (chunk) => {
          stderr += chunk.toString("utf8");
        });
        child.on("error", (err) => {
          clearTimeout(timer);
          reject(err);
        });
        child.on("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`Electron-as-Node sidecar 提前退出 (code=${code})。stderr=${stderr}`));
        });
      });

      assert.equal(stderr.includes("'t' is not recognized"), false);
      const res = await fetch(`http://127.0.0.1:${boundPort}/api/health`);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.status, "ok");
    } finally {
      await new Promise((resolve) => {
        if (child.exitCode !== null || child.killed) {
          resolve();
          return;
        }
        child.once("exit", () => resolve());
        child.kill();
        setTimeout(() => resolve(), 3000).unref();
      });
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
