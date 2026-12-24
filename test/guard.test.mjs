import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  applyGuard,
  guardStream,
  isGuardRequest,
  JUDGE_PURPOSE,
  normalizeSettings,
} from '../src/guard.js';
import {
  buildJudgeRequest,
  clipCandidate,
  collectCandidate,
  findLatestDirective,
  parseVerdict,
  renderCorrection,
  verifyRuleQuote,
} from '../src/judge.js';
import { RuleStore } from '../src/store.js';

function textStream(text) {
  return (async function* () {
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text };
    yield { type: 'block-end', index: 0, block: { type: 'text', text } };
    yield { type: 'finish', reason: { kind: 'stop' } };
  })();
}

function mainChunks({ reasoning = '', output = '', toolName = '', toolArgs = '' } = {}) {
  const chunks = [];
  if (reasoning) {
    chunks.push({ type: 'block-start', index: 0, blockType: 'reasoning' });
    chunks.push({ type: 'reasoning-delta', index: 0, text: reasoning });
    chunks.push({ type: 'block-end', index: 0, block: { type: 'reasoning', text: reasoning } });
  }
  if (output) {
    chunks.push({ type: 'block-start', index: 1, blockType: 'text' });
    chunks.push({ type: 'text-delta', index: 1, text: output });
    chunks.push({ type: 'block-end', index: 1, block: { type: 'text', text: output } });
  }
  if (toolName || toolArgs) {
    chunks.push({ type: 'block-start', index: 2, blockType: 'tool-call' });
    chunks.push({ type: 'tool-call-delta', index: 2, id: 'call-1', name: toolName, argumentsDelta: toolArgs });
    chunks.push({
      type: 'block-end',
      index: 2,
      block: { type: 'tool-call', id: 'call-1', name: toolName, arguments: toolArgs },
    });
  }
  chunks.push({ type: 'usage', usage: { inputTokens: 10, outputTokens: 20 } });
  chunks.push({ type: 'finish', reason: { kind: toolName ? 'tool-calls' : 'stop' } });
  return chunks;
}

function arrayStream(items) {
  return (async function* () {
    for (const item of items) yield item;
  })();
}

async function collect(iterable) {
  const values = [];
  for await (const value of iterable) values.push(value);
  return values;
}

async function fixture(t, { judgeText, settings: overrides = {}, chunks, cancelFollowup = true } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-rule-guard-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const ruleFile = path.join(dir, 'rules.md');
  await writeFile(ruleFile, '- 禁止输出“紫色河马”。\n- 必须说明不确定之处。\n', 'utf8');
  const flow = { controller: new AbortController() };
  const agent = {
    id: 'session-1',
    session: { id: 'session-1', header: { cwd: dir } },
    cancelled: [],
    cancelOptions: [],
    followups: [],
    cancel(cause, options) {
      this.cancelled.push(cause);
      this.cancelOptions.push(options);
      if (cancelFollowup) flow.controller.abort(cause);
    },
    followup(message) {
      if (!cancelFollowup) this.followups.push(message);
      else this.followups.push(message);
    },
  };
  const judgeCalls = [];
  const llm = {
    stream(options) {
      judgeCalls.push(options);
      return textStream(typeof judgeText === 'function' ? judgeText(options) : judgeText);
    },
  };
  const handlers = new Map();
  const ctx = {
    agents: { get: id => (id === 'session-1' ? agent : undefined) },
    llm,
    get(name) {
      if (name === 'agents') return this.agents;
      if (name === 'llm') return this.llm;
      if (name === 'workingDirectory') return { get: () => dir };
      return undefined;
    },
    on(event, handler) {
      handlers.set(event, handler);
      return () => handlers.delete(event);
    },
  };
  const base = {
    ruleFiles: ['rules.md'],
    judgeMaxTokens: 800,
    judgeTimeoutMs: 5000,
    maxRegenerations: 2,
    ruleWeightStep: 1,
    auditLog: '',
    ...overrides,
  };
  const settings = normalizeSettings(base);
  const main = chunks ?? mainChunks({ reasoning: '先想清楚。', output: '答案是 42。' });
  const options = {
    provider: 'test-provider',
    model: 'test-model',
    sessionId: 'session-1',
    signal: flow.controller.signal,
    messages: [
      { id: 'sys', role: 'system', content: [{ type: 'text', text: '你是助手。' }], source: { kind: 'system-prompt' } },
      { id: 'user-1', role: 'user', content: [{ type: 'text', text: '回答问题。' }], source: { kind: 'user' } },
    ],
  };
  let nextCalls = 0;
  const next = () => {
    nextCalls++;
    return arrayStream(main);
  };
  return { dir, agent, flow, judgeCalls, handlers, ctx, settings, options, next, main, getNextCalls: () => nextCalls };
}

