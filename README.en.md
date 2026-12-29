# Antigravity Community Marketplace (Simplified Chinese & Compatibility Fork)

> **Disclaimer:** This is an independent Simplified Chinese localization and compatibility fork of [`Domush/antigravity-community-marketplace`](https://github.com/Domush/antigravity-community-marketplace) (MIT License, pinned baseline `v1.1.4` / `55eca48c39ca074ded4a26590e1618b2f3f62a0f`). It is **not** affiliated with or endorsed by Google. All credit for the original architecture and signed registry goes to Phillip Webber / Domush / [Everything Antigravity](https://www.youtube.com/@EverythingAntigravity).

For full Chinese documentation, see [README.md](README.md).

> **Current Stage:** This repository is currently at the **M1 + M2 compatibility baseline** (`package.json` / `plugin.json` pinned to upstream `1.1.4`, sidebar UI remains English for now). The first full Simplified Chinese release (planned version `v1.1.4-cn.1`) will follow M3 UI i18n extraction.

## What This Fork Fixes (M1 + M2)

1. **MCP Tool Name 64-Character Limit (`patches/001-mcp-short-server-key.md`)**
   - Antigravity enforces `^[a-zA-Z0-9_-]{1,64}$` on `mcp_<pluginName>_<serverKey>_<toolName>`.
   - Shortens `mcp_config.json` server key from `community-marketplace` to `mp`, bringing all 11 tools from 66–77 chars down to **47–58 chars**.
2. **Windows Non-ASCII / Space Username Sidecar Fallback (`patches/002-windows-sidecar-fallback.md`)**
   - Keeps the repository's `sidecars/marketplace/sidecar.json` clean (`"command": "node"`).
   - At install/fix time on Windows paths containing non-ASCII or whitespace characters, automatically rewrites the installed `sidecar.json` to use `Antigravity.exe` with `ELECTRON_RUN_AS_NODE=1` and a properly URI-encoded `--import=file:///.../sidecar_sdk/register_loader.js`.
3. **In-Place Installer, Automatic External Backup, Rollback & Read-Only Doctor (`scripts/install.mjs`)**
   - Backs up existing installs outside `plugins/` (`~/.gemini/config/plugin-backups/agy-community-marketplace/`) before modifying anything.
   - Provides `install`, `fix`, `rollback`, `uninstall`, and read-only `doctor`.
4. **Automated Compatibility & Security Gates (`scripts/check-compat.mjs`)**
   - Verifies UTF-8 (no BOM), no personal paths in manifests, syntax (`node --check`), live stdio `tools/list` `<= 64` chars, all five upstream security invariants (Ed25519, `contentTreeSha256` + symlink/zip-slip defense, `denylist`, strict `visibility: ["app"]`, UI bundle), and Windows fallback URI encoding.

## Quick Commands

```bash
npm ci && npm run build:ui
npm run install:plugin   # In-place install with automatic backup
node scripts/install.mjs fix
npm run doctor           # Read-only diagnostics
npm run rollback:plugin  # Restore previous snapshot
npm run verify           # check:compat + full test suite
```

## License

[MIT](LICENSE) — preserving upstream copyright (`Copyright (c) 2026 Phillip Webber`).
