import React from "react"
import TYPERT_REMOTE from "../typert/remote.js"

export const SETTINGS_NS = "custom-subagents"
export const inject = ["slots", "settingsScope", "connection", "remote"]


    const BLOCK_NESTED_DELEGATION_FIELD = "blockNestedDelegation";
    const TOOL_IDS = ["read", "glob", "grep", "write", "edit", "shell", "web_search", "skill"];
    const TOOL_OPTIONS = {
      read: { label: "read", group: "Files" },
      glob: { label: "glob", group: "Files" },
      grep: { label: "grep", group: "Files" },
      write: { label: "write", group: "Files" },
      edit: { label: "edit", group: "Files" },
      shell: { label: "Shell (bash / pwsh)", group: "Shell" },
      web_search: { label: "web_search", group: "Internet" },
      skill: { label: "skill", group: "Skills" },
    };
    const TOOL_GROUPS = ["Files", "Shell", "Internet", "Skills"];
    const MODE_OPTIONS = [
      { id: "standard", label: "标准模式", locked: true },
      { id: "code", label: "PTC 模式", locked: false },
      { id: "cordis", label: "创造模式", locked: false },
    ];


    const style = {
      page: { padding: "4px 2px 20px", display: "flex", flexDirection: "column", gap: "16px", maxWidth: "760px" },
      pageIntro: { margin: 0, fontSize: "13px", lineHeight: "20px", color: "var(--dsw-alias-label-tertiary, var(--ds-text-muted, #667085))" },
      header: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px" },
      headerActions: { display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 },
      title: { fontSize: "18px", fontWeight: 600, margin: 0, color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))" },
      button: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px", padding: "0 10px", minHeight: "28px", borderRadius: "14px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", background: "transparent", cursor: "pointer", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))", fontSize: "12px", lineHeight: "18px", fontFamily: "inherit" },
      iconButton: { padding: "0 8px", minWidth: "28px" },
      primary: { background: "var(--dsw-alias-label-primary, #101828)", color: "var(--dsw-alias-bg-layer-1, #fff)", border: "none", borderRadius: "18px", padding: "0 14px", minHeight: "28px", fontSize: "14px", lineHeight: "22px" },
      danger: { color: "var(--dsw-alias-state-error-primary, #b42318)", borderColor: "rgba(180,35,24,0.3)" },
      policyBox: { display: "flex", flexDirection: "column", gap: "6px", padding: "12px", borderRadius: "12px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", background: "var(--dsw-alias-interactive-bg-hover, #f8f9fb)" },
      list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", gap: "0" },
      row: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px", padding: "12px 0", borderBottom: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.06))" },
      rowDisabled: { opacity: 0.55 },
      rowMain: { minWidth: 0, flex: 1 },
      rowTitleLine: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px" },
      rowName: { fontSize: "14px", lineHeight: "22px", fontWeight: 500, margin: 0, color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))" },
      rowDescription: { fontSize: "12px", lineHeight: "18px", color: "var(--dsw-alias-label-tertiary, var(--ds-text-muted, #667085))", margin: "4px 0 0", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" },
      badges: { display: "flex", flexWrap: "wrap", gap: "6px" },
      badge: { display: "inline-flex", alignItems: "center", padding: "0 8px", minHeight: "22px", borderRadius: "11px", fontSize: "11px", lineHeight: "18px", background: "var(--dsw-alias-interactive-bg-hover, #f2f4f7)", color: "var(--dsw-alias-label-secondary, #475467)" },
      actions: { display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 },
      card: { display: "flex", flexDirection: "column", gap: "16px", padding: "16px", borderRadius: "12px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", background: "var(--dsw-alias-bg-layer-1, #fff)" },
      backLink: { alignSelf: "flex-start", padding: 0, border: "none", background: "transparent", cursor: "pointer", color: "var(--dsw-alias-label-secondary, #475467)", fontSize: "13px", lineHeight: "20px", fontFamily: "inherit" },
      identityRow: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" },
      field: { display: "flex", flexDirection: "column", gap: "6px" },
      label: { fontSize: "14px", lineHeight: "22px", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))" },
      hint: { color: "var(--dsw-alias-label-tertiary, var(--ds-text-muted, #667085))", fontSize: "12px", lineHeight: "18px", margin: 0 },
      input: { boxSizing: "border-box", width: "100%", minHeight: "32px", padding: "0 10px", borderRadius: "8px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", background: "var(--dsw-alias-bg-layer-1, #fff)", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))", font: "inherit", fontSize: "14px", lineHeight: "22px" },
      textarea: { boxSizing: "border-box", width: "100%", minHeight: "100px", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", background: "var(--dsw-alias-bg-layer-1, #fff)", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))", font: "inherit", fontSize: "14px", lineHeight: "22px", resize: "vertical" },
      promptArea: { minHeight: "180px" },
      error: { color: "var(--dsw-alias-state-error-primary, #b42318)", fontSize: "12px", lineHeight: "18px" },
      notice: { padding: "8px 12px", borderRadius: "8px", background: "var(--dsw-alias-interactive-bg-hover, #f2f4f7)", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))", fontSize: "13px", lineHeight: "20px" },
      picker: { display: "flex", flexDirection: "column", gap: "12px", padding: "12px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", borderRadius: "12px", background: "var(--dsw-alias-bg-layer-1, #fff)" },
      pickerGroup: { margin: "6px 0 2px", fontWeight: 500, fontSize: "12px", lineHeight: "18px", color: "var(--dsw-alias-label-tertiary, var(--ds-text-muted, #667085))" },
      pickerGroupItems: { display: "flex", flexWrap: "wrap", gap: "8px 16px" },
      check: { display: "flex", alignItems: "flex-start", gap: "8px", fontSize: "14px", lineHeight: "22px", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))" },
      radioRow: { display: "flex", flexDirection: "column", gap: "8px" },
      formFooter: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginTop: "4px" },
      formActions: { display: "flex", justifyContent: "flex-end", gap: "8px" },
      modeGroup: { display: "flex", flexWrap: "wrap", gap: "8px" },
      modePill: { display: "inline-flex", alignItems: "center", gap: "6px", padding: "0 12px", minHeight: "28px", borderRadius: "18px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", background: "var(--dsw-alias-interactive-bg-hover, #f5f6f7)", cursor: "pointer", fontSize: "13px", lineHeight: "18px", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))" },
      modePillChecked: { background: "var(--dsw-alias-label-primary, #101828)", color: "var(--dsw-alias-bg-layer-1, #fff)", borderColor: "transparent" },
      modePillDisabled: { opacity: 0.55, cursor: "not-allowed" },
      visuallyHidden: { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
      modalOverlay: { position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px", background: "rgba(16, 24, 40, 0.45)", zIndex: 1000 },
      modalCard: { width: "100%", maxWidth: "420px", padding: "20px", borderRadius: "12px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", background: "var(--dsw-alias-bg-layer-1, #fff)", boxShadow: "0 12px 32px rgba(16, 24, 40, 0.18)" },
      modalText: { margin: 0, fontSize: "14px", lineHeight: "22px", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))" },
    };

    function Icon({ name }) {
      const common = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, "aria-hidden": true };
      if (name === "refresh") return React.createElement("svg", common, React.createElement("path", { d: "M13 3v3H10M3 13v-3h3M12.5 6A5.5 5.5 0 0 0 4 4.5M3.5 10A5.5 5.5 0 0 0 12 11.5" }));
      if (name === "edit") return React.createElement("svg", common, React.createElement("path", { d: "M11.5 2.5l2 2L5 13H3v-2z" }));
      if (name === "copy") return React.createElement("svg", common, React.createElement("rect", { x: "5.5", y: "5.5", width: "8", height: "8", rx: "1.5" }), React.createElement("path", { d: "M3.5 10.5h-1a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v1" }));
      if (name === "delete") return React.createElement("svg", common, React.createElement("path", { d: "M3 5h10M6 5V3.5h4V5M5 5l.5 8h5L11 5" }));
      return null;
    }

    function newId() {
      if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID()
      return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
    }

    function newEmptyDraft() {
      return {
        id: newId(),
        name: "",
        description: "",
        systemPrompt: "",
        model: { kind: "parent" },
        context: "fresh",
        tools: [],
        modes: ["standard"],
        inheritTools: true,
        enabled: true,
      };
    }

    function clone(value) {
      return JSON.parse(JSON.stringify(value));
    }

    function isEnabled(definition) {
      return definition?.enabled !== false;
    }

    function isPreset(definition) {
      return definition?.presetId !== undefined;
    }

    function normalizeTools(value) {
      return [...new Set(Array.isArray(value) ? value : [])].filter((id) => TOOL_IDS.includes(id));
    }

    function trimText(value, max) {
      return typeof value === "string" ? value.trim().slice(0, max) : "";
    }

    function modelBadge(model) {
      if (!model || model.kind === "parent" || model.kind === undefined) return "父模型";
      return model.model || "具体模型";
    }

    function toolsBadge(definition) {
      if (definition.inheritTools !== false) return "继承父 Agent 工具";
      const count = (definition.tools || []).length;
      return count === 0 ? "0 项工具" : `${count} 项工具`;
    }

    function modesBadge(definition) {
      return (definition.modes || ["standard"]).map((id) => MODE_OPTIONS.find((entry) => entry.id === id)?.label || id).join("、");
    }

    function validateDraft(draft, allDefinitions) {
      const errors = {};
      if (trimText(draft.name, 120).length === 0) errors.name = "名称不能为空";
      if (trimText(draft.description, 2000).length === 0) errors.description = "描述不能为空";
      if (typeof draft.systemPrompt !== "string" || draft.systemPrompt.trim().length === 0) errors.systemPrompt = "系统 Prompt 不能为空";
      if (typeof draft.systemPrompt === "string" && draft.systemPrompt.length > 20000) errors.systemPrompt = "系统 Prompt 最多 20000 个字符";
      if (draft.model?.kind === "concrete") {
        if (!draft.model.provider || !draft.model.model) errors.model = "请选择一个已配置的模型";
      }
      if (!["fresh", "inherit"].includes(draft.context)) errors.context = "请选择“全新上下文”或“继承对话”";
      const modes = Array.isArray(draft.modes) ? draft.modes : [];
      if (!modes.includes("standard")) errors.modes = "标准模式必须保持启用";
      if (modes.includes("minimal")) errors.modes = "极简模式不可选";
      if (typeof draft.inheritTools !== "boolean") errors.inheritTools = "工具继承开关必须为开或关";
      const nameKey = trimText(draft.name, 120).toLocaleLowerCase();
      if (nameKey.length > 0 && allDefinitions.some((definition) => definition.id !== draft.id && (definition.name || "").trim().toLocaleLowerCase() === nameKey)) {
        errors.name = "已有其他专业子 Agent 使用此名称";
      }
      return errors;
    }

    function sortedDefinitions(definitions) {
      const list = Array.isArray(definitions) ? definitions : [];
      return [...list].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    }

    function createController(scope, api, resolveCatalog, options = {}) {
      const getCatalogState = typeof resolveCatalog === "function" ? resolveCatalog : () => ({ api: resolveCatalog, status: resolveCatalog ? "ready" : "idle", error: null });
      const pollIntervalMs = options?.pollIntervalMs ?? 3000;
      let snapshot = scope.getSnapshot();
      let models = { status: "idle", groups: [], failures: [], error: null };
      let catalogView = { status: "loading", definitions: [], revision: undefined, recoveryNotice: null, blockNestedDelegation: false, delegateStatus: { state: "pending", detail: null }, catalogError: null };
      let view = { snapshot, models, catalog: catalogView };
      const listeners = new Set();
      let generation = 0;
      let pollTimer = null;

      const emit = () => {
        view = { snapshot, models, catalog: catalogView };
        for (const listener of [...listeners]) {
          try { listener(); } catch {}
        }
      };

      /**
       * The Host activation status is only observable by polling: the watchdog
       * flips it on the Host side without any event reaching the browser, so
       * while the status is still transitional (pending) or degraded, keep
       * re-fetching until it settles on ok. The poll stops as soon as the
       * status is ok (or the catalog is unavailable).
       */
      const schedulePoll = (state) => {
        clearTimeout(pollTimer);
        if (state === "pending" || state === "degraded") {
          pollTimer = setTimeout(() => { void refreshCatalog(); }, pollIntervalMs);
        }
      };

      const offScope = scope.subscribe(() => {
        snapshot = scope.getSnapshot();
        emit();
        void refreshCatalog();
      });

      async function refreshCatalog() {
        const catalogState = getCatalogState();
        const catalog = catalogState?.api;
        const fallbackPolicy = snapshot.value?.[BLOCK_NESTED_DELEGATION_FIELD] === true;
        const mountFailed = catalogState?.status === "failed";
        if (mountFailed) {
          catalogView = {
            status: "failed",
            definitions: sortedDefinitions(snapshot.value?.definitions),
            revision: snapshot.revision,
            recoveryNotice: null,
            blockNestedDelegation: fallbackPolicy,
            delegateStatus: { state: "ok", detail: null },
            catalogError: catalogState?.error || "子 Agent 目录加载失败",
          };
          emit();
          schedulePoll("ok");
          return;
        }
        if (!catalog || snapshot.status !== "ready" || snapshot.mode !== "host") {
          const transitional = snapshot.status === "loading" || catalogState?.status === "loading";
          catalogView = {
            status: transitional ? "loading" : "ready",
            definitions: sortedDefinitions(snapshot.value?.definitions),
            revision: snapshot.revision,
            recoveryNotice: null,
            blockNestedDelegation: fallbackPolicy,
            delegateStatus: { state: "pending", detail: null },
            catalogError: null,
          };
          emit();
          // No catalog yet: the Host status is unobservable and the Remote
          // readiness transition notifies this controller directly, so there
          // is nothing to poll for.
          schedulePoll("ok");
          return;
        }
        const current = ++generation;
        catalogView = { ...catalogView, status: "loading" };
        emit();
        let result;
        try {
          result = await catalog.list();
        } catch (error) {
          if (generation !== current) return;
          catalogView = {
            status: "ready",
            definitions: sortedDefinitions(snapshot.value?.definitions),
            revision: snapshot.revision,
            recoveryNotice: null,
            blockNestedDelegation: fallbackPolicy,
            delegateStatus: { state: "ok", detail: null },
          };
          emit();
          schedulePoll("ok");
          return;
        }
        if (generation !== current) return;
        if (!result.ok) {
          catalogView = {
            status: "ready",
            definitions: sortedDefinitions(snapshot.value?.definitions),
            revision: snapshot.revision,
            recoveryNotice: null,
            blockNestedDelegation: fallbackPolicy,
            delegateStatus: { state: "ok", detail: null },
          };
          emit();
          schedulePoll("ok");
          return;
        }
        catalogView = {
          status: "ready",
          definitions: sortedDefinitions(result.value.definitions),
          revision: result.value.revision,
          recoveryNotice: result.value.recoveryNotice ?? null,
          blockNestedDelegation: result.value.blockNestedDelegation === true,
          delegateStatus: result.value.delegateStatus ?? { state: "ok", detail: null },
        };
        emit();
        schedulePoll(catalogView.delegateStatus?.state ?? "ok");
      }

      async function loadModels() {
        const current = ++generation;
        models = { ...models, status: "loading", error: null };
        emit();
        let response;
        try {
          response = await api.llm.models({});
        } catch (error) {
          if (generation !== current) return;
          models = { status: "error", groups: [], failures: [], error: error?.message || String(error) };
          emit();
          return;
        }
        if (generation !== current) return;
        if (!response.result.ok) {
          models = { status: "error", groups: [], failures: [], error: response.result.error.message || "模型目录不可用" };
          emit();
          return;
        }
        const groups = response.result.value.groups || [];
        const failures = response.result.value.failures || [];
        models = { status: "ready", groups, failures, error: failures.length > 0 ? failures.map((failure) => `${failure.name}: ${failure.message}`).join("\n") : null };
        emit();
      }

      /**
       * Definition CRUD goes through the Catalog seam ONLY. When the Catalog
       * Remote is not mounted there is no fallback to a generic settings
       * mutation of the `definitions` collection — the write is refused with an
       * actionable error so a broken Remote can never bypass catalog-level
       * validation, normalization, or conflict mapping.
       */
      async function replaceCatalog(next, revision, onError) {
        const catalogState = getCatalogState();
        const catalog = catalogState?.api;
        if (catalogState?.status === "failed") {
          onError?.(catalogState.error || "子 Agent 目录加载失败，无法保存更改。");
          return { ok: false, error: { code: "catalog-failed", message: catalogState.error || "catalog mount failed" } };
        }
        if (!catalog || typeof catalog.replace !== "function") {
          onError?.("子 Agent 目录不可用，无法保存更改。请刷新后重试。");
          return { ok: false, error: { code: "catalog-unavailable", message: "catalog is unavailable" } };
        }
        const result = await catalog.replace(next, revision);
        if (!result.ok) {
          if (result.error.code === "catalog-conflict") {
            onError?.("此定义已在其他标签页中更改。请重新加载后重试。");
          } else {
            onError?.(result.error.message || "保存未生效。请重新加载后重试。");
          }
          return result;
        }
        await refreshCatalog();
        return result;
      }

      loadModels();
      void refreshCatalog();

      const controller = {
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        getSnapshot() {
          return view;
        },
        refreshModels: loadModels,
        refreshCatalog,
        replaceCatalog,
        close() {
          clearTimeout(pollTimer);
          listeners.clear();
          offScope();
        },
      };
      return controller;
    }

    function SubagentsSection(props) {
      const { controller, scope, catalog, api } = props;
      const { snapshot, models, catalog: catalogView } = React.useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
      const [view, setView] = React.useState("list");
      const [draft, setDraft] = React.useState(null);
      const [errors, setErrors] = React.useState({});
      const [formError, setFormError] = React.useState(null);
      const [confirmDelete, setConfirmDelete] = React.useState(null);
      const [policyError, setPolicyError] = React.useState(null);

      const definitions = catalogView.definitions ?? [];
      const unavailable = snapshot.status === "unavailable" || snapshot.mode !== "host";
      const readOnly = snapshot.status === "ready" && snapshot.writable === false;
      const loading = snapshot.status === "loading" || catalogView.status === "loading";
      const catalogFailed = catalogView.status === "failed";

      const replaceCatalog = (next, revision) => controller.replaceCatalog(next, revision ?? catalogView.revision ?? snapshot.revision, setFormError);

      const mutatePolicy = async (enabled) => {
        setPolicyError(null);
        const response = await api.settings.mutate({
          ns: SETTINGS_NS,
          ops: [{ op: "set", path: [BLOCK_NESTED_DELEGATION_FIELD], value: enabled }],
          expectedRevision: catalogView.revision ?? snapshot.revision,
        });
        if (!response.result?.ok) {
          setPolicyError(response.result?.error?.message || "无法更新嵌套委派策略。请刷新后重试。");
          return;
        }
        await controller.refreshCatalog();
      };

      if (loading) {
        return React.createElement("div", { style: style.page },
          React.createElement("p", { style: style.hint }, "正在加载子 Agent…"));
      }

      if (catalogFailed) {
        return React.createElement("div", { style: style.page },
          React.createElement("h2", { style: style.title }, "子 Agent"),
          React.createElement("p", { style: style.notice }, catalogView.catalogError || "子 Agent 目录加载失败，无法在此页面管理定义。请刷新后重试。"));
      }

      if (unavailable) {
        return React.createElement("div", { style: style.page },
          React.createElement("p", { style: style.notice }, "此连接上子 Agent 设置不可用：Host 设置仅限 loopback，因此此页面无法保存定义。"));
      }

      if (readOnly) {
        return React.createElement("div", { style: style.page },
          React.createElement("h2", { style: style.title }, "子 Agent"),
          React.createElement("p", { style: style.notice }, "子 Agent 设置为只读。已保存的专业子 Agent 仍可使用，但此页面无法保存更改。"));
      }

      if (view === "list") {
        const header = React.createElement("div", { style: style.header },
          React.createElement("div", null,
            React.createElement("h2", { style: style.title }, "子 Agent"),
            React.createElement("p", { style: style.pageIntro }, "管理可复用的专业子 Agent 定义，供 delegate_agent 委派使用。")),
          React.createElement("div", { style: style.headerActions },
            React.createElement("button", {
              style: { ...style.button, ...style.iconButton },
              "aria-label": "刷新",
              title: "刷新",
              onClick: () => { void controller.refreshCatalog(); },
            }, React.createElement(Icon, { name: "refresh" }), "刷新"),
            React.createElement("button", { style: { ...style.button, ...style.primary }, onClick: () => {
              setDraft(newEmptyDraft());
              setErrors({});
              setFormError(null);
              setView("editor");
            } }, "新建")));

        const delegateWarning = catalogView.delegateStatus?.state === "degraded"
          ? React.createElement("div", { style: { ...style.notice, background: "var(--dsw-alias-state-warning-bg, #fffaeb)", border: "1px solid var(--dsw-alias-state-warning-border, #fec84b)", color: "var(--dsw-alias-state-warning-fg, #b54708)" } },
            React.createElement("p", { style: { margin: 0, fontSize: "13px", lineHeight: "20px" } },
              catalogView.delegateStatus?.detail || "委派工具未完整激活，请重启 dsh 恢复。"))
          : null;

        const policy = React.createElement("div", { style: style.policyBox },
          React.createElement("label", { style: style.check },
            React.createElement("input", {
              type: "checkbox",
              style: { accentColor: "var(--dsw-alias-label-primary, #101828)" },
              checked: catalogView.blockNestedDelegation === true,
              onChange: (event) => { void mutatePolicy(event.target.checked); },
            }),
            React.createElement("span", null, "禁止嵌套委派")),
          React.createElement("p", { style: style.hint }, "开启后，子 Agent 不能再创建新的子 Agent（subagent / subagent_fork）；根 Agent 不受影响。"),
          policyError ? React.createElement("span", { style: style.error }, policyError) : null);

        const notice = catalogView.recoveryNotice
          ? React.createElement("p", { style: style.notice }, catalogView.recoveryNotice)
          : formError
            ? React.createElement("p", { style: style.notice }, formError)
            : null;

        const list = definitions.length === 0
          ? React.createElement("p", { style: style.hint }, "还没有已保存的专业子 Agent。创建一个后，delegate_agent 即可使用这个可复用角色。")
          : React.createElement("ul", { style: style.list },
            definitions.map((definition) => React.createElement("li", {
              key: definition.id,
              style: { ...style.row, ...(isEnabled(definition) ? {} : style.rowDisabled) },
            },
              React.createElement("div", { style: style.rowMain },
                React.createElement("div", { style: style.rowTitleLine },
                  React.createElement("p", { style: style.rowName }, definition.name),
                  React.createElement("div", { style: style.badges },
                    isPreset(definition)
                      ? React.createElement("span", { style: style.badge }, "预置")
                      : null,
                    React.createElement("span", { style: style.badge }, modelBadge(definition.model)),
                    React.createElement("span", { style: style.badge }, toolsBadge(definition)),
                    React.createElement("span", { style: style.badge }, modesBadge(definition)))),
                React.createElement("p", { style: style.rowDescription }, definition.description)),
              React.createElement("div", { style: style.actions },
                React.createElement("label", { style: { ...style.check, fontSize: "12px" }, title: isEnabled(definition) ? "已启用" : "已禁用" },
                  React.createElement("input", {
                    type: "checkbox",
                    style: { accentColor: "var(--dsw-alias-label-primary, #101828)" },
                    checked: isEnabled(definition),
                    onChange: async () => {
                      const next = definitions.map((entry) => entry.id === definition.id
                        ? { ...entry, enabled: !isEnabled(entry) }
                        : entry);
                      await replaceCatalog(next, catalogView.revision ?? snapshot.revision);
                    },
                  }),
                  React.createElement("span", { style: style.visuallyHidden }, "启用")),
                React.createElement("button", {
                  style: { ...style.button, ...style.iconButton },
                  "aria-label": "编辑",
                  title: "编辑",
                  onClick: () => {
                    setDraft(clone(definition));
                    setErrors({});
                    setFormError(null);
                    setView("editor");
                  },
                }, React.createElement(Icon, { name: "edit" }), "编辑"),
                React.createElement("button", {
                  style: { ...style.button, ...style.iconButton },
                  "aria-label": "复制",
                  title: "复制",
                  onClick: () => {
                    const base = (definition.name || "专业子 Agent").replace(/\s+(?:copy|副本)(?:\s+\d+)?$/i, "");
                    const names = new Set(definitions.map((entry) => (entry.name || "").trim().toLocaleLowerCase()));
                    let candidate = `${base} 副本`;
                    let n = 2;
                    while (names.has(candidate.toLocaleLowerCase())) candidate = `${base} 副本 ${n++}`;
                    // A duplicate is a plain definition: the preset marker is
                    // not copied, so the copy can be deleted like any other.
                    const copy = { ...clone(definition), id: newId(), name: candidate, enabled: true };
                    delete copy.presetId;
                    setDraft(copy);
                    setErrors({});
                    setFormError(null);
                    setView("editor");
                  },
                }, React.createElement(Icon, { name: "copy" }), "复制"),
                isPreset(definition)
                  ? null
                  : React.createElement("button", {
                    style: { ...style.button, ...style.iconButton, ...style.danger },
                    "aria-label": "删除",
                    title: "删除",
                    onClick: () => setConfirmDelete(definition),
                  }, React.createElement(Icon, { name: "delete" }), "删除")))));

        const dialog = confirmDelete !== null
          ? React.createElement(DeleteDialog, {
            name: confirmDelete.name,
            onCancel: () => setConfirmDelete(null),
            onConfirm: async () => {
              const next = definitions.filter((entry) => entry.id !== confirmDelete.id);
              const result = await replaceCatalog(next, catalogView.revision ?? snapshot.revision);
              setConfirmDelete(null);
              if (result.ok) setView("list");
            },
          })
          : null;

        return React.createElement("div", { style: style.page }, header, delegateWarning, policy, notice, list, dialog);
      }

      const allDefinitions = definitions;
      const editingExisting = draft?.id && allDefinitions.some((definition) => definition.id === draft.id);

      const updateField = (patch) => setDraft((current) => ({ ...current, ...patch }));
      const setTool = (id, selected) => {
        setDraft((current) => {
          const tools = new Set(current.tools || []);
          if (selected) tools.add(id); else tools.delete(id);
          return { ...current, tools: [...tools] };
        });
      };

      const save = async () => {
        const fieldErrors = validateDraft(draft, allDefinitions);
        if (Object.keys(fieldErrors).length > 0) {
          setErrors(fieldErrors);
          return;
        }
        const candidate = {
          id: draft.id,
          // The preset marker must survive an edit-save; it is only removed
          // by duplication, where the copy becomes a plain definition.
          ...(isPreset(draft) ? { presetId: draft.presetId } : {}),
          name: trimText(draft.name, 120),
          description: trimText(draft.description, 2000),
          systemPrompt: draft.systemPrompt,
          model: draft.model?.kind === "concrete"
            ? { kind: "concrete", provider: draft.model.provider, model: draft.model.model }
            : { kind: "parent" },
          context: draft.context,
          tools: normalizeTools(draft.tools),
          modes: [...new Set([...(draft.modes || []), "standard"].filter((mode) => MODE_OPTIONS.some((entry) => entry.id === mode)))],
          inheritTools: draft.inheritTools !== false,
          enabled: draft.enabled !== false,
        };
        const next = [
          ...allDefinitions.filter((definition) => definition.id !== candidate.id),
          candidate,
        ].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        if (snapshot.writable === false) {
          setFormError("此连接上设置为只读。");
          return;
        }
        setFormError(null);
        const result = await replaceCatalog(next, catalogView.revision ?? snapshot.revision);
        if (!result.ok) return;
        setView("list");
        setDraft(null);
        setErrors({});
      };

      const back = React.createElement("button", {
        style: style.backLink,
        onClick: () => { setView("list"); setDraft(null); setErrors({}); setFormError(null); },
      }, "← 返回");

      const title = React.createElement("h2", { style: style.title }, editingExisting ? "编辑子 Agent" : "新建子 Agent");

      const identityRow = React.createElement("div", { style: style.identityRow },
        React.createElement("div", { style: style.field },
          React.createElement("label", { style: style.label, htmlFor: "subagent-name" }, "名称"),
          React.createElement("input", { id: "subagent-name", style: style.input, value: draft?.name || "", onChange: (event) => updateField({ name: event.target.value }), placeholder: "代码审查员" }),
          errors.name ? React.createElement("span", { style: style.error }, errors.name) : null),
        React.createElement("div", { style: style.field },
          React.createElement("label", { style: style.label, htmlFor: "subagent-model" }, "模型"),
          React.createElement(ModelSelect, { id: "subagent-model", models, value: draft?.model, onChange: (model) => updateField({ model }) }),
          errors.model ? React.createElement("span", { style: style.error }, errors.model) : null),
        React.createElement("div", { style: style.field },
          React.createElement("label", { style: style.label, htmlFor: "subagent-context" }, "上下文来源"),
          React.createElement("select", { id: "subagent-context", style: style.input, value: draft?.context || "fresh", onChange: (event) => updateField({ context: event.target.value }) },
            React.createElement("option", { value: "fresh" }, "全新上下文"),
            React.createElement("option", { value: "inherit" }, "继承对话")),
          errors.context ? React.createElement("span", { style: style.error }, errors.context) : null));

      const descriptionField = React.createElement("div", { style: style.field },
        React.createElement("label", { style: style.label, htmlFor: "subagent-description" }, "描述"),
        React.createElement("textarea", { id: "subagent-description", style: style.textarea, rows: 3, value: draft?.description || "", onChange: (event) => updateField({ description: event.target.value }), placeholder: "在需要检查代码正确性、安全性和可维护性时使用。" }),
        errors.description ? React.createElement("span", { style: style.error }, errors.description) : null);

      const modesField = React.createElement("div", { style: style.field },
        React.createElement("span", { style: style.label }, "可用模式"),
        React.createElement("p", { style: style.hint }, "父 Agent 委派时可从勾选的模式中选择一种运行该子 Agent；标准模式始终可用。"),
        React.createElement("div", { style: style.modeGroup },
          MODE_OPTIONS.map((mode) => {
            const selected = (draft?.modes || []).includes(mode.id);
            return React.createElement("label", {
              key: mode.id,
              style: {
                ...style.modePill,
                ...(selected ? style.modePillChecked : {}),
                ...(mode.locked ? style.modePillDisabled : {}),
              },
            },
              React.createElement("input", {
                type: "checkbox",
                style: style.visuallyHidden,
                checked: selected,
                disabled: mode.locked,
                onChange: (event) => {
                  const modes = new Set(draft?.modes || []);
                  if (event.target.checked) modes.add(mode.id); else modes.delete(mode.id);
                  modes.add("standard");
                  updateField({ modes: [...modes] });
                },
              }),
              React.createElement("span", null, mode.label));
          })),
        errors.modes ? React.createElement("span", { style: style.error }, errors.modes) : null);

      const toolsField = React.createElement("div", { style: style.field },
        React.createElement("span", { style: style.label }, "工具"),
        React.createElement("div", { style: style.radioRow },
          React.createElement("label", { style: style.check },
            React.createElement("input", {
              type: "radio",
              name: "tool-access",
              checked: draft?.inheritTools !== false,
              onChange: () => updateField({ inheritTools: true }),
            }),
            React.createElement("span", null, "继承父 Agent 工具")),
          React.createElement("label", { style: style.check },
            React.createElement("input", {
              type: "radio",
              name: "tool-access",
              checked: draft?.inheritTools === false,
              onChange: () => updateField({ inheritTools: false }),
            }),
            React.createElement("span", null, "自定义可用工具"))),
        draft?.inheritTools !== false
          ? React.createElement("p", { style: style.hint }, "继承父 Agent 的常规工具；子 Agent 创建与控制工具不会自动继承。套娃由列表页的「禁止嵌套委派」统一控制。")
          : React.createElement(ToolPicker, {
            selected: new Set(draft?.tools || []),
            onToggle: setTool,
          }),
        errors.tools ? React.createElement("span", { style: style.error }, errors.tools) : null,
        errors.inheritTools ? React.createElement("span", { style: style.error }, errors.inheritTools) : null);

      const systemPromptField = React.createElement("div", { style: style.field },
        React.createElement("label", { style: style.label, htmlFor: "subagent-system-prompt" }, "系统 Prompt"),
        React.createElement("textarea", { id: "subagent-system-prompt", style: { ...style.textarea, ...style.promptArea }, rows: 8, value: draft?.systemPrompt || "", onChange: (event) => updateField({ systemPrompt: event.target.value }), placeholder: "你是一名细心的代码审查员…" }),
        errors.systemPrompt ? React.createElement("span", { style: style.error }, errors.systemPrompt) : null);

      const footer = React.createElement("div", { style: style.formFooter },
        editingExisting && !isPreset(draft)
          ? React.createElement("button", {
            style: { ...style.button, ...style.danger },
            onClick: () => setConfirmDelete(allDefinitions.find((entry) => entry.id === draft.id)),
          }, "删除")
          : React.createElement("span", null),
        React.createElement("div", { style: style.formActions },
          React.createElement("button", { style: style.button, onClick: () => { setView("list"); setDraft(null); setErrors({}); setFormError(null); } }, "取消"),
          React.createElement("button", {
            style: { ...style.button, ...style.primary },
            disabled: !snapshot.writable || !draft?.name?.trim() || !draft?.description?.trim() || !draft?.systemPrompt?.trim(),
            onClick: save,
          }, "保存")));

      const dialog = confirmDelete !== null
        ? React.createElement(DeleteDialog, {
          name: confirmDelete.name,
          onCancel: () => setConfirmDelete(null),
          onConfirm: async () => {
            const next = allDefinitions.filter((entry) => entry.id !== confirmDelete.id);
            const result = await replaceCatalog(next, catalogView.revision ?? snapshot.revision);
            setConfirmDelete(null);
            if (result.ok) {
              setView("list");
              setDraft(null);
            }
          },
        })
        : null;

      return React.createElement("div", { style: style.page },
        back,
        title,
        React.createElement("div", { style: style.card },
          identityRow,
          descriptionField,
          modesField,
          toolsField,
          systemPromptField,
          formError ? React.createElement("p", { style: style.notice }, formError) : null,
          footer),
        dialog);
    }

    function ModelSelect({ id, models, value, onChange }) {
      const selected = value?.kind === "concrete" ? JSON.stringify({ provider: value.provider, model: value.model }) : "parent";
      const options = [];
      for (const group of models.groups || []) {
        options.push(React.createElement("optgroup", { key: group.id, label: group.name },
          (group.models || []).map((model) => React.createElement("option", {
            key: `${group.id}/${model.id}`,
            value: JSON.stringify({ provider: group.id, model: model.id }),
          }, model.name))));
      }
      return React.createElement("select", {
        id,
        style: style.input,
        value: selected,
        onChange: (event) => {
          if (event.target.value === "parent") {
            onChange({ kind: "parent" });
            return;
          }
          try {
            const parsed = JSON.parse(event.target.value);
            onChange({ kind: "concrete", provider: parsed.provider, model: parsed.model });
          } catch {}
        },
      },
        React.createElement("option", { value: "parent" }, "父模型"),
        options);
    }

    function ToolPicker({ selected, onToggle }) {
      return React.createElement("div", { style: style.picker },
        TOOL_GROUPS.map((group) => {
          const entries = TOOL_IDS.filter((id) => TOOL_OPTIONS[id].group === group);
          if (entries.length === 0) return null;
          return React.createElement("div", { key: group, style: style.field },
            React.createElement("p", { style: style.pickerGroup }, group),
            React.createElement("div", { style: style.pickerGroupItems },
              entries.map((id) => React.createElement("label", { key: id, style: style.check },
                React.createElement("input", {
                  type: "checkbox",
                  style: { accentColor: "var(--dsw-alias-label-primary, #101828)", marginTop: 3 },
                  checked: selected.has(id),
                  onChange: (event) => onToggle(id, event.target.checked),
                }),
                React.createElement("span", null,
                  TOOL_OPTIONS[id].label,
                  TOOL_OPTIONS[id].hint
                    ? React.createElement("span", { style: { ...style.hint, display: "block" } }, TOOL_OPTIONS[id].hint)
                    : null)))));
        }));
    }

    function DeleteDialog({ name, onCancel, onConfirm }) {
      return React.createElement("div", {
        style: style.modalOverlay,
        onClick: onCancel,
      },
        React.createElement("div", {
          style: style.modalCard,
          role: "alertdialog",
          "aria-modal": "true",
          "aria-labelledby": "subagent-delete-title",
          onClick: (event) => event.stopPropagation(),
        },
          React.createElement("p", { id: "subagent-delete-title", style: style.modalText }, `删除“${name}”？现有子 Agent 实例会继续工作；这只会影响未来的委派。`),
          React.createElement("div", { style: { ...style.formActions, marginTop: "16px" } },
            React.createElement("button", { style: style.button, onClick: onCancel }, "取消"),
            React.createElement("button", { style: { ...style.button, ...style.danger }, onClick: onConfirm }, "删除"))));
    }

    function apply(ctx, options = {}) {
      const scope = ctx.settingsScope.bind({
        namespace: SETTINGS_NS,
        decode(section) {
          return section && typeof section === 'object' && !Array.isArray(section) ? section : undefined;
        },
      });
      const connection = ctx.get("connection");
      if (!connection) throw new Error("dsh-custom-subagents: client requires ctx.connection");
      const remote = ctx.get("remote");
      const catalogState = { api: null, status: "idle", error: null, dispose: undefined };
      if (remote) catalogState.status = "loading";
      const controller = createController(scope, connection.api, () => catalogState, {
        pollIntervalMs: options?.pollIntervalMs,
      });
      if (remote) {
        catalogState.status = "loading";
        // Mount first: `$mount(contribution)` installs the generated
        // descriptors and makes the `remote.<namespace>` Cordis child Service
        // available. Only then can we inject that service and bind the
        // concrete methods — the inject body runs once the namespace exists.
        ctx.effect(async () => {
          let dispose
          try {
            const contribution = TYPERT_REMOTE;
            dispose = await remote.$mount(contribution);
            catalogState.dispose = dispose;
          } catch (error) {
            catalogState.status = "failed";
            catalogState.error = error?.message || String(error);
            console.warn("dsh-custom-subagents: remote contribution unavailable", error);
            return;
          }
          ctx.inject(["remote.subagentCatalog"], (injected) => {
            try {
              const service = injected.get("remote.subagentCatalog");
              catalogState.api = {
                list: () => service.list(),
                replace: (definitions, expectedRevision) => service.replace({
                  definitions,
                  expectedRevision,
                }),
              };
              catalogState.status = "ready";
              // The controller may have been created while the Remote was
              // still mounting; a stale loading/pending snapshot must be
              // replaced with the fresh catalog now that it is available.
              void controller.refreshCatalog();
            } catch (error) {
              catalogState.status = "failed";
              catalogState.error = error?.message || String(error);
              console.warn("dsh-custom-subagents: remote contribution unavailable", error);
              void controller.refreshCatalog();
            }
            return () => {
              catalogState.api = null;
              catalogState.status = "idle";
            };
          });
          // The mounting effect owns the `$mount` disposer: on page unload,
          // HMR, or fiber restart it is called exactly once so the Remote
          // namespace is released cleanly.
          return () => {
            if (catalogState.dispose) {
              const d = catalogState.dispose;
              catalogState.dispose = undefined;
              try {
                d();
              } catch {
                // Disposer failure during teardown is non-fatal.
              }
            }
            catalogState.api = null;
            catalogState.status = "idle";
          };
        }, "dsh-custom-subagents: catalog remote mount");
      }
      ctx.effect(() => controller.close, "dsh-custom-subagents: settings controller teardown");
      const injected = () => ({ controller, scope, catalog: catalogState.api, catalogState, api: connection.api });
      ctx.slots.inject("settings.section", () => ctx.slots.register({
        name: "settings.section",
        id: "subagents",
        order: 30,
        label: () => "子 Agent",
        inject: injected,
      }, SubagentsSection));
    }

export { apply }