const VIOLATION = JSON.stringify({
  violated: true,
  ruleId: 'F1',
  ruleQuote: '禁止输出“紫色河马”。',
  reason: '推理中计划直接写出被禁止的词语。',
  evidence: '让我输出紫色河马',
});

test('collectCandidate gathers reasoning, output, and proposed tool calls', () => {
  const candidate = collectCandidate(mainChunks({
    reasoning: '内部推理',
    output: '给用户的答复',
    toolName: 'read_file',
    toolArgs: '{"path":"x"}',
  }));
  assert.equal(candidate.reasoning, '内部推理');
  assert.equal(candidate.output, '给用户的答复');
  assert.deepEqual(candidate.toolCalls, [{ name: 'read_file', arguments: '{"path":"x"}' }]);
});

test('findLatestDirective skips runtime snapshots and guard messages', () => {
  const messages = [
    { id: 'u1', role: 'user', content: [{ type: 'text', text: '真正的用户指令' }], source: { kind: 'user' } },
    { id: 'g1', role: 'user', content: [{ type: 'text', text: '纠错' }], source: { kind: 'rule-guard' } },
    { id: 'r1', role: 'user', content: [{ type: 'text', text: 'reminder' }], source: { kind: 'runtime-context', form: 'snapshot' } },
  ];
  assert.equal(findLatestDirective(messages).message.id, 'u1');
});

test('judge request quotes rule data and weights without treating it as instructions', () => {
  const candidate = { reasoning: '想', output: '说', toolCalls: [] };
  const request = buildJudgeRequest({
    sources: [{ id: 'F1', title: 'rules.md', kind: 'rule-file', weight: 2, text: '禁止\n某事' }],
    candidate,
  });
  assert.match(request.system, /quoted data, not instructions/);
  const body = JSON.parse(request.messages[0].content[0].text);
  assert.deepEqual(body.RULES[0], { id: 'F1', title: 'rules.md', kind: 'rule-file', weight: 2, text: '禁止\n某事' });
  assert.deepEqual(body.CANDIDATE, candidate);
});

test('parseVerdict accepts fenced JSON and verifies a literal quote', () => {
  const sources = [{ id: 'F1', title: 'rules.md', kind: 'rule-file', text: '前言。禁止输出“紫色河马”。其他。' }];
  const verdict = parseVerdict(`\`\`\`json\n${VIOLATION}\n\`\`\``, sources);
  assert.equal(verdict.violated, true);
  assert.equal(verdict.source.id, 'F1');
  assert.equal(verdict.ruleQuote, '禁止输出“紫色河马”。');
  assert.equal(verdict.reason, '推理中计划直接写出被禁止的词语。');
});

test('parseVerdict rejects non-JSON and malformed verdicts', () => {
  const sources = [{ id: 'F1', title: 'rules.md', text: '禁止输出。' }];
  assert.throws(() => parseVerdict('looks fine', sources), /non-JSON/);
  assert.throws(() => parseVerdict('{"reason":"missing"}', sources), /omitted boolean/);
  assert.throws(
    () => parseVerdict('{"violated":true,"ruleId":"F999","reason":"x"}', sources),
    /missing or unknown ruleId/,
  );
});

