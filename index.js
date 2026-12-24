/**
 * Rule guard: buffer one main-agent response, judge its reasoning and output
 * against user-supplied rules, and abort before release when a rule is broken.
 */
import { applyGuard } from './src/guard.js';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const name = 'rule-guard';
export const inject = ['llm', 'agents'];

// A linked workspace plugin may not see the profile's dependency directory.
// Keep the schema when the runtime resolves it, and stay loadable (with the
// same defaults applied in normalizeSettings) when it does not.
async function loadSchema() {
  try {
    const candidate = (await import('@deepseek-ai/schemastery')).default;
    if (candidate !== undefined) return candidate;
  } catch {
    // A linked workspace package may not resolve the DSH peer from its own path.
  }
  const candidates = [];
  if (process.env.DSH_INSTALL_DIR) {
    candidates.push(path.resolve(process.env.DSH_INSTALL_DIR, '..', 'schemastery', 'lib', 'index.mjs'));
    candidates.push(path.resolve(process.env.DSH_INSTALL_DIR, '..', '..', '@deepseek-ai', 'schemastery', 'lib', 'index.mjs'));
  }
  if (process.env.DSH_PROFILE_DIR) {
    candidates.push(path.join(
      process.env.DSH_PROFILE_DIR,
      'node_modules',
      '@deepseek-ai',
      'schemastery',
      'lib',
      'index.mjs',
    ));
  }
  const appRoot = path.dirname(process.execPath);
  candidates.push(path.join(appRoot, 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'schemastery', 'lib', 'index.mjs'));
  candidates.push(path.join(appRoot, 'resources', 'app', 'dsh', 'node_modules', '@deepseek-ai', 'schemastery', 'lib', 'index.mjs'));
  for (const entry of candidates) {
    try {
      const candidate = (await import(pathToFileURL(entry).href)).default;
      if (candidate !== undefined) return candidate;
    } catch {
      // Try the next installed location.
    }
  }
  return undefined;
}

const Schema = await loadSchema();

export const Config = Schema === undefined ? undefined : Schema.object({
  enabled: Schema.boolean().default(true).description('Enable rule checking.'),
  ruleFiles: Schema.array(Schema.string()).default([]).description(
    'Rule files. Absolute paths, or paths relative to the session working directory.',
  ),
  rulePrompt: Schema.string().default('').description('Additional authoritative rules written directly in the config.'),
  includeSystemPrompt: Schema.boolean().default(false).description(
    'Also treat the current system prompt as an authoritative rule source.',
  ),
  includeUserPrompt: Schema.boolean().default(false).description(
    'Also treat the latest human prompt as an authoritative rule source.',
  ),
  judgeProvider: Schema.string().default('').description(
    'Optional provider for the judge. Set both judgeProvider and judgeModel; empty uses the guarded call route.',
  ),
  judgeModel: Schema.string().default('').description('Optional model for the judge.'),
  judgeMaxTokens: Schema.number().min(200).max(8000).default(1400).description(
    'Output-token ceiling for the judge response.',
  ),
  judgeTimeoutMs: Schema.number().min(1000).max(300000).default(45000).description(
    'Per-check timeout for the judge request.',
  ),
  maxRegenerations: Schema.number().min(0).max(10).default(2).description(
    'Automatic regeneration attempts allowed after consecutive violations.',
  ),
  ruleWeightStep: Schema.number().min(0).max(10).default(1).description(
    'Weight added to a violated source in the judge rule list after each violation; higher-weight sources sort first. This is not a model-weight change.',
  ),
  maxRuleChars: Schema.number().min(1000).max(200000).default(30000).description(
    'Total character budget for authoritative rule text per check.',
  ),
  maxCandidateChars: Schema.number().min(2000).max(500000).default(80000).description(
    'Character budget for the reasoning/output/tool-call candidate sent to the judge.',
  ),
  auditLog: Schema.string().default('').description(
    'Optional JSONL audit-log path. Absolute, or relative to the session working directory.',
  ),
});

export function apply(ctx, config) {
  return applyGuard(ctx, config);
}
