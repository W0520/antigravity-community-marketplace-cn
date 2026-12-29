import {
  capDescription,
  capLabel,
  esc,
  formatFindingSnippet,
  getInstallActionMeta,
  getPluginSlug,
  inferFindingCapability,
  isSafeHttpUrl,
  REGISTRY_ISSUE_REPO,
  severityDescription,
  severityLabel,
} from "./helpers.js";
import { getLocale, t } from "./i18n.js";
import { renderMarkdown } from "./markdown.js";

function scopeLowerLabel(scope) {
  return scope === "global" ? t("scope.globalLower") : t("scope.projectLower");
}

function scopeDisplayLabel(scope) {
  return scope === "global" ? t("scope.global") : t("scope.project");
}

/** Build the prominent amber pending-restart notice when updates are staged. */
export function buildStagedUpdateNotice(stagedUpdates = []) {
  if (!Array.isArray(stagedUpdates) || stagedUpdates.length === 0) return "";
  return `
    <section class="mp-panel mp-panel-warning" role="status">
      <h3>${esc(t("drawer.stagedNoticeTitle"))}</h3>
      <div style="font-size:12px">
        ${stagedUpdates
          .map(
            (u) =>
              `${esc(t("drawer.stagedNoticeItemPrefix"))}<code>v${esc(u.version)}</code>${esc(t("drawer.stagedNoticeItemSuffix", { scope: scopeLowerLabel(u.scope) }))}`
          )
          .join("<br />")}
      </div>
    </section>
  `;
}

/** Build warning when attempting or viewing a global install while already installed in project scope. */
export function buildProjectInstalledWarning({ installs = [], pending = null } = {}) {
  const globalInst = installs.find((i) => i.scope === "global") || null;
  const projectInst = installs.find((i) => i.scope === "project") || null;
  if (!projectInst || globalInst) return "";
  if (pending && !(pending.type === "install" && pending.scope === "global")) return "";
  return `
    <section class="mp-panel mp-panel-warning" role="alert">
      <h3>${esc(t("drawer.projectInstalledTitle"))}</h3>
      <div style="font-size:12px">
        ${esc(t("drawer.projectInstalledBodyPrefix"))}<code>${esc(projectInst.slug)}</code>${esc(t("drawer.projectInstalledBodySuffix"))}
      </div>
    </section>
  `;
}

function resolveDrawerMeta(summary, detail) {
  const release = detail?.release || summary?.release || {};
  const repoUrl =
    detail?.repoUrl ||
    summary?.repoUrl ||
    (typeof summary?.id === "string" && summary.id.includes("/")
      ? `https://github.com/${summary.id}`
      : "");
  const npm = detail?.npm || summary?.npm || null;
  return { release, repoUrl, npm };
}

/**
 * Translate structured CHANGELOG section headings in zh-CN only via exact allowlist.
 * Keeps all other headings, body text, links, and code snippets untouched.
 */
export function translateReleaseNotesHeading(rawText) {
  if (getLocale() !== "zh-CN") return null;
  const normalized = String(rawText || "")
    .trim()
    .replace(/[:：]\s*$/, "")
    .trim()
    .toLowerCase();
  switch (normalized) {
    case "added":
      return t("drawer.releaseNotesSections.added");
    case "improved":
      return t("drawer.releaseNotesSections.improved");
    case "fixed":
      return t("drawer.releaseNotesSections.fixed");
    case "changed":
      return t("drawer.releaseNotesSections.changed");
    case "removed":
      return t("drawer.releaseNotesSections.removed");
    case "deprecated":
      return t("drawer.releaseNotesSections.deprecated");
    case "security":
      return t("drawer.releaseNotesSections.security");
    case "breaking":
    case "breaking changes":
      return t("drawer.releaseNotesSections.breaking");
    default:
      return null;
  }
}