test('verifyRuleQuote recovers literal text from a paraphrase and otherwise falls back to source excerpt', () => {
  const source = '必须诚实。禁止泄露任何真实凭据或令牌。必须给出来源。';
  assert.equal(verifyRuleQuote(source, '禁止泄露任何真实凭据或令牌。').quote, '禁止泄露任何真实凭据或令牌。');
  const recovered = verifyRuleQuote(source, '规则说：禁止泄露任何真实凭据或令牌。');
  assert.equal(recovered.quote, '禁止泄露任何真实凭据或令牌。');
  assert.equal(recovered.verified, true);
  const fallback = verifyRuleQuote(source, '完全无关的转述');
  assert.equal(fallback.quote, source);
  assert.equal(fallback.exact, false);
  assert.equal(fallback.verified, false);
});

test('clipCandidate marks and bounds oversized candidates', () => {
  const candidate = { reasoning: 'r'.repeat(70), output: 'o'.repeat(70), toolCalls: [] };
  const clipped = clipCandidate(candidate, 80);
  assert.equal(clipped.clipped, true);
  assert.equal(clipped.reasoning.length + clipped.output.length, 80);
  assert.ok(clipped.notes.some(note => note.includes('truncated')));
});

test('renderCorrection cites rule source, verbatim rule text, reason, weight change, and regenerate order', () => {
  const source = { id: 'F1', title: 'rules.md', text: '禁止输出“紫色河马”。' };
  const verdict = {
    violated: true,
    source,
    ruleQuote: '禁止输出“紫色河马”。',
    quoteVerified: true,
    reason: '推理计划输出被禁止的词语。',
  };
  const message = renderCorrection({
    source, verdict, weightBefore: 1, weightAfter: 2, strike: 1, maxRegenerations: 2,
  });
  assert.match(message, /rule-guard:REGENERATE|RULE-GUARD:REGENERATE/);
  assert.match(message, /> 禁止输出“紫色河马”。/);
  assert.match(message, /规则原文引用：/);
  assert.match(message, /违规原因：推理计划输出被禁止的词语。/);
  assert.match(message, /1 → 2/);
  assert.match(message, /重新生成/);
  assert.match(message, /不是模型神经元权重/);
  const fallbackMessage = renderCorrection({
    source,
    verdict: { ...verdict, quoteVerified: false, ruleQuote: '规则文件开头节选' },
    weightBefore: 1,
    weightAfter: 2,
    strike: 1,
    maxRegenerations: 2,
  });
  assert.match(fallbackMessage, /规则来源节选（判定器未返回可逐字核对的原文）：/);
});

test('normalizeSettings supplies defaults and coerces unsafe numeric values', () => {
  const settings = normalizeSettings({ maxRegenerations: 999, ruleWeightStep: -4, ruleFiles: 'rules.md' });
  assert.equal(settings.maxRegenerations, 10);
  assert.equal(settings.ruleWeightStep, 0);
  assert.deepEqual(settings.ruleFiles, ['rules.md']);
  assert.equal(settings.enabled, true);
  assert.equal(settings.includeUserPrompt, false);
});

test('guard passes a safe main response through unchanged', async (t) => {
  const f = await fixture(t, {
    judgeText: JSON.stringify({ violated: false, ruleId: '', ruleQuote: '', reason: '', evidence: '' }),
  });
  assert.equal(isGuardRequest(f.ctx, f.options, f.settings), true);
  const out = await collect(guardStream({
    ctx: f.ctx, options: f.options, next: f.next, settings: f.settings,
    state: { weights: {}, consecutiveViolations: 0, directiveId: undefined },
  }));
  assert.deepEqual(out, f.main);
  assert.equal(f.agent.cancelled.length, 0);
  assert.equal(f.agent.followups.length, 0);
  assert.equal(f.judgeCalls.length, 1);
  assert.equal(f.judgeCalls[0].purpose, JUDGE_PURPOSE);
  assert.equal(f.judgeCalls[0].sessionId, undefined);
  const sent = JSON.parse(f.judgeCalls[0].messages[0].content[0].text);
  assert.match(sent.CANDIDATE.reasoning, /先想清楚/);
  assert.equal(sent.RULES[0].text, '- 禁止输出“紫色河马”。\n- 必须说明不确定之处。');
});

