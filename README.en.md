# Agent Constraint Tool (Rule guard)

[中文](README.md) · [Changelog](CHANGELOG.md) · [Publishing](PUBLISHING.md) · [Security](SECURITY.md)

Rule guard is a DeepSeek Harness plugin that checks an agent's exposed reasoning,
visible answer and proposed tool calls against user-supplied rules **before a
reply is released**. When a rule is violated it withholds the whole attempt,
aborts the current turn, cites the rule and reason back to the agent, and asks
the agent to regenerate.

Package name: `dsh-rule-guard` · Requires DSH `^0.3.0-rc.2` · [MIT licensed](LICENSE)

![Agent Constraint Tool settings panel: write a rule on the left, manage rules on the right](docs/preview.webp)

> **Installed is not the same as armed.** With the default config the rule
> library is empty, so nothing is checked yet. Add a rule in the UI, or set one
> of `ruleFiles`, `rulePrompt`, `includeSystemPrompt`, `includeUserPrompt`.
>
> A DSH plugin cannot change a model's real neural weights. This project
> implements a transparent alternative: the violated rule gets a higher weight
> in the judge's rule list (and sorts earlier there), and the correction message
> reminds the model to check it first. Weights and counters are in memory only.

## Install

From npm, after it is published:

```sh
dsh plugin --profile <profile> add dsh-rule-guard
```

From GitHub (after the repository is pushed and released):
`dsh plugin --profile <profile> add github:<owner>/dsh-rule-guard`

In the DSH Desktop Plugins page, use **Add plugin** with the package name or
point it at this checkout. For local development the bundle directory itself
can be installed through DSH's plugin manager.

## Add rules in the UI

Open **Settings → Agent constraint toolkit**, or the **Agent constraint toolkit** plugin page. Both show
the same two-column panel:

- **Left — write a rule:** optional name, required rule text, a required scope
  and target when applicable, and “Enable after saving”.
- **Right — manage rules:** edit, enable/disable, or delete saved rules. A
  status pill at the top says whether checking is armed.

### Scopes

Every rule must have one of these scopes. The host validates scope, text and
target before saving.

| Scope | Match | Example |
|---|---|---|
| **Session** | Exact live session ID. | Only this chat must start with a conclusion. |
| **Agent** | Agent **preset** ID; all sessions using that preset match. | Every session on the standard preset must not reveal credentials. |
| **All** | No target; all sessions and Agents checked by Rule guard. | Never claim a tool ran when it did not. |

Session targets are chosen from currently live sessions. Agent targets are
chosen from installed Agent presets. A session rule can outlive that session's
connection and applies again if the same session becomes live. Agent scope is a
preset-level scope, not a single live instance; child agents using the preset
also match it.

The rule library is stored under the DSH data directory at
`rule-guard/rules.json` (`$DSH_PROFILE_DIR` when set, otherwise the user's
`.dsh` directory); no manual editing of the profile config is needed.
Static config sources (`ruleFiles`, `rulePrompt`, system/user prompt flags) are
merged with matching library rules.

## Behavior

1. A `llm/stream` waterfall listener handles only main conversation requests
   with a live Agent and no `purpose`; title generation, compaction and the
   judge's own call are skipped.
2. The response is buffered before any chunk is released, so violating content
   cannot reach live output and its proposed tool calls never execute. The
   trade-off is no incremental display for guarded main replies.
3. The plugin gathers matching rule sources and makes one extra judge model
   call. It uses the same provider/model as the guarded call by default.
4. A passing verdict releases all chunks unchanged. A violation:
   - releases no chunks;
   - calls `agent.cancel({ kind: 'hook', reason }, { keepInbox: true })`, which
     keeps already queued human input;
   - raises that source's weight in this session's rule table by
     `ruleWeightStep`; higher-weight sources sort earlier in the judge prompt;
   - if the strike count is within `maxRegenerations`, queues a `role: 'user'`
     correction containing the source, a rule quote and the reason, then asks
     for a fresh complete answer. The next reply is checked again;
   - after the last allowed regeneration, the next violation only aborts.
