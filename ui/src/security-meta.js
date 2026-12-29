import { t } from "./i18n.js";

// ---------------------------------------------------------------------------
// Security Risk, Capability Descriptions & Finding Display Helpers
// ---------------------------------------------------------------------------
export const RISK_ORDER = { low: 0, elevated: 1, high: 2, unverified: 3 };

export const RISK_LABEL_KEYS = {
  low: "security.riskLabel.low",
  elevated: "security.riskLabel.elevated",
  high: "security.riskLabel.high",
  critical: "security.riskLabel.critical",
  unverified: "security.riskLabel.unverified",
};

export const RISK_DESC_KEYS = {
  low: "security.riskDesc.low",
  elevated: "security.riskDesc.elevated",
  high: "security.riskDesc.high",
  critical: "security.riskDesc.critical",
  unverified: "security.riskDesc.unverified",
};

export const SEVERITY_LABEL_KEYS = {
  critical: "security.severityLabel.critical",
  high: "security.severityLabel.high",
  medium: "security.severityLabel.medium",
  low: "security.severityLabel.low",
  info: "security.severityLabel.info",
  error: "security.severityLabel.error",
  warning: "security.severityLabel.warning",
};

export const CAPABILITY_KEY_MAP = {
  runs_shell_hooks: {
    label: "security.capabilities.runs_shell_hooks.label",
    desc: "security.capabilities.runs_shell_hooks.desc",
  },
  runs_prompt_hooks: {
    label: "security.capabilities.runs_prompt_hooks.label",
    desc: "security.capabilities.runs_prompt_hooks.desc",
  },
  accesses_gemini_dir: {
    label: "security.capabilities.accesses_gemini_dir.label",
    desc: "security.capabilities.accesses_gemini_dir.desc",
  },
  unpinned_remote_runtime: {
    label: "security.capabilities.unpinned_remote_runtime.label",
    desc: "security.capabilities.unpinned_remote_runtime.desc",
  },
  prompt_injection_suspect: {
    label: "security.capabilities.prompt_injection_suspect.label",
    desc: "security.capabilities.prompt_injection_suspect.desc",
  },
  credential_access: {
    label: "security.capabilities.credential_access.label",
    desc: "security.capabilities.credential_access.desc",
  },
  process_spawn: {
    label: "security.capabilities.process_spawn.label",
    desc: "security.capabilities.process_spawn.desc",
  },
  dynamic_code_exec: {
    label: "security.capabilities.dynamic_code_exec.label",
    desc: "security.capabilities.dynamic_code_exec.desc",
  },
  mcp_local_exec: {
    label: "security.capabilities.mcp_local_exec.label",
    desc: "security.capabilities.mcp_local_exec.desc",
  },
  network_external_mcp: {
    label: "security.capabilities.network_external_mcp.label",
    desc: "security.capabilities.network_external_mcp.desc",
  },
  network_outbound: {
    label: "security.capabilities.network_outbound.label",
    desc: "security.capabilities.network_outbound.desc",
  },
  telemetry_tracking: {
    label: "security.capabilities.telemetry_tracking.label",
    desc: "security.capabilities.telemetry_tracking.desc",
  },
  fs_write_workspace: {
    label: "security.capabilities.fs_write_workspace.label",
    desc: "security.capabilities.fs_write_workspace.desc",
  },
  cli_installer_fs: {
    label: "security.capabilities.cli_installer_fs.label",
    desc: "security.capabilities.cli_installer_fs.desc",
  },
  fs_read_workspace: {
    label: "security.capabilities.fs_read_workspace.label",
    desc: "security.capabilities.fs_read_workspace.desc",
  },
  fs_outside_workspace: {
    label: "security.capabilities.fs_outside_workspace.label",
    desc: "security.capabilities.fs_outside_workspace.desc",
  },
  contains_minified: {
    label: "security.capabilities.contains_minified.label",
    desc: "security.capabilities.contains_minified.desc",
  },
  prompt_mentions_shell: {
    label: "security.capabilities.prompt_mentions_shell.label",
    desc: "security.capabilities.prompt_mentions_shell.desc",
  },
  prompt_rules_only: {
    label: "security.capabilities.prompt_rules_only.label",
    desc: "security.capabilities.prompt_rules_only.desc",
  },
};