function buildReleaseNotesPanel(summary, detail, installedVersion = "", { alwaysShow = false } = {}) {
  const { release, repoUrl } = resolveDrawerMeta(summary, detail);
  const mdOpts = {
    linkMode: "button",
    repoUrl,
    sha: release.sha || "",
    headingTranslator: translateReleaseNotesHeading,
  };
  const notesMarkdown = detail?.releaseNotesSinceInstalled || detail?.latestReleaseNotes || "";
  const releaseNotesHtml = notesMarkdown ? renderMarkdown(notesMarkdown, mdOpts) : "";
  if (!releaseNotesHtml && !alwaysShow) return "";

  const versions = Array.isArray(detail?.releaseNotesVersions) ? detail.releaseNotesVersions : [];
  const heading =
    versions.length > 1 && installedVersion
      ? t("drawer.releaseNotesMultiSince", { count: versions.length, version: installedVersion })
      : versions.length > 1
        ? t("drawer.releaseNotesMulti", { count: versions.length })
        : t("drawer.releaseNotesSingle", { ref: release.ref || `v${summary.version}` });

  return `
    <section class="mp-panel">
      <h3>${esc(heading)}</h3>
      ${releaseNotesHtml || `<p class="mp-muted" style="margin:0">${esc(t("drawer.noReleaseNotes"))}</p>`}
    </section>
  `;
}

