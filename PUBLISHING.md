# Publishing and marketplace submission

This folder is ready to become a standalone Git repository. Package name:
`dsh-rule-guard`; version: `0.2.0`; minimum DSH: `0.3.0-rc.2`.

## 1. Verify locally

```sh
npm test
npm run validate
npm pack --dry-run
```

The package has no install-time dependencies. For a live check, install this
directory as a DSH bundle, restart or reload DSH, then open
**Settings → Agent constraint toolkit** or the **Agent constraint toolkit** plugin page. Adding the first
rule should move the status from “尚未生效” to “检查已启用”.

## 2. Create the GitHub repository

1. Create a public repository named `dsh-rule-guard` (the folder may stay named
   `agent约束工具` locally; renaming the folder is optional).
2. From inside this folder:

   ```sh
   git init -b main
   git add .
   git commit -m "feat: initial release of dsh-rule-guard"
   git remote add origin https://github.com/<YOUR_GITHUB_LOGIN>/dsh-rule-guard.git
   git push -u origin main
   ```

3. Once the repository exists, add the real links to `package.json`:

   ```json
   "homepage": "https://github.com/<YOUR_GITHUB_LOGIN>/dsh-rule-guard#readme",
   "bugs": { "url": "https://github.com/<YOUR_GITHUB_LOGIN>/dsh-rule-guard/issues" },
   "repository": { "type": "git", "url": "git+https://github.com/<YOUR_GITHUB_LOGIN>/dsh-rule-guard.git" }
   ```

   Replace all placeholders. These fields are intentionally omitted until the
   repository URL is real.

4. Tag the release and optionally attach `npm pack` output as a release asset:

   ```sh
   npm pack
   gh release create v0.2.0 dsh-rule-guard-0.2.0.tgz --title v0.2.0 --notes-file CHANGELOG.md
   ```

GitHub install form after pushing:
`dsh plugin --profile <profile> add github:<YOUR_GITHUB_LOGIN>/dsh-rule-guard`

## 3. Publish to npm

The unscoped name `dsh-rule-guard` is used because DSH's plugin manager and
market resolve npm packages. Sign in with an npm account that owns the name,
then publish:

```sh
npm login
npm publish --access public
npm view dsh-rule-guard version
```

`prepack` runs all tests and the manifest/syntax validator. Users can then
install with:

```sh
dsh plugin --profile <profile> add dsh-rule-guard
```

## 4. Submit to the DSH plugin market

The in-app market consumes the curated
[awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)
list; it is not populated by opening a PR to `dsh-market` itself. The official
listing notes say a plugin entry is added when the plugin installs with
`dsh plugin add`, declares a `dsh.bundle` manifest, does what its one-line
description says and fits the right category.

1. Read the current
   [contribution guide](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md).
2. Add one line under **Security & Permissions** in both the English and
   Chinese plugin lists (the generated index updates from that PR):

   ```md
   - [<YOUR_GITHUB_LOGIN>/dsh-rule-guard](https://github.com/<YOUR_GITHUB_LOGIN>/dsh-rule-guard) - Blocks an agent response when its exposed reasoning, visible text or proposed tool calls break scoped rules; aborts the turn and asks for a cited regeneration.
   ```

3. Open the PR. Do not add a listing to the `dsh-market/dsh-market` source
   repository; that repository is the market app itself.

The listing's one-line description should stay under the repository's length
convention and must match actual behavior. The plugin does **not** modify model
weights; it reweights the judge's rule list and adds a correction reminder.

## Before making the repository public

- No npm token, GitHub token, personal path or profile data is stored in this
  folder. Keep it that way; pass credentials only through the npm/GitHub CLIs.
- `package.json` has `"private"` removed. Keep it removed for releases.
- Check the [CHANGELOG](CHANGELOG.md) and bump `version` before each release.
- Verify the **CI** workflow is green on GitHub.
