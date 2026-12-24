/** Same-origin HTTP API backing the in-app rule manager. */
import {
  MAX_RULE_NAME,
  MAX_RULE_TEXT,
  MAX_SCOPE_TARGET,
  RULE_SCOPES,
  RuleStoreError,
} from './store.js';

const ROUTE_PREFIX = '/rule-guard';
const MAX_BODY_BYTES = 256 * 1024;

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function respondJson(res, status, body) {
  const data = Buffer.from(JSON.stringify(body), 'utf8');
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('content-length', String(data.byteLength));
  res.setHeader('cache-control', 'no-store');
  res.end(data);
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new ApiError(413, 'body-too-large', '请求内容过大');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('not an object');
    }
    return value;
  } catch {
    throw new ApiError(400, 'invalid-json', '请求 JSON 无法解析');
  }
}

function staticSourcesConfigured(settings) {
  return settings.ruleFiles.length > 0
    || settings.rulePrompt.trim().length > 0
    || settings.includeSystemPrompt
    || settings.includeUserPrompt;
}

function presetOf(ctx, session) {
  try {
    return ctx.get?.('agentPresets')?.presetForSession?.(session)
      ?? session?.header?.agentPreset
      ?? null;
  } catch {
    return session?.header?.agentPreset ?? null;
  }
}

async function presetsOf(ctx) {
  try {
    const list = await ctx.get?.('agentPresets')?.list?.();
    if (!Array.isArray(list)) return [];
    return list.map(preset => ({
      id: preset.id,
      name: preset.name || preset.id,
      ...(preset.broken ? { broken: true } : {}),
    }));
  } catch {
    return [];
  }
}

function normalizePathname(url) {
  const raw = new URL(url ?? '/', 'http://localhost').pathname.replace(/\/+$/, '');
  if (raw === ROUTE_PREFIX) return ROUTE_PREFIX;
  return raw.startsWith(`${ROUTE_PREFIX}/`) ? raw : `${ROUTE_PREFIX}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

function publicState(ctx, settings, store, presets) {
  const sessions = ctx.agents.list().map(agent => ({
    id: agent.id,
    agentPreset: presetOf(ctx, agent.session),
    origin: agent.session.header?.origin ?? null,
  }));
  return {
    ok: true,
    revision: store.revision,
    enabled: settings.enabled,
    armed: settings.enabled && (staticSourcesConfigured(settings) || store.armed),
    rules: store.list(),
    staticSources: {
      configured: staticSourcesConfigured(settings),
      ruleFiles: [...settings.ruleFiles],
      hasRulePrompt: settings.rulePrompt.trim().length > 0,
      includeSystemPrompt: settings.includeSystemPrompt,
      includeUserPrompt: settings.includeUserPrompt,
    },
    sessions,
    presets,
    scopes: [...RULE_SCOPES],
    limits: {
      name: MAX_RULE_NAME,
      text: MAX_RULE_TEXT,
      target: MAX_SCOPE_TARGET,
    },
  };
}

async function validateTarget(ctx, scope, target, presets) {
  if (scope === 'all') return;
  if (scope === 'session') {
    if (!ctx.agents.get(target)) {
      throw new ApiError(400, 'unknown-session', '该会话当前不在线；请选择列表中正在运行的会话');
    }
    return;
  }
  if (!presets.some(preset => preset.id === target)) {
    throw new ApiError(400, 'unknown-agent-preset', '未找到该 Agent 预设；请从列表中选择');
  }
}

/**
 * Build the request handler separately so its validation can be tested without
 * starting a real HTTP listener.
 */
export function createRuleGuardHandler(ctx, { settings, store }) {
  return async function handleRuleGuardRequest(req, res) {
    try {
      const pathname = normalizePathname(req.url);
      const method = String(req.method ?? 'GET').toUpperCase();
      const presets = await presetsOf(ctx);

      if (pathname === `${ROUTE_PREFIX}/state` && method === 'GET') {
        respondJson(res, 200, publicState(ctx, settings, store, presets));
        return;
      }

      if (pathname === `${ROUTE_PREFIX}/rules` && method === 'POST') {
        const body = await readJsonBody(req);
        const existing = typeof body.id === 'string' && body.id
          ? store.get(body.id)
          : undefined;
        if (typeof body.id === 'string' && body.id && existing === undefined) {
          throw new ApiError(404, 'rule-not-found', '规则不存在或已被删除');
        }
        const scope = body.scope ?? existing?.scope;
        const target = String(body.target ?? existing?.target ?? '').trim();
        if (!RULE_SCOPES.includes(scope)) {
          throw new ApiError(400, 'invalid-scope', '适用范围必须是 session、agent 或 all');
        }
        const targetChanged = existing === undefined
          || existing.scope !== scope
          || existing.target !== target;
        if (targetChanged) await validateTarget(ctx, scope, target, presets);
        const input = {
          name: body.name ?? existing?.name,
          text: body.text ?? existing?.text,
          scope,
          target,
          ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
        };
        const saved = existing === undefined ? store.create(input) : store.update(existing.id, input);
        respondJson(res, 200, {
          ok: true,
          rule: saved,
          armed: settings.enabled && (staticSourcesConfigured(settings) || store.armed),
        });
        return;
      }

      if (pathname === `${ROUTE_PREFIX}/rules/delete` && method === 'POST') {
        const body = await readJsonBody(req);
        if (typeof body.id !== 'string' || !body.id) {
          throw new ApiError(400, 'missing-id', '缺少要删除的规则 ID');
        }
        const removed = store.remove(body.id);
        respondJson(res, 200, {
          ok: true,
          removed,
          armed: settings.enabled && (staticSourcesConfigured(settings) || store.armed),
        });
        return;
      }

      throw new ApiError(404, 'not-found', '规则守卫接口不存在');
    } catch (error) {
      if (error instanceof ApiError) {
        respondJson(res, error.status, { ok: false, error: { code: error.code, message: error.message } });
        return;
      }
      if (error instanceof RuleStoreError) {
        respondJson(res, 400, { ok: false, error: { code: error.code, message: error.message } });
        return;
      }
      console.error(`[rule-guard] rule manager API failed: ${error?.stack ?? String(error)}`);
      respondJson(res, 500, {
        ok: false,
        error: { code: 'internal-error', message: '规则保存失败，请查看 DSH 服务日志' },
      });
    }
  };
}

/** Attach the routes when this profile has a Web server; the core guard works without one. */
export function attachRuleGuardWeb(ctx, { settings, store }) {
  if (typeof ctx.inject !== 'function') return;
  const handler = createRuleGuardHandler(ctx, { settings, store });
  ctx.inject(['webServer'], webCtx => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'prefix',
      path: ROUTE_PREFIX,
      handler,
    }));
  });
}

export { ROUTE_PREFIX, publicState, validateTarget };
