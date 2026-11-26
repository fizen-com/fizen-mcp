# Changelog

## 0.1.2 (2026-11-26)

- Disclaimer in the READMEs, NOTICE and the Claude Desktop extension: open-source software provided as is, without warranty, not part of the Fizen API service; only this repository and the npm package `fizen-mcp` are official.
- `--help` says the same in one line.

## 0.1.1 (2026-11-26)

- Published on npm as `fizen-mcp` (`npx -y fizen-mcp`).
- Listed in the official MCP Registry as `io.github.fizen-com/fizen-mcp`.
- One-click Claude Desktop extension (`.mcpb`) attached to each GitHub release.
- The server reports the package's version.

## 0.1.0 (2026-11-26)

First release.

- Documentation tools: `fizen_docs_list`, `fizen_docs_search`, `fizen_docs_read`, from the bundled Fizen API definition (account information and general sections).
- `fizen_environment`: the environment in use, whether credentials are set, sandbox hours.
- Account information tools: `fizen_list_banks`, `fizen_start_linking`, `fizen_get_account`, `fizen_get_transactions`, `fizen_get_account_owner`, for retail and company accounts.
- Consent tools: `fizen_get_consent_definitions`, `fizen_get_user_consents`, `fizen_grant_consents`, `fizen_revoke_consents` (changes off in production by default).
- Errors explain what to do next: missing or wrong keys, the sleeping sandbox, bank errors with Fizen's `errorId`.