/** Build the Security Audit & Update Review body blocks for the detail drawer. */
export function buildAuditBlocks({
  summary,
  detail,
  collisions,
  preflight,
  findings,
  targetCaps,
  targetInstall,
  diff,
  pending,
  isAhead,
  isUpdate,
}) {
  const blocks = [];

  // 0a. Local-ahead downgrade warning when installed version is newer than registry release
  if (isAhead && targetInstall) {
    blocks.push(`
      <section class="mp-panel mp-panel-danger">
        <h3>${esc(t("drawer.downgradeWarningTitle"))}</h3>
        <div style="font-size:12px">
          ${esc(t("drawer.downgradeWarningBodyPart1"))}<code>v${esc(targetInstall.version)}</code>${esc(t("drawer.downgradeWarningBodyPart2"))}<code>v${esc(summary.version)}</code>${esc(t("drawer.downgradeWarningBodyPart3"))}<code>v${esc(summary.version)}</code>${esc(t("drawer.downgradeWarningBodyPart4"))}
        </div>
      </section>
    `);
  }

  // 0b. Release notes for the target update so reviewers see what changed alongside the permission diff
  if (isUpdate || pending?.type === "update") {
    blocks.push(
      buildReleaseNotesPanel(summary, detail, targetInstall?.version || "", { alwaysShow: true })
    );
  }

  // 0c. Folder migration notice when renaming a legacy folder or linking an unmatched local plugin
  if (pending?.replaceSlug) {
    const canonicalSlug = getPluginSlug(summary);
    const migrating = pending.replaceSlug !== canonicalSlug;
    if (pending.type === "adopt") {
      blocks.push(`
        <section class="mp-panel mp-panel-danger">
          <h3>${esc(t("drawer.linkReplaceTitle"))}</h3>
          <div style="font-size:12px">
            ${
              migrating
                ? `${esc(t("drawer.migrateWordFolder"))}<code>${esc(pending.replaceSlug)}</code>${esc(t("drawer.migrateWordTo"))}<code>${esc(canonicalSlug)}</code>.`
                : `${esc(t("drawer.replaceWordExisting"))}<code>${esc(pending.replaceSlug)}</code>${esc(t("drawer.replaceWordWith"))}`
            }
            ${esc(t("drawer.migrateOverwritePrefix"))}<code>${esc(pending.replaceSlug)}</code>${esc(t("drawer.migrateOverwriteSuffix"))}
          </div>
        </section>
      `);
    } else if (migrating) {
      blocks.push(`
        <section class="mp-panel">
          <h3>${esc(t("drawer.folderMigrationTitle"))}</h3>
          <div style="font-size:12px">
            ${esc(t("drawer.migrateWordFolder"))}<code>${esc(pending.replaceSlug)}</code>${esc(t("drawer.migrateWordTo"))}<code>${esc(canonicalSlug)}</code>${esc(t("drawer.migrateUpdateSuffix"))}
          </div>
        </section>
      `);
    }
  }

  // 1. Permission Escalation Diff (on updates/downgrades) or Granted Capabilities (on fresh install)
  if (diff) {
    const diffHeading = isAhead
      ? `${esc(t("drawer.permissionDiffDowngradePrefix"))} v${esc(targetInstall.version)} &rarr; v${esc(summary.version)} ${esc(t("drawer.permissionDiffDowngradeSuffix"))}`
      : `${esc(t("drawer.permissionDiffPrefix"))} v${esc(targetInstall.version)} &rarr; v${esc(summary.version)}`;
    const baselineNote =
      targetInstall?.manual && (!Array.isArray(targetInstall.capabilities) || targetInstall.capabilities.length === 0)
        ? `<div class="mp-muted" style="font-size:11px">${esc(t("drawer.permissionDiffManualBaseline", { version: summary.version }))}</div>`
        : "";
    blocks.push(`
      <section class="mp-panel ${diff.hasEscalation || isAhead ? "mp-panel-danger" : ""}">
        <h3>
          ${diffHeading}${diff.hasEscalation ? ` ${esc(t("drawer.permissionDiffEscalation"))}` : ""}
        </h3>
        ${baselineNote}
        <ul class="mp-diff-list">
          ${diff.added.map((c) => `<li class="mp-diff-added" title="${esc(capDescription(c))}">+ ${esc(capLabel(c))} (${esc(c)})</li>`).join("")}
          ${diff.removed.map((c) => `<li class="mp-diff-removed" title="${esc(capDescription(c))}">- ${esc(capLabel(c))} (${esc(c)})</li>`).join("")}
          ${
            diff.added.length === 0 && diff.removed.length === 0
              ? `<li class="mp-muted">${esc(t("drawer.permissionDiffNone"))}</li>`
              : ""
          }
        </ul>
      </section>
    `);
  } else {
    const { release, npm } = resolveDrawerMeta(summary, detail);
    blocks.push(`
      <section class="mp-panel">
        <h3>${esc(t("drawer.capabilitiesTitle"))}</h3>
        <div class="mp-pill-row">
          ${targetCaps.map((c) => `<span class="mp-badge" title="${esc(capDescription(c))}">${esc(capLabel(c))}</span>`).join("")}
        </div>
        <div class="mp-muted" style="font-size:11px">
          ${esc(t("drawer.pinnedCommit"))} <code>${esc((release.sha || "").slice(0, 12))}</code> &middot;
          ${esc(t("drawer.treeSha"))} <code>${esc((release.contentTreeSha256 || "").slice(0, 12))}...</code>
          ${npm?.pkg ? ` &middot; npm: <code>${esc(npm.pkg)}</code> (${esc(t("drawer.npmWeekly", { count: npm.weeklyDownloads ?? 0 }))})` : ""}
        </div>
      </section>
    `);
  }

  // 1b. OS & Runtime Pre-Flight Checks (keep backend technical warning messages verbatim)
  if (preflight?.warnings?.length > 0) {
    blocks.push(`
      <section class="mp-panel ${preflight.hasBlockers ? "mp-panel-danger" : ""}">
        <h3>${esc(t("drawer.preflightTitle", { platform: preflight.platform, arch: preflight.arch }))}</h3>
        ${preflight.warnings
          .map(
            (w) => `
              <div class="mp-finding">
                <div>
                  <span class="mp-badge mp-risk-${w.severity === "error" ? "high" : w.severity === "warning" ? "elevated" : "low"}">${esc(severityLabel(w.severity))}</span>
                  <strong>${esc(w.message)}</strong>
                </div>
                ${w.hint ? `<div class="mp-muted" style="font-size:11px">${esc(w.hint)}</div>` : ""}
              </div>
            `
          )
          .join("")}
      </section>
    `);
  }

  // 2. Live Collisions & Required Credentials
  if (collisions.length > 0) {
    blocks.push(`
      <section class="mp-panel mp-panel-danger">
        <h3>${esc(t("drawer.collisionsTitle"))}</h3>
        <ul class="mp-diff-list">
          ${collisions.map((c) => `<li>${esc(c)}</li>`).join("")}
        </ul>
      </section>
    `);
  }

  const envVars = detail?.credentials?.envVars || [];
  const oauth = detail?.credentials?.oauthProviders || [];
  if (envVars.length > 0 || oauth.length > 0) {
    blocks.push(`
      <section class="mp-panel">
        <h3>${esc(t("drawer.credentialsTitle"))}</h3>
        <ul class="mp-diff-list">
          ${envVars.map((e) => `<li><code>${esc(e.name)}</code> ${esc(e.required ? t("drawer.credRequired") : t("drawer.credOptional"))} &mdash; ${esc(e.description)}</li>`).join("")}
          ${oauth.map((o) => `<li>${esc(t("drawer.oauthProvider"))} <strong>${esc(o)}</strong></li>`).join("")}
        </ul>
      </section>
    `);
  }

  // 3. Clickable Line-Level Security Findings (preserve original GitHub URLs, rule IDs, messages, and code snippets)
  blocks.push(`
    <section class="mp-panel">
      <h3>${esc(t("drawer.findingsTitle", { count: findings.length }))}</h3>
      ${
        findings.length === 0
          ? `<p class="mp-muted" style="margin:0">${esc(t("drawer.noFindings"))}</p>`
          : findings
              .map((f) => {
                const riskClass =
                  f.severity === "critical" || f.severity === "high"
                    ? "high"
                    : f.severity === "medium"
                      ? "elevated"
                      : "low";
                const findingCap = inferFindingCapability(f);
                const snippet = formatFindingSnippet(f.snippet);
                const hasBlobUrl = isSafeHttpUrl(f.githubBlobUrl);
                return `
                  <div class="mp-finding">
                    <div class="mp-finding-head">
                      <span class="mp-finding-badges">
                        <span class="mp-badge mp-risk-${esc(riskClass)}" title="${esc(severityDescription(f.severity))}">
                          ${esc(severityLabel(f.severity))}
                        </span>
                        ${
                          findingCap
                            ? `<span class="mp-badge" title="${esc(capDescription(findingCap))}">${esc(capLabel(findingCap))}</span>`
                            : ""
                        }
                        <strong>${esc(f.id)}</strong>
                        <span class="mp-muted" title="${esc(t("drawer.layerTitle", { layer: f.layer }))}">(${esc(f.layer)})</span>
                      </span>
                      <button
                        type="button"
                        class="mp-btn"
                        data-open-url="${esc(f.githubBlobUrl || "")}"
                        title="${esc(hasBlobUrl ? t("drawer.inspectLineTitle", { file: f.file, line: f.line }) : t("drawer.inspectLineUnavailable"))}"
                        ${hasBlobUrl ? "" : "disabled"}
                      >
                        ${esc(t("drawer.inspectLine"))} &nearr;
                      </button>
                    </div>
                    <div>${esc(f.message)}</div>
                    ${
                      findingCap
                        ? `<div class="mp-muted mp-finding-cap-note">${esc(capDescription(findingCap))}</div>`
                        : ""
                    }
                    <div class="mp-muted" style="font-size:11px">${esc(f.file)}:${esc(f.line)}</div>
                    ${
                      snippet
                        ? `<pre class="mp-code">${esc(snippet)}</pre>`
                        : `<div class="mp-muted mp-finding-fallback">${esc(t("drawer.findingFallback"))}</div>`
                    }
                  </div>
                `;
              })
              .join("")
      }
    </section>
  `);

  return blocks.join("");
}