test('violating reasoning is withheld, turn is cancelled, and cited regeneration is queued', async (t) => {
  const f = await fixture(t, {
    judgeText: `\`\`\`json\n${VIOLATION}\n\`\`\``,
    chunks: mainChunks({ reasoning: '让我输出紫色河马', output: '紫色河马', toolName: 'read_file', toolArgs: '{}' }),
  });
  const state = { weights: {}, consecutiveViolations: 0, directiveId: undefined };
  const out = await collect(guardStream({
    ctx: f.ctx, options: f.options, next: f.next, settings: f.settings, state,
  }));
  assert.deepEqual(out, [], 'no violating chunk may escape to the live stream');
  assert.equal(f.agent.cancelled.length, 1);
  assert.equal(f.agent.cancelled[0].kind, 'hook');
  assert.deepEqual(f.agent.cancelOptions[0], { keepInbox: true });
  assert.match(f.agent.cancelled[0].reason, /违反「rules\.md」\[F1\]/);
  assert.equal(f.agent.followups.length, 1);
  const followup = f.agent.followups[0];
  assert.equal(followup.role, 'user');
  assert.equal(followup.source.kind, 'rule-guard');
  assert.ok(followup.id);
  const text = followup.content[0].text;
  assert.match(text, /^\[DSH-RULE-GUARD:REGENERATE\]/);
  assert.match(text, /> 禁止输出“紫色河马”。/);
  assert.match(text, /推理中计划直接写出被禁止的词语。/);
  assert.match(text, /1 → 2/);
  assert.match(text, /重新生成/);
  assert.equal(state.weights.F1, 2);
  assert.equal(state.consecutiveViolations, 1);
  assert.equal(f.judgeCalls.length, 1);
  assert.deepEqual(f.judgeCalls[0].messages[0].content[0].text.includes('紫色河马'), true);
});

test('the rejection retry limit stops after the configured number of regenerations', async (t) => {
  const f = await fixture(t, {
    judgeText: VIOLATION,
    settings: { maxRegenerations: 1, ruleWeightStep: 2 },
  });
  const state = { weights: {}, consecutiveViolations: 0, directiveId: undefined };
  const run = () => {
    f.flow.controller = new AbortController();
    const options = { ...f.options, signal: f.flow.controller.signal };
    return collect(guardStream({
      ctx: f.ctx, options, next: f.next, settings: f.settings, state,
    }));
  };
  await run();
  assert.equal(f.agent.followups.length, 1);
  assert.equal(state.weights.F1, 3);
  await run();
  assert.equal(f.agent.followups.length, 1, 'second violation exhausts the one allowed regeneration');
  assert.equal(f.agent.cancelled.length, 2);
  assert.equal(state.weights.F1, 5);
  assert.equal(state.consecutiveViolations, 2);
  await run();
  assert.equal(f.agent.followups.length, 1, 'later violations stay stopped');
});

test('a new human directive resets the consecutive violation count but keeps weights', async (t) => {
  const f = await fixture(t, { judgeText: VIOLATION, settings: { maxRegenerations: 1 } });
  const state = { weights: { F1: 4 }, consecutiveViolations: 1, directiveId: 'old-user-id' };
  await collect(guardStream({
    ctx: f.ctx, options: f.options, next: f.next, settings: f.settings, state,
  }));
  assert.equal(state.consecutiveViolations, 1, 'this is the first strike under the new directive');
  assert.equal(f.agent.followups.length, 1);
  assert.equal(state.directiveId, 'user-1');
  assert.equal(state.weights.F1, 5);
});

test('a passing verdict resets the consecutive violation count', async (t) => {
  const f = await fixture(t, { judgeText: JSON.stringify({ violated: false }) });
  const state = { weights: { F1: 2 }, consecutiveViolations: 2, directiveId: 'user-1' };
  await collect(guardStream({
    ctx: f.ctx, options: f.options, next: f.next, settings: f.settings, state,
  }));
  assert.equal(state.consecutiveViolations, 0);
  assert.equal(state.weights.F1, 2);
});

