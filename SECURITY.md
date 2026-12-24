# Security

## Reporting

Please do not open a public issue for a vulnerability. Once the GitHub
repository is published, use its **Security → Report a vulnerability** flow
(GitHub Security Advisory). Include reproduction steps, affected version and
impact. If no advisory channel exists yet, contact the repository owner
privately before disclosure.

## Security model

- The in-app manager uses same-origin HTTP routes under `/rule-guard`. The DSH
  Web server's default authenticated route policy applies (`auth: 'required'`);
  an unauthenticated request observed in the local profile received `401`.
- Request bodies are size-limited, parsed strictly and validated for rule text,
  name, scope and target. Session targets must be live agents; Agent targets
  must be installed presets.
- Rules are stored as plain data under the profile's `rule-guard/rules.json`.
  They are not executed as code.
- The guard is **not a sandbox**. It checks only reasoning blocks exposed by the
  provider and may miss content in hidden chain-of-thought. The judge is an
  LLM-as-judge and can be wrong or prompt-injected. Judge failures currently
  fail open by design.
- Each guarded response sends its candidate reasoning, visible text and
  proposed tool calls to a judge model route. Review data-handling before
  enabling on sensitive sessions.
- DSH plugins run with host permissions. Install only from a source you trust;
  a marketplace listing is not a security audit.
