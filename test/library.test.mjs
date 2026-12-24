import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { createRuleGuardHandler, validateTarget } from '../src/api.js';
import { normalizeSettings } from '../src/guard.js';
import { RuleStore, RuleStoreError } from '../src/store.js';

function makeContext() {
  const session = { id: 'session-1', header: { agentPreset: 'standard' } };
  const agent = { id: 'session-1', session };
  const presets = [
    { id: 'standard', name: 'Standard' },
    { id: 'ptc', name: 'PTC workshop' },
  ];
  return {
    agents: {
      list: () => [agent],
      get: id => (id === 'session-1' ? agent : undefined),
    },
    get(name) {
      if (name === 'agentPresets') {
        return {
          list: async () => presets,
          presetForSession: s => s.header?.agentPreset ?? null,
        };
      }
      return undefined;
    },
  };
}

function makeRequest(method, url, body) {
  const payload = body === undefined ? [] : [Buffer.from(JSON.stringify(body), 'utf8')];
  const req = Readable.from(payload);
  req.method = method;
  req.url = url;
  return req;
}

function makeResponse() {
  return {
    statusCode: 0,
    headers: {},
    payload: undefined,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(data) {
      const text = Buffer.from(data).toString('utf8');
      this.payload = text ? JSON.parse(text) : undefined;
    },
  };
}

async function call(handler, method, url, body) {
  const res = makeResponse();
  await handler(makeRequest(method, url, body), res);
  return { status: res.statusCode, body: res.payload, headers: res.headers };
}

test('RuleStore persists scoped rules and filters by matching agent or session', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-rule-library-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'rules.json');
  const store = new RuleStore(file);
  const a = store.create({ name: '全局', text: '永远遵守。', scope: 'all' });
  const b = store.create({ name: '本会话', text: '只对本会话。', scope: 'session', target: 'session-1' });
  const c = store.create({ name: '预设', text: '使用标准预设时。', scope: 'agent', target: 'standard' });
  const d = store.create({ name: '停用', text: '停用的。', scope: 'all', enabled: false });
  assert.equal(store.armed, true);
  assert.equal(store.revision, 4);
  assert.equal(a.target, '');
  assert.deepEqual(store.rulesFor({ sessionId: 'session-1', agentPreset: 'standard' }).map(r => r.id), [a.id, b.id, c.id]);
  assert.deepEqual(store.rulesFor({ sessionId: 'other', agentPreset: 'ptc' }).map(r => r.id), [a.id]);

  const reloaded = new RuleStore(file);
  assert.equal(reloaded.list().length, 4);
  assert.equal(reloaded.get(d.id).enabled, false);
  reloaded.update(d.id, { enabled: true });
  assert.equal(reloaded.get(d.id).enabled, true);
  reloaded.remove(b.id);
  assert.equal(reloaded.get(b.id), undefined);
  assert.equal(reloaded.armed, true);
  reloaded.update(a.id, { enabled: false });
  reloaded.update(c.id, { enabled: false });
  reloaded.update(d.id, { enabled: false });
  assert.equal(reloaded.armed, false);
});

test('RuleStore enforces required text, known scope, non-empty target, and bounds', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-rule-library-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = new RuleStore(path.join(dir, 'rules.json'));
  assert.throws(() => store.create({ text: '   ', scope: 'all' }), err => err instanceof RuleStoreError && err.code === 'text-required');
  assert.throws(() => store.create({ text: 'x', scope: 'world' }), /适用范围必须是/);
  assert.throws(() => store.create({ text: 'x', scope: 'session' }), /请选择一个会话目标/);
  assert.throws(() => store.create({ text: 'x', scope: 'agent', target: ' ' }), /请选择一个 Agent 预设目标/);
  assert.throws(() => store.create({ text: 'x', scope: 'all', name: 'a'.repeat(81) }), /规则名称不能超过/);
  assert.equal(store.list().length, 0);
});

test('RuleStore has exact target and name bounds without partial writes', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-rule-library-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'rules.json');
  const store = new RuleStore(file);
  assert.throws(() => store.create({ text: 'x'.repeat(12001), scope: 'all' }), /规则内容不能超过/);
  assert.equal(store.list().length, 0);
  const rule = store.create({ text: 'x', scope: 'all' });
  assert.throws(() => store.update(rule.id, { scope: 'session', target: '' }), /请选择一个会话目标/);
  assert.deepEqual(store.get(rule.id), rule);
  assert.throws(() => store.update('missing', { text: 'x' }), err => err.code === 'not-found');
  assert.throws(() => store.remove('missing'), err => err.code === 'not-found');
});