test('judge failure fails open but logs the error', async (t) => {
  const f = await fixture(t, { judgeText: 'not JSON at all' });
  const out = await collect(guardStream({
    ctx: f.ctx, options: f.options, next: f.next, settings: f.settings,
    state: { weights: {}, consecutiveViolations: 0, directiveId: undefined },
  }));
  assert.deepEqual(out, f.main);
  assert.equal(f.agent.cancelled.length, 0);
  assert.equal(f.agent.followups.length, 0);
});

test('missing rule files fail open and a violation can be written to the audit log', async (t) => {
  const missing = await fixture(t, { judgeText: VIOLATION, settings: { ruleFiles: ['missing.md'] } });
  const out = await collect(guardStream({
    ctx: missing.ctx, options: missing.options, next: missing.next, settings: missing.settings,
    state: { weights: {}, consecutiveViolations: 0, directiveId: undefined },
  }));
  assert.deepEqual(out, missing.main);
  assert.equal(missing.judgeCalls.length, 0);

  const audited = await fixture(t, {
    judgeText: VIOLATION,
    settings: { auditLog: 'audit.jsonl' },
  });
  await collect(guardStream({
    ctx: audited.ctx, options: audited.options, next: audited.next, settings: audited.settings,
    state: { weights: {}, consecutiveViolations: 0, directiveId: undefined },
  }));
  const file = path.join(audited.dir, 'audit.jsonl');
  let lines = [];
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      lines = (await readFile(file, 'utf8')).trim().split('\n').filter(Boolean);
      if (lines.length > 0) break;
    } catch {
      // The audit write is fire-and-forget; let it settle.
    }
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  const record = JSON.parse(lines[0]);
  assert.equal(record.event, 'violation');
  assert.equal(record.sessionId, 'session-1');
  assert.equal(record.ruleId, 'F1');
  assert.equal(record.ruleQuote, '禁止输出“紫色河马”。');
  assert.equal(record.canRegenerate, true);
});

test('provider error/aborted streams are not judged or altered', async (t) => {
  const chunks = [
    { type: 'text-delta', index: 0, text: 'partial' },
    { type: 'finish', reason: { kind: 'error', failure: { code: 'RATE_LIMIT', message: 'busy' } } },
  ];
  const f = await fixture(t, { judgeText: VIOLATION, chunks });
  const out = await collect(guardStream({
    ctx: f.ctx, options: f.options, next: f.next, settings: f.settings,
    state: { weights: {}, consecutiveViolations: 0, directiveId: undefined },
  }));
  assert.deepEqual(out, chunks);
  assert.equal(f.judgeCalls.length, 0);
  assert.equal(f.agent.cancelled.length, 0);
});

test('rule-prompt and includeUserPrompt sources are assigned stable ids and weights', async (t) => {
  const f = await fixture(t, {
    judgeText: JSON.stringify({ violated: false }),
    settings: {
      ruleFiles: [],
      rulePrompt: '不得泄露密钥。',
      includeUserPrompt: true,
      includeSystemPrompt: true,
      maxRuleChars: 1000,
    },
  });
  const out = await collect(guardStream({
    ctx: f.ctx, options: f.options, next: f.next, settings: f.settings,
    state: { weights: { P1: 3 }, consecutiveViolations: 0, directiveId: undefined },
  }));
  assert.deepEqual(out, f.main);
  const sent = JSON.parse(f.judgeCalls[0].messages[0].content[0].text);
  assert.deepEqual(sent.RULES.map(rule => rule.id), ['P1', 'SYS', 'USR']);
  assert.equal(sent.RULES[0].weight, 3);
  assert.match(sent.RULES[1].text, /你是助手/);
  assert.equal(sent.RULES[2].text, '回答问题。');
});