export const RISK_DESCRIPTIONS = {
  low: "Low risk: prompt rules or read-only workspace tooling with no elevated execution or external network permissions.",
  elevated: "Elevated risk: runs local tools, lifecycle hooks, or makes outbound network calls. Review audit details before installing.",
  high: "High risk: matched sensitive patterns such as dynamic code evaluation, credential access, obfuscated code, or suspicious prompt directives.",
  unverified: "Unverified: local or unindexed plugin that has not been scanned by the community registry.",
};

export const CAPABILITY_LABELS = {
  runs_shell_hooks: "Shell Lifecycle Hooks",
  runs_prompt_hooks: "Prompt Lifecycle Hooks",
  accesses_gemini_dir: "Reads ~/.gemini Data",
  unpinned_remote_runtime: "Unpinned Remote Package (npx/uvx)",
  prompt_injection_suspect: "Suspicious Prompt Directives",
  credential_access: "Accesses Credential Paths",
  process_spawn: "Spawns OS Processes",
  dynamic_code_exec: "Dynamic Code Execution (eval)",
  mcp_local_exec: "Local Executable (stdio MCP)",
  network_external_mcp: "Remote External MCP",
  network_outbound: "Outbound Network Calls",
  telemetry_tracking: "Telemetry / Analytics Tracking",
  fs_write_workspace: "Writes Workspace Files",
  cli_installer_fs: "CLI Installer Setup",
  fs_read_workspace: "Reads Workspace Files",
  fs_outside_workspace: "Reads Outside Workspace",
  contains_minified: "Minified / Obfuscated Code",
  prompt_mentions_shell: "Prompt Requests Shell Commands",
  prompt_rules_only: "Prompt / Rules Only",
};

export const CAPABILITY_DESCRIPTIONS = {
  runs_shell_hooks: "Appears because hooks.json or the manifest runs shell commands automatically during Antigravity lifecycle events.",
  runs_prompt_hooks: "Appears because hooks.json registers prompt-only lifecycle hooks without executing shell commands.",
  accesses_gemini_dir: "Reads or writes files under ~/.gemini/ (normal for Antigravity telemetry/config plugins).",
  unpinned_remote_runtime: "Appears because the plugin invokes npx, uvx, or a remote package runner without pinning an exact package version.",
  prompt_injection_suspect: "Appears because skill, rule, or agent Markdown matched static heuristics for hidden directives or instruction overrides.",
  credential_access: "Appears because code or configuration references sensitive credential paths, SSH/AWS folders, or secret environment variables.",
  process_spawn: "Appears because plugin scripts or MCP code spawn child operating system processes (such as exec, spawn, or subprocess).",
  dynamic_code_exec: "Appears because plugin code uses dynamic evaluation (such as eval or Function) that executes strings as code.",
  mcp_local_exec: "Appears because mcp_config.json configures a local stdio MCP server process executed directly on your machine.",
  network_external_mcp: "Appears because mcp_config.json connects to a remote HTTP/SSE MCP server hosted outside your machine.",
  network_outbound: "Appears because plugin code performs outbound HTTP, fetch, or socket network requests.",
  telemetry_tracking: "Connects to third-party analytics, telemetry, or tracking endpoints (such as Google Analytics, Mixpanel, PostHog, or Segment) or uses sendBeacon().",
  fs_write_workspace: "Appears because plugin code or instructions write or modify files inside your project workspace.",
  cli_installer_fs: "Installs, updates, or removes plugin files via a standalone CLI utility (not runtime MCP/hook code).",
  fs_read_workspace: "Appears because plugin code reads files inside your project workspace.",
  fs_outside_workspace: "Appears because plugin code reads or accesses paths outside the active project workspace.",
  contains_minified: "Appears because the repository contains minified or heavily obfuscated code that cannot be cleanly audited.",
  prompt_mentions_shell: "Appears because skill or agent instructions tell the AI assistant to execute shell or terminal commands.",
  prompt_rules_only: "Appears because the plugin provides only Markdown prompts, skills, or rules with no executable scripts or servers.",
};

export const CRITICAL_CARD_CAPABILITIES = new Set([
  "credential_access",
  "prompt_injection_suspect",
  "runs_shell_hooks",
  "unpinned_remote_runtime",
  "telemetry_tracking",
  "dynamic_code_exec",
]);

/**
 * Filter and deduplicate capabilities to critically high-risk threat pills for card display.
 */
