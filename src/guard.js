/** Enforcement runtime for the rule-guard host plugin. */
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  buildJudgeRequest,
  clipCandidate,
  collectCandidate,
  findLatestDirective,
  hasCandidate,
  parseVerdict,
  renderCorrection,
  systemPromptText,
} from './judge.js';
import { attachRuleGuardWeb } from './api.js';
import { defaultRuleStorePath, RuleStore } from './store.js';

export const JUDGE_PURPOSE = 'rule-guard';
export const RETRY_MARKER = '[DSH-RULE-GUARD:REGENERATE]';

const DEFAULTS = Object.freeze({
  enabled: true,
  ruleFiles: [],
  rulePrompt: '',
  includeSystemPrompt: false,
  includeUserPrompt: false,
  judgeProvider: '',
  judgeModel: '',
  judgeMaxTokens: 1400,
  judgeTimeoutMs: 45000,
  maxRegenerations: 2,
  ruleWeightStep: 1,
  maxRuleChars: 30000,
  maxCandidateChars: 80000,
  auditLog: '',
});

function boundedNumber(value, fallback, min, max) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

/** Config defaults also work when no schema was materialized by the loader. */
export function normalizeSettings(raw = {}) {
  const value = raw && typeof raw === 'object' ? raw : {};
  const files = Array.isArray(value.ruleFiles)
    ? value.ruleFiles
    : (typeof value.ruleFiles === 'string' && value.ruleFiles.trim() ? [value.ruleFiles] : []);
  return {
    enabled: value.enabled !== false && value.enabled !== 'false',
    ruleFiles: files.map(item => String(item).trim()).filter(Boolean),
    rulePrompt: typeof value.rulePrompt === 'string' ? value.rulePrompt : '',
    includeSystemPrompt: value.includeSystemPrompt === true,
    includeUserPrompt: value.includeUserPrompt === true,
    judgeProvider: typeof value.judgeProvider === 'string' ? value.judgeProvider.trim() : '',
    judgeModel: typeof value.judgeModel === 'string' ? value.judgeModel.trim() : '',
    judgeMaxTokens: Math.floor(boundedNumber(value.judgeMaxTokens, DEFAULTS.judgeMaxTokens, 200, 8000)),
    judgeTimeoutMs: Math.floor(boundedNumber(value.judgeTimeoutMs, DEFAULTS.judgeTimeoutMs, 1000, 300000)),
    maxRegenerations: Math.floor(boundedNumber(value.maxRegenerations, DEFAULTS.maxRegenerations, 0, 10)),
    ruleWeightStep: boundedNumber(value.ruleWeightStep, DEFAULTS.ruleWeightStep, 0, 10),
    maxRuleChars: Math.floor(boundedNumber(value.maxRuleChars, DEFAULTS.maxRuleChars, 1000, 200000)),
    maxCandidateChars: Math.floor(
      boundedNumber(value.maxCandidateChars, DEFAULTS.maxCandidateChars, 2000, 500000),
    ),
    auditLog: typeof value.auditLog === 'string' ? value.auditLog.trim() : '',
  };
}

function hasConfiguredSources(settings, store) {
  return settings.ruleFiles.length > 0
    || settings.rulePrompt.trim().length > 0
    || settings.includeSystemPrompt
    || settings.includeUserPrompt
    || store?.armed === true;
}

/**
 * Guard only main agent-loop calls: those are the requests with a live
 * session, the loop's turn signal, and no declared auxiliary purpose.
 * The guard's own judge call and title/compaction calls are left alone.
 */
export function isGuardRequest(ctx, options, settings, store) {
  if (!settings.enabled || !hasConfiguredSources(settings, store)) return false;
  if (!options || options.purpose !== undefined) return false;
  if (typeof options.sessionId !== 'string' || typeof options.signal === 'undefined') return false;
  const agents = ctx.get?.('agents') ?? ctx.agents;
  return agents?.get(options.sessionId) !== undefined;
}

