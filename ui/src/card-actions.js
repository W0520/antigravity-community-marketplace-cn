import {
  esc,
  getActionTooltip,
  getInstallActionMeta,
  getPendingUpdatesFor,
  state,
} from "./helpers.js";
import { t } from "./i18n.js";

function scopeLowerLabel(scope) {
  return scope === "global" ? t("scope.globalLower") : t("scope.projectLower");
}

function buildMainCardAction(
  plugin,
  { globalInst, projectInst, isInstalledAnywhere, stagedEntry, updateEntry, isBusy }
) {
  if (!isInstalledAnywhere) {
    if (plugin.isManualOnly) return null;
    return {
      label: isBusy ? t("actions.working") : t("actions.install"),
      action: "install",
      scope: "global",
      slug: null,
      enabled: true,
      variant: "install",
      isDanger: false,
      isDisabled: false,
      title: t("actions.installGlobalTitle"),
    };
  }

  if (stagedEntry) {
    const { inst, meta, staged } = stagedEntry;
    const stagedVersion = staged?.version || meta?.registryVersion || plugin.version;
    return {
      label: t("actions.pendingRestart"),
      action: "pending-restart",
      scope: inst.scope,
      slug: inst.slug,
      enabled: inst.enabled !== false,
      variant: "default",
      isDanger: false,
      isDisabled: true,
      title: t("actions.pendingRestartTooltip", {
        version: stagedVersion,
        scope: scopeLowerLabel(inst.scope),
      }),
    };
  }

  if (updateEntry) {
    const { inst, meta } = updateEntry;
    return {
      label: isBusy ? t("actions.working") : meta.label,
      action: meta.action,
      scope: inst.scope,
      slug: inst.slug,
      replaceSlug: inst.slug,
      replaceEnabled: inst.enabled !== false,
      enabled: inst.enabled !== false,
      variant: meta.isPrimary ? "primary" : "default",
      isDanger: false,
      isDisabled: false,
      title: getActionTooltip(meta, inst.scope),
    };
  }

  const primaryInst = globalInst || projectInst;
  const isEnabled = primaryInst.enabled !== false;
  const scopeText = scopeLowerLabel(primaryInst.scope);
  return {
    label: isBusy ? t("actions.working") : isEnabled ? t("actions.disable") : t("actions.enable"),
    action: "toggle",
    scope: primaryInst.scope,
    slug: primaryInst.slug,
    enabled: isEnabled,
    variant: isEnabled ? "disable" : "default",
    isDanger: false,
    isDisabled: false,
    title: isEnabled
      ? t("actions.pauseTitle", { scope: scopeText })
      : t("actions.resumeTitle", { scope: scopeText }),
  };
}

export function buildCardActionModel(
  plugin,
  installs = [],
  isBusy = false,
  pendingUpdates = null
) {
  const pendingList = Array.isArray(pendingUpdates)
    ? pendingUpdates
    : getPendingUpdatesFor(plugin.id);
  const globalInst = installs.find((i) => i.scope === "global") || null;
  const projectInst = installs.find((i) => i.scope === "project") || null;
  const isInstalledAnywhere = installs.length > 0;

  const actionEntries = installs.map((inst) => ({
    inst,
    meta: getInstallActionMeta(inst, plugin),
    staged: pendingList.find((u) => u.scope === inst.scope) || null,
  }));
  const stagedEntry = actionEntries.find((entry) => Boolean(entry.staged)) || null;
  const updateEntry =
    actionEntries.find((entry) => !entry.staged && Boolean(entry.meta?.hasUpdate)) || null;

  const mainAction = buildMainCardAction(plugin, {
    globalInst,
    projectInst,
    isInstalledAnywhere,
    stagedEntry,
    updateEntry,
    isBusy,
  });

  const menuItems = [];
  if (isInstalledAnywhere && !globalInst && !plugin.isManualOnly) {
    menuItems.push({
      label: t("actions.installGlobal"),
      action: "install",
      scope: "global",
      slug: null,
      enabled: true,
      isDanger: false,
      title: projectInst
        ? t("actions.installGlobalBlockedTitle")
        : t("actions.installGlobalTitle"),
    });
  }
  if (!globalInst && !projectInst && !plugin.isManualOnly) {
    menuItems.push({
      label: t("actions.installProject"),
      action: "install",
      scope: "project",
      slug: null,
      enabled: true,
      isDanger: false,
      title: t("actions.installProjectTitle"),
    });
  }

  const installedScopes = [globalInst, projectInst].filter(Boolean);
  for (const inst of installedScopes) {
    const scopeLabel = inst.scope === "global" ? t("scope.global") : t("scope.project");
    const scopeText = scopeLowerLabel(inst.scope);
    const isEnabled = inst.enabled !== false;
    const isPrimaryToggleSameScope =
      mainAction?.action === "toggle" && mainAction.scope === inst.scope;
    if (!isPrimaryToggleSameScope) {
      menuItems.push({
        label: isEnabled
          ? t("actions.disableScope", { scope: scopeLabel })
          : t("actions.enableScope", { scope: scopeLabel }),
        action: "toggle",
        scope: inst.scope,
        slug: inst.slug,
        enabled: isEnabled,
        isDanger: false,
        title: isEnabled
          ? t("actions.pauseTitle", { scope: scopeText })
          : t("actions.resumeTitle", { scope: scopeText }),
      });
    }
    const entry = actionEntries.find((e) => e.inst.scope === inst.scope);
    if (entry?.meta?.isDowngrade && !entry.staged) {
      menuItems.push({
        label: entry.meta.label,
        action: entry.meta.action,
        scope: inst.scope,
        slug: inst.slug,
        replaceSlug: inst.slug,
        replaceEnabled: isEnabled,
        enabled: isEnabled,
        isDanger: true,
        title: getActionTooltip(entry.meta, inst.scope),
      });
    }
  }

  for (const inst of installedScopes) {
    const scopeLabel = inst.scope === "global" ? t("scope.global") : t("scope.project");
    menuItems.push({
      label: t("actions.uninstallScope", { scope: scopeLabel }),
      action: "uninstall",
      scope: inst.scope,
      slug: inst.slug,
      enabled: inst.enabled !== false,
      isDanger: true,
      title: t("actions.uninstallTitle", { scope: scopeLowerLabel(inst.scope) }),
    });
  }

  return { globalInst, projectInst, mainAction, menuItems };
}

