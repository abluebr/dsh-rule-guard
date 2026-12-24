/** Persistent, user-editable rule library with session / agent / global scopes. */
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const RULE_SCOPES = Object.freeze(['session', 'agent', 'all']);
export const MAX_RULE_TEXT = 12000;
export const MAX_RULE_NAME = 80;
export const MAX_SCOPE_TARGET = 200;

export class RuleStoreError extends Error {
  constructor(message, code = 'invalid-rule') {
    super(message);
    this.name = 'RuleStoreError';
    this.code = code;
  }
}

export function defaultRuleStorePath() {
  const base = process.env.DSH_PROFILE_DIR || path.join(os.homedir(), '.dsh');
  return path.join(base, 'rule-guard', 'rules.json');
}

function copyRule(rule) {
  return {
    id: rule.id,
    name: rule.name,
    text: rule.text,
    scope: rule.scope,
    target: rule.target,
    enabled: rule.enabled,
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
  };
}

function cleanName(value) {
  const name = String(value ?? '').trim();
  if (name.length > MAX_RULE_NAME) {
    throw new RuleStoreError(`规则名称不能超过 ${MAX_RULE_NAME} 个字符`, 'name-too-long');
  }
  return name;
}

function cleanText(value) {
  const text = String(value ?? '').trim();
  if (!text) throw new RuleStoreError('请填写规则内容', 'text-required');
  if (text.length > MAX_RULE_TEXT) {
    throw new RuleStoreError(`规则内容不能超过 ${MAX_RULE_TEXT} 个字符`, 'text-too-long');
  }
  return text;
}

function cleanScope(value) {
  if (!RULE_SCOPES.includes(value)) {
    throw new RuleStoreError('适用范围必须是 session、agent 或 all', 'invalid-scope');
  }
  return value;
}

function cleanTarget(scope, value) {
  const target = String(value ?? '').trim();
  if (scope === 'all') return '';
  if (!target) {
    throw new RuleStoreError(
      scope === 'session' ? '请选择一个会话目标' : '请选择一个 Agent 预设目标',
      'target-required',
    );
  }
  if (target.length > MAX_SCOPE_TARGET) {
    throw new RuleStoreError(`作用目标不能超过 ${MAX_SCOPE_TARGET} 个字符`, 'target-too-long');
  }
  return target;
}

function normalizeRuleFields(input, previous = {}) {
  const scope = cleanScope(input.scope ?? previous.scope);
  return {
    name: cleanName(input.name ?? previous.name),
    text: cleanText(input.text ?? previous.text),
    scope,
    target: cleanTarget(scope, input.target ?? previous.target),
    enabled: typeof input.enabled === 'boolean' ? input.enabled : (previous.enabled ?? true),
  };
}

/** Small JSON file store. Writes are atomic within this process. */
export class RuleStore {
  constructor(file = defaultRuleStorePath()) {
    this.file = file;
    this.rules = [];
    this.revision = 0;
    this.load();
  }

  get armed() {
    return this.rules.some(rule => rule.enabled);
  }

  load() {
    if (!existsSync(this.file)) {
      this.rules = [];
      this.revision = 0;
      return;
    }
    try {
      const data = JSON.parse(readFileSync(this.file, 'utf8'));
      const items = Array.isArray(data?.rules) ? data.rules : [];
      this.rules = [];
      for (const raw of items) {
        if (!raw || typeof raw !== 'object') continue;
        try {
          const fields = normalizeRuleFields(raw);
          this.rules.push({
            id: typeof raw.id === 'string' && raw.id ? raw.id : randomUUID(),
            ...fields,
            createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
            updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
          });
        } catch (error) {
          console.warn(`[rule-guard] skipped invalid stored rule: ${error?.message ?? String(error)}`);
        }
      }
      this.revision = Number.isInteger(data?.revision) ? data.revision : this.rules.length;
    } catch (error) {
      this.rules = [];
      this.revision = 0;
      console.warn(`[rule-guard] cannot read rule library ${this.file}: ${error?.message ?? String(error)}`);
    }
  }

  persist() {
    this.revision += 1;
    mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify({ version: 1, revision: this.revision, rules: this.rules }, null, 2), 'utf8');
    renameSync(temp, this.file);
  }

  list() {
    return this.rules.map(copyRule);
  }

  get(id) {
    const rule = this.rules.find(item => item.id === id);
    return rule === undefined ? undefined : copyRule(rule);
  }

  create(input) {
    const fields = normalizeRuleFields(input);
    const now = Date.now();
    const rule = { id: randomUUID(), ...fields, createdAt: now, updatedAt: now };
    this.rules.push(rule);
    this.persist();
    return copyRule(rule);
  }

  update(id, input) {
    const index = this.rules.findIndex(item => item.id === id);
    if (index < 0) throw new RuleStoreError('规则不存在或已被删除', 'not-found');
    const previous = this.rules[index];
    const fields = normalizeRuleFields(input, previous);
    const rule = { ...previous, ...fields, updatedAt: Date.now() };
    this.rules[index] = rule;
    this.persist();
    return copyRule(rule);
  }

  remove(id) {
    const index = this.rules.findIndex(item => item.id === id);
    if (index < 0) throw new RuleStoreError('规则不存在或已被删除', 'not-found');
    const [removed] = this.rules.splice(index, 1);
    this.persist();
    return copyRule(removed);
  }

  /** Enabled rules whose scope matches one concrete live agent/session. */
  rulesFor({ sessionId, agentPreset }) {
    return this.rules
      .filter(rule => rule.enabled && (
        rule.scope === 'all'
        || (rule.scope === 'session' && rule.target === sessionId)
        || (rule.scope === 'agent' && typeof agentPreset === 'string' && rule.target === agentPreset)
      ))
      .map(copyRule);
  }
}