function sessionWorkingDirectory(ctx, session) {
  try {
    const fromService = ctx.get?.('workingDirectory')?.get(session);
    if (typeof fromService === 'string' && fromService.length > 0) return fromService;
  } catch {
    // Fall back to the session header / process working directory.
  }
  return session?.header?.cwd || process.cwd();
}

function agentPresetOf(ctx, session) {
  try {
    return ctx.get?.('agentPresets')?.presetForSession?.(session)
      ?? session?.header?.agentPreset
      ?? null;
  } catch {
    return session?.header?.agentPreset ?? null;
  }
}

function boundedSourceText(text, remaining) {
  if (remaining <= 0) return '';
  if (text.length <= remaining) return text;
  if (remaining <= 44) return text.slice(0, remaining);
  return `${text.slice(0, remaining - 40).trimEnd()}\n[truncated by maxRuleChars]`;
}

/**
 * Build the rule sources for this request. Each source gets a short, stable
 * id so a judge verdict can be bound back to an actual local rule and weight.
 */
export async function loadRuleSources({ ctx, options, session, settings, state, store }) {
  const cwd = sessionWorkingDirectory(ctx, session);
  const sources = [];
  let remaining = settings.maxRuleChars;
  const add = (id, title, kind, rawText) => {
    const trimmed = String(rawText ?? '').trim();
    if (!trimmed || remaining <= 0) return false;
    const text = boundedSourceText(trimmed, remaining);
    remaining -= text.length;
    sources.push({ id, title, kind, text, weight: state.weights[id] ?? 1 });
    return true;
  };

  for (let index = 0; index < settings.ruleFiles.length; index++) {
    if (remaining <= 0) break;
    const requested = settings.ruleFiles[index];
    const absolute = path.isAbsolute(requested) ? requested : path.resolve(cwd, requested);
    try {
      const text = await readFile(absolute, 'utf8');
      if (text.trim()) add(`F${index + 1}`, requested, 'rule-file', text);
    } catch (error) {
      console.warn(`[rule-guard] cannot read rule file "${absolute}": ${error?.message ?? String(error)}`);
    }
  }

  add('P1', 'rulePrompt', 'rule-prompt', settings.rulePrompt);
  if (settings.includeSystemPrompt) {
    add('SYS', 'current system prompt', 'system-prompt', systemPromptText(options.messages));
  }
  if (settings.includeUserPrompt) {
    const directive = findLatestDirective(options.messages);
    if (directive) add('USR', 'latest user prompt', 'user-prompt', directive.text);
  }
  if (store) {
    const applicable = store.rulesFor({
      sessionId: session.id,
      agentPreset: agentPresetOf(ctx, session),
    });
    for (const rule of applicable) {
      if (remaining <= 0) break;
      const id = `L:${rule.id}`;
      const title = rule.name ? `规则库：${rule.name}` : '规则库规则';
      add(id, title, 'rule-library', rule.text);
    }
  }
  return { sources, cwd };
}

async function writeAudit({ settings, cwd, session, record }) {
  const payload = {
    at: new Date().toISOString(),
    sessionId: session.id,
    ...record,
  };
  if (settings.auditLog) {
    try {
      const file = path.isAbsolute(settings.auditLog)
        ? settings.auditLog
        : path.resolve(cwd, settings.auditLog);
      await mkdir(path.dirname(file), { recursive: true });
      await appendFile(file, `${JSON.stringify(payload)}\n`, 'utf8');
    } catch (error) {
      console.warn(`[rule-guard] audit log write failed: ${error?.message ?? String(error)}`);
    }
  }
  return payload;
}

function logAudit(settings, cwd, session, record) {
  void writeAudit({ settings, cwd, session, record }).catch(() => {});
}

function judgeRoute(options, settings) {
  if (settings.judgeProvider && settings.judgeModel) {
    return { provider: settings.judgeProvider, model: settings.judgeModel };
  }
  return { provider: options.provider, model: options.model };
}