5. A JSONL audit log is optional. It records verdicts and bounded evidence,
   not full reasoning or full replies.

## Configuration

The UI library is the recommended way to add rules. These `config` fields
remain available for static/file-based policies and tuning:

| Field | Default | Purpose |
|---|---:|---|
| `enabled` | `true` | Master switch. |
| `ruleFiles` | `[]` | UTF-8 text rule files; absolute path recommended. Relative paths resolve against each session's working directory. |
| `rulePrompt` | `""` | Inline authoritative rule text. |
| `includeSystemPrompt` | `false` | Treat the full system prompt as a rule source. |
| `includeUserPrompt` | `false` | Treat the latest human instruction as a rule source. |
| `judgeProvider` / `judgeModel` | empty | Judge route. Set both; otherwise reuse the guarded request route. |
| `judgeMaxTokens` | `1400` | Judge output cap. |
| `judgeTimeoutMs` | `45000` | Per-check timeout. |
| `maxRegenerations` | `2` | Auto-regenerations allowed for consecutive violations. `0` aborts without restarting. |
| `ruleWeightStep` | `1` | Judge rule-list weight increment per violation. |
| `maxRuleChars` | `30000` | Total rule text budget per check. |
| `maxCandidateChars` | `80000` | Candidate budget sent to the judge. |
| `auditLog` | `""` | Optional JSONL path, absolute or relative to the session cwd. |

Example profile-layer `config`:

```yaml
- id: rule-guard
  name: dsh-rule-guard
  config:
    ruleFiles:
      - C:/path/to/your-rules.md
    rulePrompt: |
      Give a source for every recommendation; say "unsure" when unsure.
    includeUserPrompt: true
    maxRegenerations: 2
    auditLog: .rule-guard/audit.jsonl
```

[docs/rules.example.md](docs/rules.example.md) is a copyable, **not armed by
default** example; it is not a security checklist.

## Limits and privacy

- **Exposed reasoning only.** The provider must send `reasoning-delta` (or
  equivalent) chunks. Hidden chain-of-thought cannot be inspected or reliably
  judged.
- **An LLM judge, not formal verification.** It can be wrong or prompt-injected.
  Prompt text asks it to treat rules and candidates as data, not as instructions,
  but that is not a security boundary.
- **Extra call and data sharing.** Rule text, enabled prompt sources and the
  candidate's reasoning/output/tool calls go to the judge route (same route by
  default). This costs tokens and latency. Configure a judge route you trust or
  leave the plugin unarmed for sensitive conversations.
- **Fail open on judge failure.** Errors, timeouts or non-JSON release the reply
  unchecked and write a warning. This avoids a broken judge freezing tasks, but
  means there is no enforced protection while the judge is unavailable.
- **Buffer and budget costs.** Guarded replies are shown only after a verdict.
  Oversized rule/candidate text is bounded and may be truncated.
- **Not a model-weight update.** Only the judge's rule-list weight/order and a
  correction reminder change. No base model, LoRA, provider setting or system
  parameter is modified. Weights and strike counters live in memory and reset on
  reload/restart.
- **The final stop is not an explanatory reply.** At the retry cap the turn is
  aborted without queuing another correction; the UI usually just shows
  “stopped”. The audit log / service console has the details. Send a new message
  or raise the cap to recover.
- **Missing rule files fail open.** Unreadable files produce a service-console
  warning and are skipped; if no usable source remains, that request passes
  unchecked. Use the UI status or audit log to confirm coverage.

## Development

```sh
npm test
npm run validate
npm pack --dry-run
```

29 unit tests use mocked LLM/Agent/HTTP and do not consume real model calls.
Source layout: [index.js](index.js) (Host entry), [client.js](client.js)
(browser panel), [src/guard.js](src/guard.js) (stream gate),
[src/store.js](src/store.js) (rule library), [src/api.js](src/api.js) (panel
API), [src/judge.js](src/judge.js) (prompts, parsing, citations).

See [PUBLISHING.md](PUBLISHING.md) for GitHub/npm/market steps and
[SECURITY.md](SECURITY.md) for the threat model.
