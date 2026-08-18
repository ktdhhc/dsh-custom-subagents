window.__ModuleLoader__.load({
  id: "dsh-custom-subagents",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");

    const SETTINGS_NS = "custom-subagents";
    const DEFINITIONS_FIELD = "definitions";
    const CAPABILITIES = {
      read_files: { label: "Read files", group: "Files", writes: false },
      search_files: { label: "Search files", group: "Files", writes: false },
      edit_files: { label: "Edit files", group: "Files", writes: true },
      run_commands: { label: "Run commands", group: "Shell", writes: true },
      web_search: { label: "Web search", group: "Internet", writes: false },
      load_skills: { label: "Skills", group: "Skills", writes: false },
      create_subagents: { label: "Create subagents", group: "Agents", writes: false },
    };
    const CAPABILITY_IDS = Object.keys(CAPABILITIES);
    const CAPABILITY_GROUPS = ["Files", "Shell", "Internet", "Skills", "Agents"];
    const MODE_OPTIONS = [
      { id: "standard", label: "标准模式", locked: true },
      { id: "code", label: "PTC 模式", locked: false },
      { id: "cordis", label: "创造模式", locked: false },
    ];

    const inject = ["slots", "settingsScope", "connection", "remote"];

    const style = {
      page: { padding: "4px 2px 20px", display: "flex", flexDirection: "column", gap: "20px", maxWidth: "720px" },
      header: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" },
      title: { fontSize: "18px", fontWeight: 600, margin: 0, color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))" },
      button: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px", padding: "0 10px", minHeight: "28px", borderRadius: "14px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", background: "transparent", cursor: "pointer", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))", fontSize: "12px", lineHeight: "18px", fontFamily: "inherit" },
      primary: { background: "var(--dsw-alias-label-primary, #101828)", color: "var(--dsw-alias-bg-layer-1, #fff)", border: "none", borderRadius: "18px", padding: "0 14px", minHeight: "28px", fontSize: "14px", lineHeight: "22px" },
      danger: { color: "var(--dsw-alias-state-error-primary, #b42318)", borderColor: "rgba(180,35,24,0.3)" },
      list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
      row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", padding: "12px 0" },
      rowMain: { minWidth: 0, flex: 1 },
      rowName: { fontSize: "14px", lineHeight: "22px", fontWeight: 500, margin: 0, color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))" },
      rowDescription: { fontSize: "12px", lineHeight: "18px", color: "var(--dsw-alias-label-tertiary, var(--ds-text-muted, #667085))", margin: "2px 0 0", whiteSpace: "pre-wrap" },
      rowMeta: { fontSize: "12px", lineHeight: "18px", color: "var(--dsw-alias-label-tertiary, var(--ds-text-muted, #667085))", marginTop: "4px" },
      actions: { display: "flex", gap: "6px", flexShrink: 0 },
      field: { display: "flex", flexDirection: "column", gap: "6px" },
      label: { fontSize: "14px", lineHeight: "22px", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))" },
      hint: { color: "var(--dsw-alias-label-tertiary, var(--ds-text-muted, #667085))", fontSize: "12px", lineHeight: "18px" },
      input: { boxSizing: "border-box", width: "100%", minHeight: "32px", padding: "0 10px", borderRadius: "8px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", background: "var(--dsw-alias-bg-layer-1, #fff)", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))", font: "inherit", fontSize: "14px", lineHeight: "22px" },
      textarea: { boxSizing: "border-box", width: "100%", minHeight: "100px", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", background: "var(--dsw-alias-bg-layer-1, #fff)", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))", font: "inherit", fontSize: "14px", lineHeight: "22px", resize: "vertical" },
      error: { color: "var(--dsw-alias-state-error-primary, #b42318)", fontSize: "12px", lineHeight: "18px" },
      notice: { padding: "8px 12px", borderRadius: "8px", background: "var(--dsw-alias-interactive-bg-hover, #f2f4f7)", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))", fontSize: "13px", lineHeight: "20px" },
      picker: { display: "flex", flexDirection: "column", gap: "12px", padding: "12px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", borderRadius: "12px", background: "var(--dsw-alias-bg-layer-1, #fff)" },
      pickerGroup: { margin: "6px 0 2px", fontWeight: 500, fontSize: "12px", lineHeight: "18px", color: "var(--dsw-alias-label-tertiary, var(--ds-text-muted, #667085))" },
      pickerGroupItems: { display: "flex", flexWrap: "wrap", gap: "8px 16px" },
      check: { display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", lineHeight: "22px", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))" },
      formActions: { display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "4px" },
      modeGroup: { display: "flex", flexWrap: "wrap", gap: "8px" },
      modePill: { display: "inline-flex", alignItems: "center", gap: "6px", padding: "0 12px", minHeight: "28px", borderRadius: "18px", border: "1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.1))", background: "var(--dsw-alias-interactive-bg-hover, #f5f6f7)", cursor: "pointer", fontSize: "13px", lineHeight: "18px", color: "var(--dsw-alias-label-primary, var(--ds-text, #101828))" },
      modePillChecked: { background: "var(--dsw-alias-label-primary, #101828)", color: "var(--dsw-alias-bg-layer-1, #fff)", borderColor: "transparent" },
      modePillDisabled: { opacity: 0.55, cursor: "not-allowed" },
      visuallyHidden: { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
    };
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
        capabilities: [],
        modes: ["standard"],
        inheritTools: true,
      };
    }

    function clone(value) {
      return JSON.parse(JSON.stringify(value));
    }

    function normalizeCapabilities(value) {
      return [...new Set(Array.isArray(value) ? value : [])].filter((id) => CAPABILITY_IDS.includes(id));
    }

    function trimText(value, max) {
      return typeof value === "string" ? value.trim().slice(0, max) : "";
    }

    function modelLabel(model) {
      if (!model || model.kind === "parent" || model.kind === undefined) return "父模型";
      return `${model.provider}/${model.model}`;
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

    function createController(scope, api, catalog) {
      let snapshot = scope.getSnapshot();
      let models = { status: "idle", groups: [], failures: [], error: null };
      let catalogView = { status: "loading", definitions: [], revision: undefined, recoveryNotice: null };
      let view = { snapshot, models, catalog: catalogView };
      const listeners = new Set();
      let generation = 0;

      const emit = () => {
        view = { snapshot, models, catalog: catalogView };
        for (const listener of [...listeners]) {
          try { listener(); } catch {}
        }
      };

      const offScope = scope.subscribe(() => {
        snapshot = scope.getSnapshot();
        emit();
        void refreshCatalog();
      });

      async function refreshCatalog() {
        if (!catalog || snapshot.status !== "ready" || snapshot.mode !== "host") {
          catalogView = {
            status: snapshot.status === "loading" ? "loading" : "ready",
            definitions: sortedDefinitions(snapshot.value?.definitions),
            revision: snapshot.revision,
            recoveryNotice: null,
          };
          emit();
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
          };
          emit();
          return;
        }
        if (generation !== current) return;
        if (!result.ok) {
          catalogView = {
            status: "ready",
            definitions: sortedDefinitions(snapshot.value?.definitions),
            revision: snapshot.revision,
            recoveryNotice: null,
          };
          emit();
          return;
        }
        catalogView = {
          status: "ready",
          definitions: sortedDefinitions(result.value.definitions),
          revision: result.value.revision,
          recoveryNotice: result.value.recoveryNotice ?? null,
        };
        emit();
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
        close() {
          listeners.clear();
          offScope();
        },
      };
      return controller;
    }

    function SubagentsSection(props) {
      const { controller, scope, catalog } = props;
      const { snapshot, models, catalog: catalogView } = React.useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
      const [view, setView] = React.useState("list");
      const [draft, setDraft] = React.useState(null);
      const [errors, setErrors] = React.useState({});
      const [formError, setFormError] = React.useState(null);
      const [savedNotice, setSavedNotice] = React.useState(false);
      const [pickerOpen, setPickerOpen] = React.useState(false);
      const [confirmDelete, setConfirmDelete] = React.useState(null);

      React.useEffect(() => {
        if (!savedNotice) return undefined;
        const timer = setTimeout(() => setSavedNotice(false), 1800);
        return () => clearTimeout(timer);
      }, [savedNotice]);

      const definitions = catalogView.definitions ?? [];
      const unavailable = snapshot.status === "unavailable" || snapshot.mode !== "host";
      const readOnly = snapshot.status === "ready" && snapshot.writable === false;
      const loading = snapshot.status === "loading" || catalogView.status === "loading";

      if (loading) {
        return React.createElement("div", { style: style.page },
          React.createElement("p", { style: style.hint }, "正在加载子 Agent…"));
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
          React.createElement("h2", { style: style.title }, "子 Agent"),
          React.createElement("button", { style: { ...style.button, ...style.primary }, onClick: () => {
            setDraft(newEmptyDraft());
            setErrors({});
            setFormError(null);
            setView("editor");
          } }, "新建"));

        const notice = savedNotice
          ? React.createElement("p", { style: style.notice }, "已保存。新的委派将使用此定义。")
          : catalogView.recoveryNotice
            ? React.createElement("p", { style: style.notice }, catalogView.recoveryNotice)
            : null;

        const list = definitions.length === 0
          ? React.createElement("p", { style: style.hint }, "还没有已保存的专业子 Agent。创建一个后，delegate_agent 即可使用这个可复用角色。")
          : React.createElement("ul", { style: style.list },
            definitions.map((definition) => React.createElement("li", { key: definition.id, style: style.row },
              React.createElement("div", { style: style.rowMain },
                React.createElement("p", { style: style.rowName }, definition.name),
                React.createElement("p", { style: style.rowDescription }, definition.description),
                React.createElement("p", { style: style.rowMeta }, `${modelLabel(definition.model)} · ${definition.inheritTools === false ? `${(definition.capabilities || []).length} 项工具能力` : '继承父 Agent 工具'} · ${(definition.modes || []).map((id) => MODE_OPTIONS.find((entry) => entry.id === id)?.label || id).join('、')}`)),
              React.createElement("div", { style: style.actions },
                React.createElement("button", { style: style.button, onClick: () => {
                  setDraft(clone(definition));
                  setErrors({});
                  setFormError(null);
                  setView("editor");
                } }, "编辑"),
                React.createElement("button", { style: style.button, onClick: () => {
                  const base = (definition.name || "专业子 Agent").replace(/\s+(?:copy|副本)(?:\s+\d+)?$/i, "");
                  const names = new Set(definitions.map((entry) => (entry.name || "").trim().toLocaleLowerCase()));
                  let candidate = `${base} 副本`;
                  let n = 2;
                  while (names.has(candidate.toLocaleLowerCase())) candidate = `${base} 副本 ${n++}`;
                  setDraft({ ...clone(definition), id: newId(), name: candidate });
                  setErrors({});
                  setFormError(null);
                  setView("editor");
                } }, "复制"),
                React.createElement("button", { style: { ...style.button, ...style.danger }, onClick: () => setConfirmDelete(definition) }, "删除")))));

        const dialog = confirmDelete !== null
          ? React.createElement(DeleteDialog, {
            name: confirmDelete.name,
            onCancel: () => setConfirmDelete(null),
            onConfirm: async () => {
              const next = definitions.filter((entry) => entry.id !== confirmDelete.id);
              if (!catalog) {
                setFormError("此连接上子 Agent 目录不可用。");
                setConfirmDelete(null);
                return;
              }
              const result = await catalog.replace(next, catalogView.revision);
              if (!result.ok) {
                if (result.error.code === "catalog-conflict") {
                  setFormError("此定义已在其他标签页中更改。请重新加载后重试。");
                } else {
                  setFormError(result.error.message || "删除未生效。请重新加载后重试。");
                }
                setConfirmDelete(null);
                return;
              }
              await controller.refreshCatalog();
              setConfirmDelete(null);
              setView("list");
            },
          })
          : null;

        return React.createElement("div", { style: style.page }, header, notice, list, dialog);
      }

      const allDefinitions = definitions;
      const capabilityCount = (draft?.capabilities || []).length;

      const updateField = (patch) => setDraft((current) => ({ ...current, ...patch }));
      const setCapability = (id, selected) => {
        setDraft((current) => {
          const capabilities = new Set(current.capabilities || []);
          if (selected) capabilities.add(id); else capabilities.delete(id);
          return { ...current, capabilities: [...capabilities] };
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
          name: trimText(draft.name, 120),
          description: trimText(draft.description, 2000),
          systemPrompt: draft.systemPrompt,
          model: draft.model?.kind === "concrete"
            ? { kind: "concrete", provider: draft.model.provider, model: draft.model.model }
            : { kind: "parent" },
          context: draft.context,
          capabilities: normalizeCapabilities(draft.capabilities),
          modes: [...new Set([...(draft.modes || []), "standard"].filter((mode) => MODE_OPTIONS.some((entry) => entry.id === mode)))],
          inheritTools: draft.inheritTools !== false,
        };
        const next = [
          ...allDefinitions.filter((definition) => definition.id !== candidate.id),
          candidate,
        ].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        const beforeRevision = catalogView.revision ?? snapshot.revision;
        if (snapshot.writable === false) {
          setFormError("此连接上设置为只读。");
          return;
        }
        if (!catalog) {
          setFormError("此连接上子 Agent 目录不可用。");
          return;
        }
        setFormError(null);
        const result = await catalog.replace(next, beforeRevision);
        if (!result.ok) {
          if (result.error.code === "catalog-conflict") {
            setFormError("此定义已在其他标签页中更改。请重新加载后重试保存。");
          } else {
            setFormError(result.error.message || "保存被服务器拒绝。请检查字段后重试。");
          }
          return;
        }
        await controller.refreshCatalog();
        setSavedNotice(true);
        setView("list");
        setDraft(null);
        setErrors({});
      };

      const header = React.createElement("div", { style: style.header },
        React.createElement("h2", { style: style.title }, draft?.id && allDefinitions.some((definition) => definition.id === draft.id) ? "编辑子 Agent" : "新建子 Agent"),
        React.createElement("button", { style: style.button, onClick: () => { setView("list"); setDraft(null); setErrors({}); setFormError(null); } }, "取消"));

      const nameField = React.createElement("div", { style: style.field },
        React.createElement("label", { style: style.label, htmlFor: "subagent-name" }, "名称"),
        React.createElement("input", { id: "subagent-name", style: style.input, value: draft?.name || "", onChange: (event) => updateField({ name: event.target.value }), placeholder: "代码审查员" }),
        errors.name ? React.createElement("span", { style: style.error }, errors.name) : null);

      const descriptionField = React.createElement("div", { style: style.field },
        React.createElement("label", { style: style.label, htmlFor: "subagent-description" }, "描述"),
        React.createElement("textarea", { id: "subagent-description", style: style.textarea, rows: 3, value: draft?.description || "", onChange: (event) => updateField({ description: event.target.value }), placeholder: "在需要检查代码正确性、安全性和可维护性时使用。" }),
        errors.description ? React.createElement("span", { style: style.error }, errors.description) : null);

      const systemPromptField = React.createElement("div", { style: style.field },
        React.createElement("label", { style: style.label, htmlFor: "subagent-system-prompt" }, "系统 Prompt"),
        React.createElement("textarea", { id: "subagent-system-prompt", style: style.textarea, rows: 5, value: draft?.systemPrompt || "", onChange: (event) => updateField({ systemPrompt: event.target.value }), placeholder: "你是一名细心的代码审查员…" }),
        errors.systemPrompt ? React.createElement("span", { style: style.error }, errors.systemPrompt) : null);

      const modelField = React.createElement("div", { style: style.field },
        React.createElement("label", { style: style.label, htmlFor: "subagent-model" }, "模型"),
        React.createElement(ModelSelect, { id: "subagent-model", models, value: draft?.model, onChange: (model) => updateField({ model }) }),
        errors.model ? React.createElement("span", { style: style.error }, errors.model) : null);

      const contextField = React.createElement("div", { style: style.field },
        React.createElement("label", { style: style.label, htmlFor: "subagent-context" }, "上下文"),
        React.createElement("select", { id: "subagent-context", style: style.input, value: draft?.context || "fresh", onChange: (event) => updateField({ context: event.target.value }) },
          React.createElement("option", { value: "fresh" }, "全新上下文"),
          React.createElement("option", { value: "inherit" }, "继承对话")),
        errors.context ? React.createElement("span", { style: style.error }, errors.context) : null);

      const modesField = React.createElement("div", { style: style.field },
        React.createElement("span", { style: style.label }, "模式"),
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

      const inheritToolsField = React.createElement("label", { style: style.check },
        React.createElement("input", {
          type: "checkbox",
          style: { accentColor: "var(--dsw-alias-label-primary, #101828)" },
          checked: draft?.inheritTools !== false,
          onChange: (event) => updateField({ inheritTools: event.target.checked }),
        }),
        React.createElement("span", null, "工具继承父 Agent"));

      const toolsField = React.createElement("div", { style: style.field },
        React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
          React.createElement("span", { style: style.label }, "工具"),
          draft?.inheritTools === false ? React.createElement("button", {
            style: style.button,
            onClick: () => setPickerOpen((open) => !open),
          }, "编辑") : null),
        inheritToolsField,
        draft?.inheritTools !== false
          ? React.createElement("p", { style: style.hint }, "继承父 Agent 的常规工具；子 Agent 创建与控制工具不会自动继承。")
          : React.createElement("p", { style: style.hint }, capabilityCount === 0
            ? "未选择工具能力"
            : (draft?.capabilities || []).map((id) => CAPABILITIES[id]?.label || id).join(", ")),
        draft?.inheritTools === false && pickerOpen ? React.createElement(CapabilityPicker, {
          selected: new Set(draft?.capabilities || []),
          onToggle: setCapability,
          onClose: () => setPickerOpen(false),
        }) : null,
        errors.capabilities ? React.createElement("span", { style: style.error }, errors.capabilities) : null,
        errors.inheritTools ? React.createElement("span", { style: style.error }, errors.inheritTools) : null);

      const formActions = React.createElement("div", { style: style.formActions },
        React.createElement("button", { style: style.button, onClick: () => { setView("list"); setDraft(null); setErrors({}); setFormError(null); } }, "取消"),
        React.createElement("button", { style: { ...style.button, ...style.primary }, disabled: !snapshot.writable || !draft?.name?.trim() || !draft?.description?.trim() || !draft?.systemPrompt?.trim(), onClick: save }, "保存"));

      return React.createElement("div", { style: style.page },
        header,
        modesField,
        nameField,
        descriptionField,
        systemPromptField,
        modelField,
        contextField,
        toolsField,
        formError ? React.createElement("p", { style: style.notice }, formError) : null,
        formActions);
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

    function CapabilityPicker({ selected, onToggle, onClose }) {
      return React.createElement("div", { style: style.picker },
        CAPABILITY_GROUPS.map((group) => {
          const entries = CAPABILITY_IDS.filter((id) => CAPABILITIES[id].group === group);
          if (entries.length === 0) return null;
          return React.createElement("div", { key: group, style: style.field },
            React.createElement("p", { style: style.pickerGroup }, group),
            React.createElement("div", { style: style.pickerGroupItems },
              entries.map((id) => React.createElement("label", { key: id, style: style.check },
                React.createElement("input", {
                  type: "checkbox",
                  style: { accentColor: "var(--dsw-alias-label-primary, #101828)" },
                  checked: selected.has(id),
                  onChange: (event) => onToggle(id, event.target.checked),
                }),
                React.createElement("span", null, CAPABILITIES[id].label)))));
        }),
        React.createElement("div", { style: style.formActions },
          React.createElement("button", { style: style.button, onClick: onClose }, "完成")));
    }

    function DeleteDialog({ name, onCancel, onConfirm }) {
      return React.createElement("div", { style: style.picker },
        React.createElement("p", { style: { margin: 0 } }, `删除“${name}”？现有子 Agent 实例会继续工作；这只会影响未来的委派。`),
        React.createElement("div", { style: style.formActions },
          React.createElement("button", { style: style.button, onClick: onCancel }, "取消"),
          React.createElement("button", { style: { ...style.button, ...style.danger }, onClick: onConfirm }, "删除")));
    }

    function apply(ctx) {
      const scope = ctx.settingsScope.bind({
        namespace: SETTINGS_NS,
        decode(section) {
          return section && typeof section === 'object' && !Array.isArray(section) ? section : undefined;
        },
      });
      const connection = ctx.get("connection");
      if (!connection) throw new Error("dsh-custom-subagents: client requires ctx.connection");
      const remote = ctx.get("remote");
      let catalogApi = null;
      if (remote) {
        ctx.effect(async () => {
          let contribution;
          try {
            contribution = (await import("dsh-custom-subagents/remote")).default;
          } catch (error) {
            console.warn("dsh-custom-subagents: remote contribution unavailable", error);
            return () => {};
          }
          return await remote.$mount(contribution);
        }, "dsh-custom-subagents: catalog remote mount");
        catalogApi = {
          list: () => remote.subagentCatalog.list(),
          replace: (definitions, expectedRevision) => remote.subagentCatalog.replace({
            definitions,
            expectedRevision,
          }),
        };
      }
      const controller = createController(scope, connection.api, catalogApi);
      ctx.effect(() => controller.close, "dsh-custom-subagents: settings controller teardown");

      const injected = () => ({ controller, scope, catalog: catalogApi });
      ctx.slots.inject("settings.section", () => ctx.slots.register({
        name: "settings.section",
        id: "subagents",
        order: 30,
        label: () => "子 Agent",
        inject: injected,
      }, SubagentsSection));
    }

    exports.apply = apply;
    exports.inject = inject;
    exports.SETTINGS_NS = SETTINGS_NS;
    return module.exports;
  }
});