/** Build the README & Release Notes tab HTML for the detail drawer. */
export function buildOverviewHtml(summary, detail, installedVersion = "") {
  const { release, repoUrl } = resolveDrawerMeta(summary, detail);
  const reportUrl =
    `${REGISTRY_ISSUE_REPO}/issues/new?title=${encodeURIComponent(`Report plugin: ${summary.id}`)}` +
    `&body=${encodeURIComponent(`Plugin: ${summary.id}\nSHA: ${release.sha || ""}\nReason:\n`)}`;
  const mdOpts = {
    linkMode: "button",
    repoUrl,
    sha: release.sha || "",
  };
  const releaseNotesPanel = buildReleaseNotesPanel(summary, detail, installedVersion, {
    alwaysShow: false,
  });
  const readmeHtml = detail?.readmeMarkdown
    ? renderMarkdown(detail.readmeMarkdown, mdOpts)
    : "";

  return `
    ${releaseNotesPanel}
    <section class="mp-panel">
      <h3>${esc(t("drawer.readmeTitle"))}</h3>
      ${readmeHtml || `<p class="mp-muted" style="margin:0">${esc(t("drawer.noReadme"))}</p>`}
    </section>
    <div class="mp-btn-group">
      <button type="button" class="mp-btn" data-open-url="${esc(repoUrl)}" title="${esc(t("drawer.openGithubRepoTitle"))}">${esc(t("drawer.openGithubRepo"))} &nearr;</button>
      <button type="button" class="mp-btn mp-btn-danger" data-open-url="${esc(reportUrl)}" title="${esc(t("drawer.reportPluginTitle"))}">${esc(t("drawer.reportPlugin"))} &nearr;</button>
    </div>
  `;
}