function extractJudgeText(chunks) {
  let text = '';
  let terminal;
  for (const chunk of chunks) {
    if (chunk?.type === 'text-delta') text += chunk.text ?? '';
    if (chunk?.type === 'finish') terminal = chunk;
  }
  if (terminal?.reason?.kind === 'error' || terminal?.reason?.kind === 'aborted') {
    const failure = terminal.reason.failure;
    throw new Error(`judge request ended as ${terminal.reason.kind}: ${failure?.code ?? 'UNKNOWN'} ${failure?.message ?? ''}`);
  }
  if (!terminal) throw new Error('judge request ended without a finish chunk');
  return text;
}

/** Make one extra, non-recursive model call and turn its JSON text into a verdict. */
export async function judgeCandidate({ ctx, options, settings, sources, candidate }) {
  const route = judgeRoute(options, settings);
  const request = buildJudgeRequest({ sources, candidate });
  const timeout = AbortSignal.timeout(settings.judgeTimeoutMs);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  const chunks = [];
  for await (const chunk of ctx.llm.stream({
    provider: route.provider,
    model: route.model,
    system: request.system,
    messages: request.messages,
    maxTokens: settings.judgeMaxTokens,
    purpose: JUDGE_PURPOSE,
    signal,
  })) {
    chunks.push(chunk);
  }
  return parseVerdict(extractJudgeText(chunks), sources);
}

function makeCorrectionMessage(text) {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: {
      kind: 'rule-guard',
      form: 'notice',
      summary: '规则守卫拦截了违规回复，并要求重新生成',
    },
  };
}

function getSessionState(sessions, sessionId) {
  let state = sessions.get(sessionId);
  if (state === undefined) {
    state = { weights: {}, consecutiveViolations: 0, directiveId: undefined };
    sessions.set(sessionId, state);
  }
  return state;
}

/**
 * Hold back a single main-agent stream until its full reasoning/output can be
 * judged. Nothing from a violating attempt is released to the live stream, so
 * the loop cannot display it or execute its proposed tool calls.
 */