function getSplitVariantClasses(mainAction) {
  if (mainAction.variant === "install") {
    return { containerClass: "", btnClass: "mp-btn-install" };
  }
  if (mainAction.variant === "primary") {
    return { containerClass: "", btnClass: "mp-btn-primary" };
  }
  if (mainAction.variant === "disable") {
    return { containerClass: "mp-split-btn-disable", btnClass: "mp-btn-disable" };
  }
  if (mainAction.isDanger) {
    return { containerClass: "", btnClass: "mp-btn-danger" };
  }
  return { containerClass: "", btnClass: "" };
}

function buildActionDatasetAttrs(id, item) {
  return [
    `data-action="${esc(item.action)}"`,
    `data-id="${esc(id)}"`,
    `data-scope="${esc(item.scope)}"`,
    item.slug ? `data-slug="${esc(item.slug)}"` : "",
    item.replaceSlug ? `data-replace-slug="${esc(item.replaceSlug)}"` : "",
    item.replaceSlug ? `data-replace-enabled="${item.replaceEnabled !== false}"` : "",
    `data-enabled="${item.enabled}"`,
  ]
    .filter(Boolean)
    .join(" ");
}

export function renderSplitActionButton(p, { mainAction, menuItems }, isBusy) {
  if (!mainAction) return "";
  const isMenuOpen = state.openActionMenuId === p.id && menuItems.length > 0;
  const { containerClass, btnClass } = getSplitVariantClasses(mainAction);
  const mainAttrs = buildActionDatasetAttrs(p.id, mainAction);

  const menuHtml = isMenuOpen
    ? `<div class="mp-split-menu" role="menu">
        ${menuItems
          .map((item) => {
            const itemAttrs = buildActionDatasetAttrs(p.id, item);
            return `<button type="button" role="menuitem" class="mp-split-item ${item.isDanger ? "is-danger" : ""}" ${itemAttrs} title="${esc(item.title)}" ${isBusy ? "disabled" : ""}>${esc(item.label)}</button>`;
          })
          .join("")}
      </div>`
    : "";

  const splitClasses = ["mp-split-btn", containerClass, isMenuOpen ? "is-open" : ""]
    .filter(Boolean)
    .join(" ");
  const mainBtnClasses = ["mp-btn", btnClass, "mp-split-main"].filter(Boolean).join(" ");
  const toggleBtnClasses = ["mp-btn", btnClass, "mp-split-toggle"].filter(Boolean).join(" ");

  return `
    <div class="${splitClasses}" data-split-root="${esc(p.id)}">
      <button type="button" class="${mainBtnClasses}" ${mainAttrs} title="${esc(mainAction.title)}" ${isBusy || mainAction.isDisabled ? "disabled" : ""}>
        ${esc(mainAction.label)}
      </button>${
        menuItems.length > 0
          ? `<button type="button" class="${toggleBtnClasses}" data-toggle-menu="${esc(p.id)}" aria-haspopup="menu" aria-expanded="${isMenuOpen}" aria-label="${esc(t("actions.moreActionsAria"))}" title="${esc(t("actions.moreActionsTitle"))}" ${isBusy ? "disabled" : ""}>&#9662;</button>`
          : ""
      }
      ${menuHtml}
    </div>
  `;
}