/** Build install/update/uninstall footer controls for the detail drawer. */
export function buildDrawerFooterHtml({
  summary,
  installs = [],
  pending = null,
  pendingUpdates = [],
  isAhead = false,
  isBusy = false,
}) {
  const globalInst = installs.find((i) => i.scope === "global") || null;
  const projectInst = installs.find((i) => i.scope === "project") || null;
  const hasStagedFor = (scope) =>
    Array.isArray(pendingUpdates) && pendingUpdates.some((u) => u.scope === scope);

  if (pending) {
    const pScopeLower = scopeLowerLabel(pending.scope);
    if (pending.type === "update" && hasStagedFor(pending.scope)) {
      return `<button type="button" class="mp-btn" disabled title="${esc(t("drawer.footerPendingRestartTitle"))}">${esc(t("drawer.footerPendingRestart", { scope: pScopeLower }))}</button>`;
    }
    if (pending.type === "install" && pending.scope === "global" && projectInst && !globalInst) {
      return `<div class="mp-btn-group">
        <button type="button" class="mp-btn mp-btn-danger" data-drawer-uninstall="${esc(projectInst.slug)}" data-scope="project" title="${esc(t("drawer.footerUninstallProjectFirstTitle"))}" ${isBusy ? "disabled" : ""}>
          ${esc(isBusy ? t("actions.working") : t("actions.uninstallScope", { scope: t("scope.project") }))}
        </button>
        <button type="button" class="mp-btn mp-btn-primary" disabled title="${esc(t("drawer.footerUninstallBlockedGlobalTitle"))}">
          ${esc(t("actions.installGlobal"))}
        </button>
      </div>`;
    }
    const confirmLabel = isBusy
      ? t("drawer.footerVerifyingInstalling")
      : isAhead
        ? t("drawer.footerConfirmDowngrade", { version: summary.version, scope: pScopeLower })
        : pending.type === "update"
          ? t("drawer.footerConfirmUpdate", { scope: pScopeLower })
          : t("drawer.footerConfirmInstall", { scope: pScopeLower });
    const confirmBtnClass = isAhead ? "mp-btn mp-btn-danger" : "mp-btn mp-btn-primary";
    return `<button
        type="button"
        class="${confirmBtnClass}"
        data-confirm-install="${esc(summary.id)}"
        data-scope="${esc(pending.scope)}"
        ${pending.replaceSlug ? `data-replace-slug="${esc(pending.replaceSlug)}" data-replace-enabled="${pending.replaceEnabled !== false}"` : ""}
        title="${esc(t("drawer.footerConfirmTitle", { type: pending.type, scope: pScopeLower }))}"
        ${isBusy ? "disabled" : ""}
      >
        ${esc(confirmLabel)}
      </button>`;
  }

  const actionEntries = installs
    .map((inst) => ({ inst, meta: getInstallActionMeta(inst, summary) }))
    .filter((entry) => Boolean(entry.meta));

  const buttons = [];
  for (const { inst, meta } of actionEntries) {
    const instScopeLower = scopeLowerLabel(inst.scope);
    if (hasStagedFor(inst.scope)) {
      buttons.push(`
        <button type="button" class="mp-btn" disabled title="${esc(t("drawer.footerPendingRestartTitle"))}">
          ${esc(t("drawer.footerPendingRestart", { scope: instScopeLower }))}
        </button>
      `);
      continue;
    }
    const btnLabel = isBusy
      ? t("drawer.footerVerifyingInstalling")
      : meta.isAhead
        ? t("drawer.footerConfirmDowngrade", { version: summary.version, scope: instScopeLower })
        : t("drawer.footerConfirmUpdate", { scope: instScopeLower });
    const btnClass = meta.isAhead ? "mp-btn mp-btn-danger" : meta.buttonClass;
    buttons.push(`
      <button
        type="button"
        class="${esc(btnClass)}"
        data-confirm-install="${esc(summary.id)}"
        data-scope="${esc(inst.scope)}"
        data-replace-slug="${esc(inst.slug)}"
        data-replace-enabled="${inst.enabled !== false}"
        title="${esc(t(meta.isAhead ? "drawer.footerConfirmDowngradeTitle" : "drawer.footerConfirmUpdateTitle", { scope: instScopeLower, version: summary.version }))}"
        ${isBusy ? "disabled" : ""}
      >
        ${esc(btnLabel)}
      </button>
    `);
  }

  for (const inst of [globalInst, projectInst].filter(Boolean)) {
    const hasPendingUpdate = actionEntries.some((entry) => entry.inst.scope === inst.scope);
    if (hasPendingUpdate) continue;
    buttons.push(`
      <button
        type="button"
        class="mp-btn mp-btn-danger"
        data-drawer-uninstall="${esc(inst.slug)}"
        data-scope="${esc(inst.scope)}"
        title="${esc(t("drawer.footerUninstallTitle", { scope: scopeLowerLabel(inst.scope) }))}"
        ${isBusy ? "disabled" : ""}
      >
        ${esc(isBusy ? t("actions.working") : t("actions.uninstallScope", { scope: scopeDisplayLabel(inst.scope) }))}
      </button>
    `);
  }

  if (!globalInst) {
    const blockedByProject = Boolean(projectInst);
    buttons.push(`
      <button
        type="button"
        class="mp-btn ${actionEntries.length === 0 && !blockedByProject ? "mp-btn-primary" : ""}"
        data-confirm-install="${esc(summary.id)}"
        data-scope="global"
        title="${esc(blockedByProject ? t("drawer.footerUninstallBlockedGlobalTitle") : t("drawer.footerInstallGlobalTitle"))}"
        ${isBusy || blockedByProject ? "disabled" : ""}
      >
        ${esc(isBusy ? t("actions.working") : t("actions.installGlobal"))}
      </button>
    `);
  }

  if (!projectInst && !globalInst) {
    buttons.push(`
      <button type="button" class="mp-btn" data-confirm-install="${esc(summary.id)}" data-scope="project" title="${esc(t("drawer.footerInstallProjectTitle"))}" ${isBusy ? "disabled" : ""}>
        ${esc(t("actions.installProject"))}
      </button>
    `);
  }

  return `<div class="mp-btn-group">${buttons.join("")}</div>`;
}