test('HTTP state lists live sessions/presets and reports armed state', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-rule-library-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const ctx = makeContext();
  const store = new RuleStore(path.join(dir, 'rules.json'));
  const settings = normalizeSettings({});
  const handler = createRuleGuardHandler(ctx, { settings, store });

  const initial = await call(handler, 'GET', '/rule-guard/state');
  assert.equal(initial.status, 200);
  assert.equal(initial.body.armed, false);
  assert.deepEqual(initial.body.sessions, [{ id: 'session-1', agentPreset: 'standard', origin: null }]);
  assert.deepEqual(initial.body.presets.map(p => p.id), ['standard', 'ptc']);
  assert.equal(initial.headers['cache-control'], 'no-store');

  const all = await call(handler, 'POST', '/rule-guard/rules', {
    name: '全局规则', text: '不得泄露密钥。', scope: 'all', target: 'ignored',
  });
  assert.equal(all.status, 200);
  assert.equal(all.body.rule.scope, 'all');
  assert.equal(all.body.rule.target, '');
  assert.equal(all.body.armed, true);

  const session = await call(handler, 'POST', '/rule-guard/rules', {
    name: '会话规则', text: '只在本会话。', scope: 'session', target: 'session-1',
  });
  assert.equal(session.status, 200);
  const preset = await call(handler, 'POST', '/rule-guard/rules', {
    name: '预设规则', text: '在标准预设里。', scope: 'agent', target: 'standard',
  });
  assert.equal(preset.status, 200);

  const after = await call(handler, 'GET', '/rule-guard/state');
  assert.equal(after.body.rules.length, 3);
  assert.equal(after.body.revision, 3);
});

test('HTTP create/update validates scope target and supports edit, toggle, delete', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-rule-library-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const ctx = makeContext();
  const store = new RuleStore(path.join(dir, 'rules.json'));
  const handler = createRuleGuardHandler(ctx, { settings: normalizeSettings({}), store });

  const badScope = await call(handler, 'POST', '/rule-guard/rules', { text: 'x', scope: 'everything' });
  assert.equal(badScope.status, 400);
  assert.equal(badScope.body.error.code, 'invalid-scope');
  const emptyText = await call(handler, 'POST', '/rule-guard/rules', { text: '', scope: 'all' });
  assert.equal(emptyText.status, 400);
  assert.equal(emptyText.body.error.code, 'text-required');
  const badSession = await call(handler, 'POST', '/rule-guard/rules', { text: 'x', scope: 'session', target: 'not-live' });
  assert.equal(badSession.status, 400);
  assert.equal(badSession.body.error.code, 'unknown-session');
  const badPreset = await call(handler, 'POST', '/rule-guard/rules', { text: 'x', scope: 'agent', target: 'not-a-preset' });
  assert.equal(badPreset.status, 400);
  assert.equal(badPreset.body.error.code, 'unknown-agent-preset');

  const created = await call(handler, 'POST', '/rule-guard/rules', { text: '第一版', scope: 'all' });
  const id = created.body.rule.id;
  const edited = await call(handler, 'POST', '/rule-guard/rules', { id, text: '第二版', enabled: false });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.rule.text, '第二版');
  assert.equal(edited.body.rule.enabled, false);
  assert.equal(edited.body.rule.name, '');
  assert.equal(edited.body.armed, false);
  const deleted = await call(handler, 'POST', '/rule-guard/rules/delete', { id });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.removed.id, id);
  const missing = await call(handler, 'POST', '/rule-guard/rules', { id, text: 'no' });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'rule-not-found');
});

test('validateTarget accepts only live sessions and installed presets', async () => {
  const ctx = makeContext();
  const presets = [{ id: 'standard' }];
  await validateTarget(ctx, 'all', '', presets);
  await validateTarget(ctx, 'session', 'session-1', presets);
  await validateTarget(ctx, 'agent', 'standard', presets);
  await assert.rejects(validateTarget(ctx, 'session', 'gone', presets), /该会话当前不在线/);
  await assert.rejects(validateTarget(ctx, 'agent', 'gone', presets), /未找到该 Agent 预设/);
});