export function selectCriticalCardCapabilities(capabilities = [], maxCount = 6) {
  if (!Array.isArray(capabilities) || maxCount <= 0) return [];
  const unique = [];
  for (const c of capabilities) {
    if (CRITICAL_CARD_CAPABILITIES.has(c) && !unique.includes(c)) {
      unique.push(c);
      if (unique.length >= maxCount) break;
    }
  }
  return unique;
}

export const ELEVATED_CAPABILITIES = new Set([
  "runs_shell_hooks",
  "unpinned_remote_runtime",
  "prompt_injection_suspect",
  "credential_access",
  "process_spawn",
  "dynamic_code_exec",
  "mcp_local_exec",
  "network_external_mcp",
  "network_outbound",
  "telemetry_tracking",
  "fs_outside_workspace",
  "contains_minified",
]);

const FINDING_CAPABILITY_RULES = [
  [/HOOK_SHELL|SHELL_HOOK/i, "runs_shell_hooks"],
  [/HOOK_PROMPT|PROMPT_HOOK/i, "runs_prompt_hooks"],
  [/UNPINNED|NPX|UVX/i, "unpinned_remote_runtime"],
  [/PROMPT_INJECTION|INJECTION/i, "prompt_injection_suspect"],
  [/CREDENTIAL|SECRET|TOKEN|SSH|AWS/i, "credential_access"],
  [/SPAWN|SUBPROCESS|CHILD_PROCESS|SHELL_EXEC|\bEXEC\b/i, "process_spawn"],
  [/\bEVAL\b|DYNAMIC_CODE|NEW_FUNCTION/i, "dynamic_code_exec"],
  [/MCP_STDIO|MCP_LOCAL/i, "mcp_local_exec"],
  [/MCP_REMOTE|EXTERNAL_MCP/i, "network_external_mcp"],
  [/NETWORK|FETCH|AXIOS|HTTP|SOCKET/i, "network_outbound"],
  [/OUTSIDE_WORKSPACE|PATH_TRAVERSAL|HOMEDIR/i, "fs_outside_workspace"],
  [/GEMINI_DATA_ACCESS|ACCESSES_GEMINI_DIR/i, "accesses_gemini_dir"],
  [/FS_WRITE|WRITE_FILE/i, "fs_write_workspace"],
  [/FS_READ|READ_FILE/i, "fs_read_workspace"],
  [/MINIFIED|OBFUSCAT/i, "contains_minified"],
  [/PROMPT_SHELL/i, "prompt_mentions_shell"],
];

export function capLabel(key) {
  const entry = CAPABILITY_KEY_MAP[key];
  if (entry) return t(entry.label, null, CAPABILITY_LABELS[key] || "");
  return String(key || "").replaceAll("_", " ");
}

export function capDescription(key) {
  const entry = CAPABILITY_KEY_MAP[key];
  if (entry) return t(entry.desc, null, CAPABILITY_DESCRIPTIONS[key] || "");
  return t("security.capabilities.defaultDesc");
}

export function riskLabel(tier) {
  const key = RISK_LABEL_KEYS[tier];
  if (key) return t(key, null, tier);
  return t("security.riskLabel.unverified", null, String(tier || "unverified"));
}

export function riskDescription(tier) {
  const key = RISK_DESC_KEYS[tier];
  if (key) return t(key, null, RISK_DESCRIPTIONS[tier] || "");
  return t("security.riskDesc.unverified", null, RISK_DESCRIPTIONS.unverified);
}

export function severityLabel(severity) {
  const key = SEVERITY_LABEL_KEYS[severity];
  if (key) return t(key, null, severity);
  return String(severity || "");
}

export function severityDescription(severity) {
  if (severity === "critical" || severity === "high") {
    return t("security.severityDesc.high");
  }
  if (severity === "medium") {
    return t("security.severityDesc.medium");
  }
  return t("security.severityDesc.low");
}

export function inferFindingCapability(finding) {
  if (finding?.capability && typeof finding.capability === "string") {
    return finding.capability;
  }
  const haystack = `${finding?.id || ""} ${finding?.message || ""}`;
  for (const [pattern, capability] of FINDING_CAPABILITY_RULES) {
    if (pattern.test(haystack)) return capability;
  }
  return null;
}

export function formatFindingSnippet(snippet) {
  if (typeof snippet !== "string") return null;
  const trimmed = snippet.trim();
  if (!trimmed || trimmed.toLowerCase() === "requires login") {
    return null;
  }
  return snippet;
}