export async function* guardStream({ ctx, options, next, settings, state, store }) {
  const upstream = next();
  const iterator = upstream[Symbol.asyncIterator]();
  const chunks = [];
  let terminal;
  let drained = false;
  try {
    while (true) {
      const step = await iterator.next();
      if (step.done) {
        drained = true;
        break;
      }
      const chunk = step.value;
      if (terminal !== undefined) continue;
      chunks.push(chunk);
      if (chunk?.type === 'finish') {
        terminal = chunk;
      }
    }
  } catch (error) {
    if (options.signal?.aborted) return;
    throw error;
  } finally {
    if (!drained) {
      try {
        await iterator.return?.();
      } catch {
        // The original stream outcome is already settled.
      }
    }
  }

  if (options.signal?.aborted) return;
  const finishKind = terminal?.reason?.kind;
  if (terminal === undefined || finishKind === 'error' || finishKind === 'aborted') {
    for (const chunk of chunks) yield chunk;
    return;
  }

  const collected = collectCandidate(chunks);
  if (!hasCandidate(collected)) {
    for (const chunk of chunks) yield chunk;
    return;
  }

  const agent = ctx.agents.get(options.sessionId);
  if (!agent) {
    for (const chunk of chunks) yield chunk;
    return;
  }
  const { session } = agent;
  const directive = findLatestDirective(options.messages);
  if (directive && directive.message.id !== state.directiveId) {
    state.directiveId = directive.message.id;
    state.consecutiveViolations = 0;
  }

  const { sources, cwd } = await loadRuleSources({ ctx, options, session, settings, state, store });
  if (sources.length === 0) {
    for (const chunk of chunks) yield chunk;
    return;
  }
  if (options.signal?.aborted) return;

  const candidate = clipCandidate(collected, settings.maxCandidateChars);
  let verdict;
  try {
    verdict = await judgeCandidate({ ctx, options, settings, sources, candidate });
  } catch (error) {
    logAudit(settings, cwd, session, {
      event: 'judge-error',
      provider: options.provider,
      model: options.model,
      error: error?.message ?? String(error),
    });
    console.warn(`[rule-guard] judge failed; response released unchecked: ${error?.message ?? String(error)}`);
    if (options.signal?.aborted) return;
    for (const chunk of chunks) yield chunk;
    return;
  }
  if (options.signal?.aborted) return;

  if (!verdict.violated) {
    state.consecutiveViolations = 0;
    logAudit(settings, cwd, session, {
      event: 'pass',
      provider: options.provider,
      model: options.model,
      ruleSources: sources.map(source => source.id),
      candidateChars: JSON.stringify(candidate).length,
    });
    for (const chunk of chunks) yield chunk;
    return;
  }

  const source = verdict.source;
  state.consecutiveViolations += 1;
  const strike = state.consecutiveViolations;
  const weightBefore = state.weights[source.id] ?? 1;
  const weightAfter = weightBefore + settings.ruleWeightStep;
  state.weights[source.id] = weightAfter;
  const canRegenerate = strike <= settings.maxRegenerations;

  const reason = `规则守卫：违反「${source.title}」[${source.id}] — ${verdict.reason}`;
  let cancelError;
  try {
    agent.cancel({ kind: 'hook', reason }, { keepInbox: true });
  } catch (error) {
    cancelError = error;
    console.error(`[rule-guard] failed to cancel violating turn: ${error?.message ?? String(error)}`);
  }

  let followupError;
  if (canRegenerate) {
    const correction = renderCorrection({
      source,
      verdict,
      weightBefore,
      weightAfter,
      strike,
      maxRegenerations: settings.maxRegenerations,
    });
    try {
      agent.followup(makeCorrectionMessage(correction));
    } catch (error) {
      followupError = error;
      console.error(`[rule-guard] failed to enqueue regeneration: ${error?.message ?? String(error)}`);
    }
  }

  logAudit(settings, cwd, session, {
    event: 'violation',
    provider: options.provider,
    model: options.model,
    ruleId: source.id,
    ruleTitle: source.title,
    ruleQuote: verdict.ruleQuote,
    quoteVerified: verdict.quoteVerified,
    reason: verdict.reason,
    evidence: verdict.evidence.slice(0, 500),
    candidateChars: JSON.stringify(candidate).length,
    candidateClipped: candidate.clipped === true,
    strike,
    canRegenerate,
    weightBefore,
    weightAfter,
    cancelError: cancelError ? String(cancelError?.message ?? cancelError) : undefined,
    followupError: followupError ? String(followupError?.message ?? followupError) : undefined,
  });
  console.warn(`[rule-guard] blocked violating response in session ${session.id}: ${source.id} (${verdict.reason})`);

  if (!options.signal?.aborted) {
    throw new Error('规则守卫已拦截违规回复，但当前回合未能被取消。');
  }
  // Returning without yielding discards every violating chunk. The agent loop
  // observes its aborted signal, settles no visible assistant message, and the
  // follow-up correction queued above starts the next turn after quiescence.
}

export function applyGuard(ctx, rawConfig, options = {}) {
  const settings = normalizeSettings(rawConfig);
  if ((settings.judgeProvider.length > 0) !== (settings.judgeModel.length > 0)) {
    console.warn('[rule-guard] set both judgeProvider and judgeModel; using the guarded call route instead');
  }
  const store = options.store ?? new RuleStore(options.storePath ?? defaultRuleStorePath());
  const sessions = new Map();

  const offStream = ctx.on('llm/stream', (options, next) => {
    if (!isGuardRequest(ctx, options, settings, store)) return next();
    const state = getSessionState(sessions, options.sessionId);
    return guardStream({ ctx, options, next, settings, state, store });
  });

  attachRuleGuardWeb(ctx, { settings, store });

  let offDisposed;
  try {
    offDisposed = ctx.on('agent/disposed', ({ agent }) => {
      sessions.delete(agent.id);
    });
  } catch {
    // The stream registration remains valid even if disposal observation is unavailable.
  }

  return () => {
    if (typeof offStream === 'function') offStream();
    if (typeof offDisposed === 'function') offDisposed();
    sessions.clear();
  };
}

export { DEFAULTS as DEFAULT_SETTINGS };
