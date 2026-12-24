/*
 * Rule guard settings surface. Plain browser module: React and the client
 * services come from the host module table, never from local node_modules.
 */
window.__ModuleLoader__.load({
  id: 'dsh-rule-guard',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useState } = React;

    const S = {
      zh: {
        eyebrow: 'RULE GUARD · 规则守卫',
        title: '规则与作用范围',
        lead: '规则会先扣住模型的推理、正文和拟发出的工具调用，再交由判定模型检查。违规则中止当前回合，引用规则原文和原因，并要求重新生成。',
        statusOn: '检查已启用',
        statusOff: '尚未生效',
        statusDisabled: '插件已停用',
        statusOnHint: '新增或修改的规则会从下一条主对话回复开始生效。',
        statusOffHint: '在下方添加第一条例规，或使用配置文件里的 ruleFiles / rulePrompt / 提示词来源。',
        statusDisabledHint: '插件总开关已关闭；仍可在这里整理规则，重新启用后才会检查。',
        loading: '正在读取规则…',
        retry: '重试',
        loadError: '读取规则失败',
        formNewKicker: '新增规则',
        formEditKicker: '编辑规则',
        formNewTitle: '写一条规则',
        formEditTitle: '修改这条规则',
        nameLabel: '规则名称（可选）',
        namePlaceholder: '例如：不泄露凭据',
        textLabel: '规则内容',
        textPlaceholder: '例如：不得在回复或工具调用中泄露任何密钥、令牌或密码；需要引用时使用占位符。',
        required: '必填',
        scopeLabel: '作用范围',
        scope_session: '会话',
        scope_agent: 'Agent',
        scope_all: '全部',
        scopeHelp_session: '只对选中的会话 ID 生效。',
        scopeHelp_agent: '按 Agent 预设生效：所有使用该预设的会话都会匹配。',
        scopeHelp_all: '对所有经过规则守卫的会话与 Agent 生效。',
        targetSession: '选择会话',
        targetAgent: '选择 Agent 预设',
        noSessions: '当前没有在线会话',
        noPresets: '没有可选的 Agent 预设',
        unavailable: '当前不可选',
        enabledLabel: '保存后立即启用',
        add: '添加规则',
        save: '保存修改',
        cancel: '取消编辑',
        listKicker: 'RULE LIBRARY',
        listTitle: '已保存的规则',
        listCount: '共 {n} 条，启用 {m} 条',
        empty: '还没有规则库规则。把一条要求写进左边，选择作用范围后保存。',
        ruleOn: '启用中',
        ruleOff: '已停用',
        edit: '编辑',
        enable: '启用',
        disable: '停用',
        delete: '删除',
        confirmDelete: '确定删除规则「{name}」吗？',
        savedNew: '规则已添加，下一条主对话回复开始生效。',
        savedEdit: '规则已更新。',
        savedOff: '规则已保存，当前为停用状态；启用后才会参与检查。',
        deleted: '规则已删除。',
        toggledOn: '规则已启用。',
        toggledOff: '规则已停用。',
        requestError: '无法连接规则守卫服务',
        staticOn: '配置文件来源：正在使用',
        staticOff: '配置文件来源：未配置',
        scopeBadgeSession: '会话',
        scopeBadgeAgent: 'Agent 预设',
        scopeBadgeAll: '全部',
        loadingLabel: '正在载入',
        ruleCountLabel: '条库规则',
      },
      en: {
        eyebrow: 'RULE GUARD',
        title: 'Rules and scope',
        lead: "Rules hold a model response's reasoning, visible text and proposed tool calls before release. A violation aborts the turn, cites the rule and asks the model to regenerate.",
        statusOn: 'Checking is active',
        statusOff: 'Not armed yet',
        statusDisabled: 'Plugin is disabled',
        statusOnHint: 'New or edited rules apply from the next main assistant reply.',
        statusOffHint: 'Add a first rule below, or use ruleFiles / rulePrompt / prompt sources in config.',
        statusDisabledHint: 'The master switch is off. You can still organise rules here; they only check after re-enabling.',
        loading: 'Loading rules…',
        retry: 'Retry',
        loadError: 'Could not load rules',
        formNewKicker: 'NEW RULE',
        formEditKicker: 'EDIT RULE',
        formNewTitle: 'Write a rule',
        formEditTitle: 'Edit this rule',
        nameLabel: 'Rule name (optional)',
        namePlaceholder: 'For example: Never reveal credentials',
        textLabel: 'Rule text',
        textPlaceholder: 'For example: Never reveal any real key, token or password in a reply or tool call; use placeholders instead.',
        required: 'Required',
        scopeLabel: 'Scope',
        scope_session: 'Session',
        scope_agent: 'Agent',
        scope_all: 'All',
        scopeHelp_session: 'Applies only to the selected session ID.',
        scopeHelp_agent: 'Matches an Agent preset: every session using that preset applies.',
        scopeHelp_all: 'Applies to every session and Agent checked by Rule guard.',
        targetSession: 'Choose a session',
        targetAgent: 'Choose an Agent preset',
        noSessions: 'No live sessions',
        noPresets: 'No Agent presets available',
        unavailable: 'currently unavailable',
        enabledLabel: 'Enable this rule after saving',
        add: 'Add rule',
        save: 'Save changes',
        cancel: 'Cancel edit',
        listKicker: 'RULE LIBRARY',
        listTitle: 'Saved rules',
        listCount: '{n} rules · {m} enabled',
        empty: 'No library rules yet. Write one on the left, choose its scope and save.',
        ruleOn: 'Enabled',
        ruleOff: 'Disabled',
        edit: 'Edit',
        enable: 'Enable',
        disable: 'Disable',
        delete: 'Delete',
        confirmDelete: 'Delete rule “{name}”?',
        savedNew: 'Rule added and active from the next main reply.',
        savedEdit: 'Rule updated.',
        savedOff: 'Rule saved but disabled; it only checks once enabled.',
        deleted: 'Rule deleted.',
        toggledOn: 'Rule enabled.',
        toggledOff: 'Rule disabled.',
        requestError: 'Cannot reach the Rule guard service',
        staticOn: 'Config sources: active',
        staticOff: 'Config sources: not configured',
        scopeBadgeSession: 'Session',
        scopeBadgeAgent: 'Agent preset',
        scopeBadgeAll: 'All',
        loadingLabel: 'Loading',
        ruleCountLabel: 'library rules',
      },
    };

    const CSS = `
.rg-panel { display:flex; flex-direction:column; gap:16px; width:100%; box-sizing:border-box; min-width:0; max-width:1000px; margin:0 auto; color:var(--dsw-alias-label-primary); font-size:14px; line-height:1.5; }
.rg-panel *, .rg-panel *::before, .rg-panel *::after { box-sizing:border-box; }
.rg-head { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; flex-wrap:wrap; }
.rg-head-copy { min-width:0; }
.rg-eyebrow { color:var(--dsw-alias-label-secondary); font-size:11px; font-weight:650; letter-spacing:.09em; text-transform:uppercase; margin-bottom:4px; }
.rg-panel h2 { margin:0 0 5px; font-size:20px; line-height:1.3; letter-spacing:-.01em; }
.rg-lead { margin:0; max-width:64ch; color:var(--dsw-alias-label-secondary); font-size:13px; line-height:1.65; }
.rg-status { display:inline-flex; align-items:center; gap:7px; flex:0 0 auto; padding:5px 10px; border:1px solid currentColor; border-radius:999px; font-size:12px; font-weight:600; background:var(--dsw-alias-bg-layer-2); }
.rg-status::before { content:''; width:6px; height:6px; border-radius:50%; background:currentColor; }
.rg-status.is-on { color:var(--dsw-alias-state-success-primary); }
.rg-status.is-off { color:var(--dsw-alias-state-warn-primary); }
.rg-status.is-muted { color:var(--dsw-alias-state-idle-primary); }
.rg-status-line { margin:0; color:var(--dsw-alias-label-secondary); font-size:12px; }
.rg-notice { margin:0; padding:10px 12px; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-layer-2); font-size:13px; }
.rg-notice.is-error { color:var(--dsw-alias-state-error-primary); border-color:var(--dsw-alias-state-error-primary); }
.rg-notice.is-ok { color:var(--dsw-alias-state-success-primary); }
.rg-grid { display:grid; grid-template-columns:minmax(0, 1.07fr) minmax(0, .93fr); gap:16px; align-items:start; }
@media (max-width: 820px) { .rg-grid { grid-template-columns:minmax(0, 1fr); } }
.rg-card { min-width:0; display:flex; flex-direction:column; gap:14px; padding:18px; border:1px solid var(--dsw-alias-border-l1); border-radius:14px; background:var(--dsw-alias-bg-layer-1); }
.rg-card-head { display:flex; flex-direction:column; gap:3px; }
.rg-kicker { color:var(--dsw-alias-label-secondary); font-size:10px; font-weight:650; letter-spacing:.09em; }
.rg-panel h3 { margin:0; font-size:15px; line-height:1.4; font-weight:650; }
.rg-field { display:flex; flex-direction:column; gap:6px; margin:0; padding:0; border:0; min-width:0; }
.rg-field > span, .rg-field > legend { color:var(--dsw-alias-label-primary); font-size:12px; font-weight:600; }
.rg-field-row { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.rg-optional { color:var(--dsw-alias-label-secondary); font-weight:400; }
.rg-counter { color:var(--dsw-alias-label-secondary); font-size:11px; font-variant-numeric:tabular-nums; }
.rg-panel input[type='text'], .rg-panel textarea, .rg-panel select { width:100%; max-width:100%; border:1px solid var(--dsw-alias-border-l1); border-radius:9px; padding:9px 11px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); font:inherit; line-height:1.55; }
.rg-panel textarea { min-height:132px; resize:vertical; }
.rg-panel input::placeholder, .rg-panel textarea::placeholder { color:var(--dsw-alias-label-secondary); opacity:.72; }
.rg-panel input[type='text']:focus-visible, .rg-panel textarea:focus-visible, .rg-panel select:focus-visible, .rg-panel button:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
.rg-panel button { font:inherit; cursor:pointer; }
.rg-panel button:disabled { cursor:default; opacity:.55; }
.rg-segment { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:4px; padding:3px; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-layer-2); }
.rg-segment button { border:1px solid transparent; border-radius:7px; padding:7px 8px; background:transparent; color:var(--dsw-alias-label-secondary); font-size:12px; font-weight:600; text-align:center; }
.rg-segment button[aria-checked='true'] { background:var(--dsw-alias-bg-base); border-color:var(--dsw-alias-border-l2); color:var(--dsw-alias-label-primary); }
.rg-help { margin:0; color:var(--dsw-alias-label-secondary); font-size:11px; line-height:1.55; }
.rg-check { display:flex; align-items:center; gap:8px; color:var(--dsw-alias-label-primary); font-size:12px; }
.rg-check input { accent-color:var(--dsw-alias-brand-primary); }
.rg-actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.rg-btn { border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:7px 12px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); font-size:12px; font-weight:600; }
.rg-btn.primary { background:var(--dsw-alias-brand-primary); border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-bg-base); }
.rg-btn.danger { color:var(--dsw-alias-state-error-primary); }
.rg-btn.text { border-color:transparent; background:transparent; padding:4px 6px; color:var(--dsw-alias-label-secondary); font-weight:500; }
.rg-btn.text.danger { color:var(--dsw-alias-state-error-primary); }
.rg-count { flex:0 0 auto; padding:4px 8px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; color:var(--dsw-alias-label-secondary); font-size:11px; white-space:nowrap; }
.rg-rules { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:9px; }
.rg-rule { display:flex; flex-direction:column; gap:8px; padding:12px; border:1px solid var(--dsw-alias-border-l1); border-radius:11px; background:var(--dsw-alias-bg-layer-2); min-width:0; }
.rg-rule.is-off { opacity:.68; }
.rg-rule-top { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; }
.rg-rule-title { min-width:0; font-size:13px; font-weight:650; overflow-wrap:anywhere; }
.rg-rule-text { margin:0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:1.6; white-space:pre-wrap; overflow-wrap:anywhere; max-height:126px; overflow:auto; }
.rg-rule-meta { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.rg-chip { display:inline-flex; align-items:center; max-width:100%; padding:2px 7px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; font-size:10px; font-weight:600; line-height:1.55; overflow-wrap:anywhere; }
.rg-chip.is-on { color:var(--dsw-alias-state-success-primary); border-color:var(--dsw-alias-state-success-primary); }
.rg-chip.is-off { color:var(--dsw-alias-state-idle-primary); }
.rg-chip.is-scope { color:var(--dsw-alias-label-secondary); }
.rg-rule-actions { display:flex; gap:2px; flex-wrap:wrap; margin-left:-6px; }
.rg-empty { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; min-height:180px; padding:20px; border:1px dashed var(--dsw-alias-border-l2); border-radius:11px; color:var(--dsw-alias-label-secondary); font-size:12px; text-align:center; }
.rg-empty-mark { display:flex; align-items:center; justify-content:center; width:34px; height:34px; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; color:var(--dsw-alias-label-secondary); font-size:17px; font-weight:500; background:var(--dsw-alias-bg-layer-2); }
.rg-loading { padding:28px 0; color:var(--dsw-alias-label-secondary); font-size:13px; text-align:center; }
.rg-foot { display:flex; flex-wrap:wrap; gap:6px 14px; color:var(--dsw-alias-label-secondary); font-size:11px; line-height:1.6; }
`;

    function activeLanguage(locale) {
      try {
        const snapshot = locale?.getSnapshot?.();
        const active = String(snapshot?.active ?? snapshot?.id ?? '');
        return active.toLowerCase().startsWith('en') ? 'en' : 'zh';
      } catch {
        return 'zh';
      }
    }

    function useLanguage(locale) {
      const [language, setLanguage] = useState(() => activeLanguage(locale));
      useEffect(() => {
        if (typeof locale?.subscribe !== 'function') return undefined;
        const sync = () => setLanguage(activeLanguage(locale));
        sync();
        return locale.subscribe(sync);
      }, [locale]);
      return language;
    }

    function tx(table, key, values) {
      let text = table[key] ?? key;
      for (const [name, value] of Object.entries(values ?? {})) {
        text = text.replaceAll(`{${name}}`, String(value));
      }
      return text;
    }

    async function api(pathname, options = {}) {
      const response = await fetch(`/rule-guard${pathname}`, {
        method: options.method ?? 'GET',
        cache: 'no-store',
        headers: options.body === undefined ? undefined : { 'content-type': 'application/json' },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: options.signal,
      });
      let payload;
      try {
        payload = await response.json();
      } catch {
        payload = undefined;
      }
      if (!response.ok || payload?.ok === false) {
        const error = new Error(payload?.error?.message || `HTTP ${response.status}`);
        error.code = payload?.error?.code;
        throw error;
      }
      return payload;
    }

    function emptyForm() {
      return { id: undefined, name: '', text: '', scope: 'all', target: '', enabled: true };
    }

    function titleOf(rule) {
      if (rule.name) return rule.name;
      const firstLine = String(rule.text).split(/\r?\n/).find(line => line.trim());
      const line = (firstLine ?? '').trim();
      return line.length > 38 ? `${line.slice(0, 38)}…` : line || '—';
    }

    function shortId(value, head = 10, tail = 4) {
      const text = String(value ?? '');
      if (text.length <= head + tail + 1) return text;
      return `${text.slice(0, head)}…${text.slice(-tail)}`;
    }

    function RuleGuardPanel({ locale, useSessions }) {
      const language = useLanguage(locale);
      const table = S[language] ?? S.zh;
      const text = (key, values) => tx(table, key, values);
      const summaries = typeof useSessions === 'function' ? useSessions(state => state?.byId) : undefined;
      const [state, setState] = useState(undefined);
      const [loadError, setLoadError] = useState('');
      const [form, setForm] = useState(() => emptyForm());
      const [busy, setBusy] = useState(false);
      const [notice, setNotice] = useState('');
      const [error, setError] = useState('');
      const [retryTick, setRetryTick] = useState(0);

      const loadState = useCallback(async (signal) => {
        try {
          const data = await api('/state', { signal });
          setState(data);
          setLoadError('');
          return data;
        } catch (reason) {
          if (reason?.name === 'AbortError') return undefined;
          setLoadError(reason?.message || text('loadError'));
          return undefined;
        }
      }, [language]);

      useEffect(() => {
        const controller = new AbortController();
        setLoadError('');
        void loadState(controller.signal);
        return () => controller.abort();
      }, [loadState, retryTick]);

      function patchForm(patch) {
        setForm(current => ({ ...current, ...patch }));
      }

      function chooseScope(scope) {
        setForm(current => {
          let target = current.target;
          if (scope === 'all') target = '';
          if (scope === 'session' && !state?.sessions?.some(item => item.id === current.target)) {
            target = state?.sessions?.[0]?.id ?? '';
          }
          if (scope === 'agent' && !state?.presets?.some(item => item.id === current.target)) {
            target = state?.presets?.[0]?.id ?? '';
          }
          return { ...current, scope, target };
        });
      }

      function resetForm() {
        setForm(emptyForm());
        setError('');
      }

      async function refreshState() {
        return await loadState();
      }

      async function saveRule(event) {
        event.preventDefault();
        if (busy) return;
        setNotice('');
        setError('');
        if (!form.text.trim()) {
          setError(text('textLabel') + ' — ' + text('required'));
          return;
        }
        if (form.scope !== 'all' && !form.target) {
          setError(form.scope === 'session' ? text('noSessions') : text('noPresets'));
          return;
        }
        setBusy(true);
        try {
          const wasEditing = form.id !== undefined;
          const enabled = form.enabled;
          await api('/rules', {
            method: 'POST',
            body: {
              ...(form.id === undefined ? {} : { id: form.id }),
              name: form.name,
              text: form.text,
              scope: form.scope,
              target: form.target,
              enabled: form.enabled,
            },
          });
          setForm(emptyForm());
          setNotice(text(enabled ? (wasEditing ? 'savedEdit' : 'savedNew') : 'savedOff'));
          await refreshState();
        } catch (reason) {
          setError(reason?.message || text('requestError'));
        } finally {
          setBusy(false);
        }
      }

      async function toggleRule(rule) {
        if (busy) return;
        setBusy(true);
        setNotice('');
        setError('');
        try {
          await api('/rules', {
            method: 'POST',
            body: { ...rule, enabled: !rule.enabled },
          });
          setNotice(text(rule.enabled ? 'toggledOff' : 'toggledOn'));
          await refreshState();
        } catch (reason) {
          setError(reason?.message || text('requestError'));
        } finally {
          setBusy(false);
        }
      }

      async function deleteRule(rule) {
        if (busy) return;
        if (typeof window !== 'undefined' && typeof window.confirm === 'function'
          && !window.confirm(text('confirmDelete', { name: titleOf(rule) }))) return;
        setBusy(true);
        setNotice('');
        setError('');
        try {
          await api('/rules/delete', { method: 'POST', body: { id: rule.id } });
          if (form.id === rule.id) resetForm();
          setNotice(text('deleted'));
          await refreshState();
        } catch (reason) {
          setError(reason?.message || text('requestError'));
        } finally {
          setBusy(false);
        }
      }

      function editRule(rule) {
        setForm({
          id: rule.id,
          name: rule.name,
          text: rule.text,
          scope: rule.scope,
          target: rule.target,
          enabled: rule.enabled,
        });
        setNotice('');
        setError('');
      }

      if (state === undefined) {
        if (loadError) {
          return h('section', { className: 'rg-panel' },
            h('style', null, CSS),
        h('p', { className: 'rg-notice is-error', role: 'alert' }, `${text('loadError')}: ${loadError} `,
              h('button', {
                type: 'button', className: 'rg-btn text', onClick: () => setRetryTick(value => value + 1),
              }, text('retry'))),
          );
        }
        return h('section', { className: 'rg-panel', 'aria-busy': true },
          h('style', null, CSS),
          h('div', { className: 'rg-loading' }, text('loading')),
        );
      }

      const enabledCount = state.rules.filter(rule => rule.enabled).length;
      const armed = state.armed === true;
      const statusTone = !state.enabled ? 'is-muted' : armed ? 'is-on' : 'is-off';
      const statusLabel = !state.enabled
        ? text('statusDisabled')
        : armed ? text('statusOn') : text('statusOff');
      const statusHint = !state.enabled
        ? text('statusDisabledHint')
        : armed ? text('statusOnHint') : text('statusOffHint');

      const sessionOptions = state.sessions.map(session => {
        const summary = summaries?.[session.id];
        const title = summary?.title || summary?.name || shortId(session.id, 14, 4);
        const preset = session.agentPreset ? ` · ${session.agentPreset}` : '';
        return { value: session.id, label: `${title}${preset}` };
      });
      if (form.scope === 'session' && form.target && !sessionOptions.some(option => option.value === form.target)) {
        sessionOptions.push({ value: form.target, label: `${shortId(form.target, 14, 4)} · ${text('unavailable')}` });
      }
      const presetOptions = state.presets.map(preset => ({
        value: preset.id,
        label: preset.name && preset.name !== preset.id ? `${preset.name} (${preset.id})` : preset.id,
      }));
      if (form.scope === 'agent' && form.target && !presetOptions.some(option => option.value === form.target)) {
        presetOptions.push({ value: form.target, label: `${form.target} · ${text('unavailable')}` });
      }

      const scopeOptions = ['session', 'agent', 'all'];
      const badgeForScope = rule => {
        const scopeLabel = rule.scope === 'all'
          ? text('scopeBadgeAll')
          : rule.scope === 'agent' ? text('scopeBadgeAgent') : text('scopeBadgeSession');
        return rule.scope === 'all' ? scopeLabel : `${scopeLabel} · ${shortId(rule.target, 18, 5)}`;
      };

      return h('section', { className: 'rg-panel', 'aria-labelledby': 'rg-title', 'aria-busy': busy || undefined },
        h('style', null, CSS),
        h('header', { className: 'rg-head' },
          h('div', { className: 'rg-head-copy' },
            h('div', { className: 'rg-eyebrow' }, text('eyebrow')),
            h('h2', { id: 'rg-title' }, text('title')),
            h('p', { className: 'rg-lead' }, text('lead')),
          ),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'flex-end' } },
            h('span', { className: `rg-status ${statusTone}` }, statusLabel),
            h('span', { className: 'rg-count' }, `${enabledCount} / ${state.rules.length} ${text('ruleCountLabel')}`),
          ),
        ),
        h('p', { className: 'rg-status-line' }, statusHint),
        (notice || error)
          ? h('p', {
              className: `rg-notice ${error ? 'is-error' : 'is-ok'}`,
              role: error ? 'alert' : 'status',
              'aria-live': 'polite',
            }, error || notice)
          : null,
        h('div', { className: 'rg-grid' },
          h('form', { className: 'rg-card', onSubmit: saveRule, noValidate: true },
            h('div', { className: 'rg-card-head' },
              h('span', { className: 'rg-kicker' }, text(form.id === undefined ? 'formNewKicker' : 'formEditKicker')),
              h('h3', null, text(form.id === undefined ? 'formNewTitle' : 'formEditTitle')),
            ),
            h('label', { className: 'rg-field' },
              h('span', null, text('nameLabel')),
              h('input', {
                type: 'text', value: form.name, maxLength: state.limits.name,
                placeholder: text('namePlaceholder'), autoComplete: 'off',
                onChange: event => patchForm({ name: event.target.value }),
              }),
            ),
            h('label', { className: 'rg-field' },
              h('span', { className: 'rg-field-row' },
                h('span', null, text('textLabel'), ' ', h('span', { className: 'rg-optional' }, `(${text('required')})`)),
                h('span', { className: 'rg-counter' }, `${form.text.length} / ${state.limits.text}`),
              ),
              h('textarea', {
                value: form.text, maxLength: state.limits.text,
                placeholder: text('textPlaceholder'), rows: 5,
                onChange: event => patchForm({ text: event.target.value }),
              }),
            ),
            h('fieldset', { className: 'rg-field' },
              h('legend', null, text('scopeLabel')),
              h('div', { className: 'rg-segment', role: 'radiogroup', 'aria-label': text('scopeLabel') },
                ...scopeOptions.map(scope => h('button', {
                  key: scope, type: 'button', role: 'radio', 'aria-checked': form.scope === scope,
                  onClick: () => chooseScope(scope),
                }, text(`scope_${scope}`))),
              ),
              h('p', { className: 'rg-help' }, text(`scopeHelp_${form.scope}`)),
            ),
            form.scope === 'session'
              ? h('label', { className: 'rg-field' },
                  h('span', null, text('targetSession')),
                  sessionOptions.length === 0
                    ? h('p', { className: 'rg-help' }, text('noSessions'))
                    : h('select', {
                        value: form.target,
                        onChange: event => patchForm({ target: event.target.value }),
                      },
                      ...sessionOptions.map(option => h('option', { key: option.value, value: option.value }, option.label)),
                    ),
                )
              : null,
            form.scope === 'agent'
              ? h('label', { className: 'rg-field' },
                  h('span', null, text('targetAgent')),
                  presetOptions.length === 0
                    ? h('p', { className: 'rg-help' }, text('noPresets'))
                    : h('select', {
                        value: form.target,
                        onChange: event => patchForm({ target: event.target.value }),
                      },
                      ...presetOptions.map(option => h('option', { key: option.value, value: option.value }, option.label)),
                    ),
                )
              : null,
            h('label', { className: 'rg-check' },
              h('input', {
                type: 'checkbox', checked: form.enabled,
                onChange: event => patchForm({ enabled: event.target.checked }),
              }),
              h('span', null, text('enabledLabel')),
            ),
            h('div', { className: 'rg-actions' },
              h('button', { type: 'submit', className: 'rg-btn primary', disabled: busy },
                text(form.id === undefined ? 'add' : 'save')),
              form.id !== undefined
                ? h('button', { type: 'button', className: 'rg-btn', disabled: busy, onClick: resetForm }, text('cancel'))
                : null,
            ),
          ),
          h('div', { className: 'rg-card' },
            h('div', { className: 'rg-card-head', style: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' } },
              h('div', { className: 'rg-card-head' },
                h('span', { className: 'rg-kicker' }, text('listKicker')),
                h('h3', null, text('listTitle')),
              ),
              h('span', { className: 'rg-count' }, text('listCount', { n: state.rules.length, m: enabledCount })),
            ),
            state.rules.length === 0
              ? h('div', { className: 'rg-empty' },
                  h('div', { className: 'rg-empty-mark', 'aria-hidden': 'true' }, '＋'),
                  h('span', null, text('empty')),
                )
              : h('ul', { className: 'rg-rules' },
                  ...state.rules.map(rule => h('li', {
                    key: rule.id, className: `rg-rule${rule.enabled ? '' : ' is-off'}`,
                  },
                    h('div', { className: 'rg-rule-top' },
                      h('div', { className: 'rg-rule-title' }, titleOf(rule)),
                      h('span', { className: `rg-chip ${rule.enabled ? 'is-on' : 'is-off'}` }, text(rule.enabled ? 'ruleOn' : 'ruleOff')),
                    ),
                    h('p', { className: 'rg-rule-text' }, rule.text),
                    h('div', { className: 'rg-rule-meta' },
                      h('span', { className: 'rg-chip is-scope' }, badgeForScope(rule)),
                    ),
                    h('div', { className: 'rg-rule-actions' },
                      h('button', { type: 'button', className: 'rg-btn text', disabled: busy, onClick: () => editRule(rule) }, text('edit')),
                      h('button', { type: 'button', className: 'rg-btn text', disabled: busy, onClick: () => toggleRule(rule) }, text(rule.enabled ? 'disable' : 'enable')),
                      h('button', { type: 'button', className: 'rg-btn text danger', disabled: busy, onClick: () => deleteRule(rule) }, text('delete')),
                    ),
                  )),
                ),
          ),
        ),
        h('footer', { className: 'rg-foot' },
          h('span', null, state.staticSources.configured ? text('staticOn') : text('staticOff')),
          h('span', null, state.limits ? `${text('textLabel')} ≤ ${state.limits.text}` : ''),
        ),
      );
    }

    function registerRuleGuard(ctx) {
      const locale = ctx.locale;
      const label = () => (activeLanguage(locale) === 'en' ? 'Agent constraint toolkit' : 'Agent 约束工具');
      const panel = props => h(RuleGuardPanel, { ...props, locale });

      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'rule-guard',
        order: 40,
        label,
        // Lowest renders: lets a new bundle version shadow an older HMR
        // occupant with the same id during in-place upgrades.
        priority: -1,
      }, panel));

      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: 'dsh-rule-guard',
        priority: -1,
      }, props => (props.view === 'summary' ? null : panel(props))));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        registerRuleGuard(ctx);
      },
    };
  },
});