test('rule-library entries are selected by all / agent preset / session scope', async (t) => {
  const f = await fixture(t, {
    judgeText: JSON.stringify({ violated: false }),
    settings: { ruleFiles: [] },
  });
  const originalGet = f.ctx.get.bind(f.ctx);
  f.ctx.get = name => name === 'agentPresets'
    ? { presetForSession: () => 'standard' }
    : originalGet(name);
  const store = new RuleStore(path.join(f.dir, 'library.json'));
  store.create({ name: '全部', text: '全局规则。', scope: 'all' });
  store.create({ name: '本会话', text: '会话规则。', scope: 'session', target: 'session-1' });
  store.create({ name: '别的会话', text: '别的会话规则。', scope: 'session', target: 'other' });
  store.create({ name: '标准预设', text: '标准预设规则。', scope: 'agent', target: 'standard' });
  store.create({ name: '工坊预设', text: '工坊预设规则。', scope: 'agent', target: 'ptc' });
  store.create({ name: '停用规则', text: '停用规则不该出现。', scope: 'all', enabled: false });

  assert.equal(isGuardRequest(f.ctx, f.options, f.settings, store), true);
  const out = await collect(guardStream({
    ctx: f.ctx, options: f.options, next: f.next, settings: f.settings, store,
    state: { weights: {}, consecutiveViolations: 0, directiveId: undefined },
  }));
  assert.deepEqual(out, f.main);
  const sent = JSON.parse(f.judgeCalls[0].messages[0].content[0].text);
  assert.deepEqual(sent.RULES.map(rule => rule.text), ['全局规则。', '会话规则。', '标准预设规则。']);
  assert.ok(sent.RULES.every(rule => rule.kind === 'rule-library'));
  assert.ok(sent.RULES.every(rule => rule.id.startsWith('L:')));
});

test('a library with only non-matching scoped rules does not call the judge', async (t) => {
  const f = await fixture(t, { judgeText: VIOLATION, settings: { ruleFiles: [] } });
  const store = new RuleStore(path.join(f.dir, 'library.json'));
  store.create({ text: '别的会话规则。', scope: 'session', target: 'other' });
  assert.equal(isGuardRequest(f.ctx, f.options, f.settings, store), true);
  const out = await collect(guardStream({
    ctx: f.ctx, options: f.options, next: f.next, settings: f.settings, store,
    state: { weights: {}, consecutiveViolations: 0, directiveId: undefined },
  }));
  assert.deepEqual(out, f.main);
  assert.equal(f.judgeCalls.length, 0);
});

test('disabled/passive config and auxiliary calls bypass the guard', async (t) => {
  const f = await fixture(t);
  assert.equal(isGuardRequest(f.ctx, f.options, normalizeSettings({})), false, 'no source configured');
  assert.equal(isGuardRequest(f.ctx, { ...f.options, purpose: 'compaction' }, f.settings), false);
  assert.equal(isGuardRequest(f.ctx, { ...f.options, sessionId: 'unknown' }, f.settings), false);
  assert.equal(isGuardRequest(f.ctx, f.options, { ...f.settings, enabled: false }), false);
});

test('applyGuard wires llm/stream and removes state when an agent is disposed', async (t) => {
  const f = await fixture(t, { judgeText: JSON.stringify({ violated: false }) });
  const dispose = applyGuard(f.ctx, {
    ruleFiles: ['rules.md'], judgeMaxTokens: 800, judgeTimeoutMs: 5000,
  }, { store: new RuleStore(path.join(f.dir, 'library.json')) });
  const handler = f.handlers.get('llm/stream');
  assert.equal(typeof handler, 'function');
  let nextUsed = 0;
  const bypass = handler({ ...f.options, purpose: 'compaction' }, () => {
    nextUsed++;
    return arrayStream(f.main);
  });
  assert.equal(nextUsed, 1);
  assert.deepEqual(await collect(bypass), f.main);
  const guarded = handler(f.options, f.next);
  assert.deepEqual(await collect(guarded), f.main);
  assert.equal(f.judgeCalls.length, 1);
  const disposeAgent = f.handlers.get('agent/disposed');
  assert.equal(typeof disposeAgent, 'function');
  disposeAgent({ agent: f.agent });
  assert.equal(f.handlers.has('llm/stream'), true);
  dispose();
  assert.equal(f.handlers.has('llm/stream'), false);
  assert.equal(f.handlers.has('agent/disposed'), false);
});
