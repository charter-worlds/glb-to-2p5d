# Ship Gate



---

## A. Security Baseline

- [x] `[all]` SECURITY.md specifies private reporting, support and response window.
- [x] `[all]` README includes threat model paragraph (data touched, data NOT touched, permissions required)
- [x] `[all]` No secrets, tokens, or credentials in source or diagnostics output
- [x] `[all]` No telemetry by default — state it explicitly even if obvious

### Default safety posture

- [ ] `[cli|mcp|desktop]` SKIP: No destructive operators. Only failed temporary staging data is discarded.
- [x] `[cli|mcp|desktop]` File operations constrained to known directories
- [ ] `[mcp]` SKIP: No MCP server
- [ ] `[mcp]` SKIP: No MCP server

## B. Error Handling

- [x] `[all]` Errors follow the Structured Error Shape: `code`, `message`, `hint`, `cause?`, `retryable?`
- [x] `[cli]` Exit 0 success, 1 input, 2 runtime. No partial success.
- [x] `[cli]` No raw stack traces without `--debug`
- [ ] `[mcp]` SKIP: No MCP server
- [ ] `[mcp]` SKIP: No MCP server
- [ ] `[desktop]` SKIP: CLI only
- [ ] `[vscode]` SKIP: No extension

## C. Operator Docs

- [x] `[all]` README is current: what it does, install, usage, supported platforms + runtime versions
- [x] `[all]` CHANGELOG.md (Keep a Changelog format)
- [x] `[all]` LICENSE file present and repo states support status
- [x] `[cli]` `--help` output accurate for all commands and flags
- [x] `[cli]` Normal result or structured error only. No debug logging.
- [ ] `[mcp]` SKIP: No MCP server
- [ ] `[complex]` SKIP: Operations are documented in docs/guide.md

## D. Shipping Hygiene

- [x] `[all]` `verify` script exists (test + build + smoke in one command)
- [x] `[all]` Version in manifest matches git tag
- [x] `[all]` Dependency scanning runs in CI (ecosystem-appropriate)
- [x] `[all]` No known high/critical vulnerabilities in any dependency tree, and Dependabot alerts are enabled
- [x] `[all]` Dependabot covers both npm projects and GitHub Actions. CI runs npm audit.
- [x] `[npm]` OIDC workflow and provenance flag checked. Registry enrolment is a separate operator action.
- [x] `[npm]` **Every publishable package** passes `npx @mcptoolshop/shipcheck pack` — `npm pack --dry-run` on each workspace package includes README.md + LICENSE and all `files[]` entries resolve (executed check, not a manual attestation; in a monorepo it verifies all packages, not just the root)
- [x] `[npm]` `engines.node` set · `[pypi]` `python_requires` set
- [x] `[npm]` Lockfile committed · `[pypi]` Clean wheel + sdist build — lockfile executed by `npx @mcptoolshop/shipcheck manifest` (D7); the pypi wheel/sdist build is not yet executed
- [ ] `[vsix]` SKIP: No extension
- [ ] `[desktop]` SKIP: CLI only

## E. Identity (soft gate — does not block ship)

- [x] `[all]` Repository logo in the README and handbook
- [x] `[all]` Translations (polyglot-mcp, 8 languages)
- [x] `[org]` Landing page, interactive example and searchable Starlight handbook
- [x] `[all]` GitHub repo metadata: description, homepage, topics

---

## Gate Rules

**Hard gate (A–D):** Must pass before any version is tagged or published.
If a section doesn't apply, mark `SKIP:` with justification — don't leave it unchecked.

**Soft gate (E):** Should be done. Product ships without it, but isn't "whole."

**Executed vs attested.** `shipcheck audit` only *counts these checkboxes* — it does not read your repo, so a box can be green while the fact is false. The lines that say **"executed by `npx @mcptoolshop/shipcheck <gate>`"** are backed by a command that reads the real artifact and exits 1 on the real defect. Run those gates (they are wired into shipcheck's own `verify`); don't just tick their boxes. Executed today: **A1/A2** (`security-docs`), **A3** (`secrets`), **D2/D6/D7** (`manifest`), **D3-config + OIDC/provenance** (`ci`), **real vulnerabilities + alerting** (`deps`), **D5** (`pack`), plus front-door (`front-door`) and dogfood freshness (`dogfood`). Every other line is still an attestation you are vouching for. Note the two dependency layers: `ci` proves a scanner is *configured*; `deps` proves there are *no known vulnerabilities* — a repo can pass the first while failing the second.
