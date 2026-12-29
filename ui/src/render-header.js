import {
  esc,
  getRevokedInstalls,
  getSelfUpdateInfo,
  state,
} from "./helpers.js";
import { getCategoryLabel, t } from "./i18n.js";

// ---------------------------------------------------------------------------
// Header Controls & Top Alerts
// ---------------------------------------------------------------------------
export function populateCategoryDropdown() {
  const select = document.getElementById("filter-category");
  const categories = new Set();
  for (const p of state.catalog.plugins || []) {
    for (const c of p.categories || []) categories.add(c);
  }
  const prev = state.category;
  select.innerHTML =
    `<option value="all">${esc(t("filters.allCategories"))}</option>` +
    [...categories]
      .sort()
      .map((c) => `<option value="${esc(c)}">${esc(getCategoryLabel(c))}</option>`)
      .join("");
  select.value = categories.has(prev) ? prev : "all";
  state.category = select.value;
}

export function populateProjectSelector() {
  const select = document.getElementById("project-select");
  const roots = [...new Set([...state.workspaceRoots, state.activeProjectRoot].filter(Boolean))];
  if (roots.length === 0) {
    select.innerHTML = `<option value="">${esc(t("header.noneSelected"))}</option>`;
    return;
  }
  select.innerHTML = roots
    .map((r) => {
      const label = r.split(/[\\/]/).filter(Boolean).slice(-2).join("/") || r;
      return `<option value="${esc(r)}" title="${esc(r)}">${esc(label)}</option>`;
    })
    .join("");
  select.value = state.activeProjectRoot;
}

export function renderAlerts() {
  const el = document.getElementById("alerts");
  const parts = [];

  for (const { install, rule } of getRevokedInstalls()) {
    const scopeText = install.scope === "global" ? t("scope.globalLower") : t("scope.projectLower");
    parts.push(`
      <div class="mp-alert mp-alert-danger">
        <div>
          <strong>${esc(t("alerts.securityAlertPrefix"))}</strong> ${esc(t("alerts.revokedInstalled"))} <code>${esc(install.id)}</code> (${esc(scopeText)})
          ${esc(t("alerts.revokedBody", { reason: rule.reason }))}
        </div>
        <div class="mp-alert-actions">
          <button type="button" class="mp-btn mp-btn-danger" data-revoke-uninstall="${esc(install.slug)}" data-scope="${esc(install.scope)}">
            ${esc(t("alerts.uninstallNow"))}
          </button>
        </div>
      </div>
    `);
  }

  const selfUpdate = getSelfUpdateInfo();
  if (selfUpdate && (!state.dismissedSelfUpdate || selfUpdate.unsupported)) {
    const installKind =
      selfUpdate.isGitRepo && selfUpdate.isSymlink
        ? t("alerts.selfUpdateInstallKindGitSymlink")
        : selfUpdate.isGitRepo
          ? t("alerts.selfUpdateInstallKindGit")
          : selfUpdate.isSymlink
            ? t("alerts.selfUpdateInstallKindSymlink")
            : null;
    const devWarning =
      selfUpdate.canSelfUpdate && installKind
        ? `<div class="mp-alert-warning-note"><strong>${esc(t("alerts.selfUpdateDevWarningLabel"))}</strong> ${esc(t("alerts.selfUpdateDevWarningBody", { kind: installKind }))}</div>`
        : "";
    const cnWarning = selfUpdate.canSelfUpdate
      ? `<div class="mp-alert-warning-note"><strong>${esc(t("alerts.selfUpdateCnWarningLabel"))}</strong> ${esc(t("alerts.selfUpdateCnWarningBodyPrefix"))}<code>node scripts/install.mjs fix</code>${esc(t("alerts.selfUpdateCnWarningBodySuffix"))}</div>`
      : "";
    const primaryAction = selfUpdate.canSelfUpdate
      ? `<button type="button" class="mp-btn mp-btn-primary" data-self-update ${state.selfUpdateBusy ? "disabled" : ""}>${esc(state.selfUpdateBusy ? t("alerts.stagingUpdate") : t("alerts.updateNow"))}</button>`
      : `<button type="button" class="mp-btn mp-btn-primary" data-open-url="${esc(selfUpdate.releaseUrl)}">${esc(t("alerts.getUpdate"))} &nearr;</button>`;
    parts.push(`
      <div class="mp-alert ${selfUpdate.unsupported ? "mp-alert-danger" : "mp-alert-info"}">
        <div>
          <strong>${esc(t("alerts.selfUpdateTitle", { current: state.clientVersion, latest: selfUpdate.latestVersion }))}</strong>
          ${esc(selfUpdate.notes || t("alerts.selfUpdateDefaultNotes"))}
          ${cnWarning}
          ${devWarning}
        </div>
        <div class="mp-alert-actions">
          ${primaryAction}
          ${
            selfUpdate.unsupported
              ? ""
              : `<button type="button" class="mp-btn" data-dismiss-self-update>${esc(t("alerts.dismiss"))}</button>`
          }
        </div>
      </div>
    `);
  }

  if ((state.pendingUpdates || []).length > 0) {
    const listHtml = state.pendingUpdates
      .map((u) => {
        const uScope = u.scope === "global" ? t("scope.globalLower") : t("scope.projectLower");
        return `<code>${esc(u.id)}</code> (v${esc(u.version)}, ${esc(uScope)})`;
      })
      .join(", ");
    const suffix =
      state.pendingUpdates.length === 1
        ? t("alerts.pendingRestartBodyOne")
        : t("alerts.pendingRestartBodyMany");
    parts.push(`
      <div class="mp-alert mp-alert-warning">
        <div>
          <strong>${esc(t("alerts.pendingRestartTitle"))}</strong> ${listHtml}
          ${esc(suffix)}
        </div>
        <div class="mp-alert-actions">
          <button type="button" class="mp-btn" data-cancel-pending title="${esc(t("alerts.cancelUpdateTitle"))}">${esc(t("alerts.cancelUpdate"))}</button>
        </div>
      </div>
    `);
  } else if (state.requiresReload) {
    parts.push(`
      <div class="mp-alert mp-alert-warning">
        <div>
          ${esc(t("alerts.reloadRequiredBody"))}
        </div>
        <button type="button" class="mp-btn" data-dismiss-reload>${esc(t("alerts.dismiss"))}</button>
      </div>
    `);
  }

  if (state.errorMessage) {
    parts.push(`
      <div class="mp-alert mp-alert-danger">
        <div>${esc(state.errorMessage)}</div>
        <button type="button" class="mp-btn" data-dismiss-error>${esc(t("alerts.dismiss"))}</button>
      </div>
    `);
  }

  el.innerHTML = parts.join("");
}
