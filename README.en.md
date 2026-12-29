# Antigravity Community Marketplace (Simplified Chinese & Compatibility Fork)

> **Disclaimer:** This is an independent Simplified Chinese localization and compatibility fork of [`Domush/antigravity-community-marketplace`](https://github.com/Domush/antigravity-community-marketplace) (MIT License, pinned upstream baseline `v1.1.5` / commit `e60f5627305e56be24f8395817c602e389e1b0d0`). It is **not** affiliated with or endorsed by Google. All credit for the original architecture and signed registry goes to Phillip Webber / Domush / [Everything Antigravity](https://www.youtube.com/@EverythingAntigravity).

For full Chinese documentation, see [README.md](README.md) · Upstream tracking & patches: [UPSTREAM.md](UPSTREAM.md) · Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) · Changelog: [CHANGELOG.md](CHANGELOG.md).

> **Current Status:** The latest Simplified Chinese release is **`v1.1.5-cn.2`** (synced with upstream `v1.1.5`, adding atomic staging installer hardening, localized host titles, drawer language toggle, and release-notes heading mapping). Manifest files (`package.json`, `plugin.json`, `package-lock.json`) remain pinned to upstream `1.1.5` to preserve version consistency tests; Chinese releases follow `<upstream>-cn.<revision>`.

## Highlights

1. **64-Character MCP Tool Limit & Windows Non-ASCII/Space Sidecar Fix**
   - Shortens `mcp_config.json` server key from `community-marketplace` to `mp`, bringing all 11 fully qualified tool names from 66–77 chars down to **47–58 chars** (within `^[a-zA-Z0-9_-]{1,64}$`).
   - Automatically detects Windows user/plugin paths containing non-ASCII characters or spaces at install/fix time and rewrites the installed `sidecar.json` to use `Antigravity.exe` with `ELECTRON_RUN_AS_NODE=1` and a URI-encoded `--import=file:///.../sidecar_sdk/register_loader.js`, avoiding `"command": "node"` crashes (`'t' is not recognized`).
2. **Full Simplified Chinese UI & Bilingual Search**
   - Maintains external dictionaries (`i18n/zh-CN.json`, `i18n/en-US.json` with 335 symmetric leaf keys, `i18n/glossary.json` with 19 core terms, and `i18n/search-aliases.json`).
   - Adds a header language toggle (`zh-CN` / `en-US`, persisted via `localStorage` with `?lang=` allowlist) and bilingual search across categories, keywords, risk tiers, capability labels, and plugin aliases (strict word-boundary matching for short ASCII terms).
   - Preserves original English plugin names, descriptions, and security audit code evidence to avoid translation distortion.
3. **Zero Security Downgrade + External Backup & One-Click Rollback**
   - Preserves all five upstream security invariants: Ed25519 signature verification & rollback protection, pinned commit SHA + `contentTreeSha256` + symlink/zip-slip defense, live `denylist` enforcement, strict `visibility: ["app"]` LLM isolation, and AST/Hook/prompt-injection audit evidence.
   - Backs up existing installs outside `plugins/` (`~/.gemini/config/plugin-backups/agy-community-marketplace/`) before modifying anything, with `rollback` and strictly read-only `npm run doctor`.

## Screenshots (Reserved)

Screenshot slots are reserved under `docs/assets/` (no placeholder broken image links are committed):

| Reserved Path | Recommended Capture |
| :--- | :--- |
| `docs/assets/sidebar-zh-cn.png` | Simplified Chinese sidebar home view (header, language toggle, Recommended sort, risk badges) |
| `docs/assets/bilingual-search.png` | Bilingual search matching English plugin names via Chinese keywords |
| `docs/assets/security-audit-drawer-zh.png` | Security audit drawer with localized explanations and preserved English GitHub evidence links |

## Quick Install & Maintenance

### Option A (Recommended): Zero-Build Release Archive

Download `agy-community-marketplace-v1.1.5-cn.2.zip` and its `.sha256` checksum from GitHub Releases. The archive includes a pre-built `ui/dist/marketplace.html` (no `vite` build step required) and **excludes `node_modules/`**, so **do not copy the extracted folder directly into `plugins/`**. Before upgrading (especially on Windows), fully quit Antigravity (including the system tray and background Sidecar processes); the installer stages updates outside `plugins/` on the same volume and swaps atomically to avoid partial installs. Verify, extract, and run the installer from inside the extracted folder (it backs up any existing install outside `plugins/`, applies compatibility patches, and automatically runs `npm ci --omit=dev` in the target directory when `node_modules/` is missing or `package-lock.json` changed):

```bash
npm run install:plugin
# or: node scripts/install.mjs install
```

### Option B: Build from Source

```bash
npm ci
npm run build:ui
npm run install:plugin
```

### Diagnostics, Repair, Rollback & Uninstall

```bash
npm run doctor                       # Strictly read-only diagnostics
node scripts/install.mjs fix         # Repair installed mcp_config.json & sidecar.json (with backup)
npm run rollback:plugin              # Restore previous snapshot outside plugins/
node scripts/install.mjs uninstall   # Remove plugin directory while preserving backups
```

> **Important (`mp_self_update` Notice):** Because this fork installs in-place to `~/.gemini/config/plugins/agy-community-marketplace/`, avoid clicking the upstream **Update Now (`mp_self_update`)** banner inside the sidebar, which would overwrite the `mp` short server key, Windows Sidecar fix, and Chinese UI. If overwritten accidentally, run `node scripts/install.mjs fix` (config patch) or `npm run install:plugin` (full Chinese build & patches) to restore.

## Development & Verification Commands

All commands match `package.json` `scripts`:

```bash
npm start                # Start MCP server (node server/index.mjs)
npm run build:ui         # Build single-file UI bundle ui/dist/marketplace.html
npm run check:compat     # Run 5 compatibility & security gates
npm run check:i18n       # Run 5 i18n dictionary, glossary & anti-hardcode gates
npm run sync:check -- <ref>  # Read-only diff against UPSTREAM.md baseline commit
npm run test:cn          # Run fork-specific regression tests (tests/cn-*.test.mjs)
npm test                 # Run full upstream + fork test suite
npm run verify           # check:compat && check:i18n && test
npm run doctor           # Read-only diagnostics
npm run install:plugin   # In-place install with automatic external backup
npm run rollback:plugin  # Restore previous backup snapshot
```

## Known Limitations

- External community plugin names, descriptions, READMEs, and raw security audit code snippets remain primarily in English to preserve search accuracy and verifiable audit evidence.

## License

[MIT](LICENSE) — preserving upstream copyright (`Copyright (c) 2026 Phillip Webber`).
