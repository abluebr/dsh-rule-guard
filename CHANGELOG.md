# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses
[Semantic Versioning](https://semver.org/).

## [0.2.0] - 2026-12-24

### Added

- In-app rule library with a two-column settings panel in **Settings → Agent constraint toolkit**
  and on the **Agent constraint toolkit** bundle page.
- Required scope for every rule: **Session**, **Agent preset**, or **All**.
- Validated create / edit / enable / disable / delete operations backed by a
  profile-local JSON store, with authenticated same-origin API routes.
- Chinese and English UI copy; responsive layout using DSH theme tokens.
- Publishable `dsh-rule-guard` package metadata, MIT license, English README,
  validation script, package smoke tests and GitHub Actions CI.

### Changed

- Bundled all source, tests, metadata and docs in the `agent约束工具` project folder.
- Rule weight now means weight in the judge's rule list (higher weights sort first)
  and a reminder in the correction message. Model weights are never modified.

## [0.1.0] - 2026-12-24

### Added

- Initial host-only guard on the DSH `llm/stream` waterfall.
- Buffered pre-release judgment of exposed reasoning, visible text and proposed
  tool calls.
- Violation handling: withhold chunks, cancel the turn with inbox preserved,
  enqueue a cited correction and require regeneration within a retry cap.
- Rule files, inline rule prompt, optional system/user prompt sources, judge
  route override, audit JSONL and unit tests.
