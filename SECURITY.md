# Security

## Reporting a vulnerability

Please report vulnerabilities privately, not in a public issue:

- use GitHub's [private vulnerability reporting](https://github.com/fizen-com/fizen-mcp/security/advisories/new), or
- email **contact@fizen.com** with "Security" in the subject.

Include what you found, how to reproduce it and what an attacker could do with it. We aim to confirm receipt within 3 business days and to keep you informed until it is fixed. This is a best-effort commitment: the software is provided as is, without warranty (see the [LICENSE](LICENSE), sections 7 and 8). Please give us reasonable time to fix it before disclosing it.

## How the server handles secrets and data

- `FIZEN_API_KEY` and `FIZEN_TOKEN` are read from the environment and sent only as headers to the configured Fizen API address. They are not written to tool results, errors or logs.
- The server runs locally over stdio. It opens no ports and makes no requests other than to the Fizen API.
- Account data returned by the API goes to the MCP client that called the tool, and from there to whatever model that client uses. In production this is real people's bank data: decide deliberately which assistant and model provider may see it.
- Recording or revoking end-user consents is disabled in production unless `FIZEN_ALLOW_CONSENT_CHANGES=true`.

## Supported versions

Security fixes go into the latest release.
