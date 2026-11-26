# Contributing

Thanks for helping make Fizen MCP better. Issues and pull requests are welcome, in English or Polish.

## Reporting a problem

Open an [issue](https://github.com/fizen-com/fizen-mcp/issues) with:

- what you asked the assistant and which tool it called,
- what you expected and what happened,
- the `errorId` from the error, if there was one (it identifies the request for Fizen support without exposing data).

**Never paste API keys, tokens, consent states, account numbers or transaction data into an issue.** Security problems go to [SECURITY.md](SECURITY.md), not to public issues.

## Making a change

```bash
npm install
npm run typecheck
npm test
```

- Keep the server small and dependency-light: the MCP SDK and zod are the only runtime dependencies.
- Every tool needs a clear description written for the model that will call it: what it does, what it returns, and what to do next.
- Tests use a fake `fetch`; they must not call the real API.
- Credentials must never appear in tool results, errors or logs. There is a test for that; keep it passing.

## The bundled documentation

`spec/fizen-api.json` is generated, not edited by hand. To refresh it from [docs.fizen.com](https://docs.fizen.com):

```bash
npm run update-spec
npm test
```

If the documentation itself is wrong, open an issue: it is fixed at the source and then refreshed here.

## Scope

This server covers the account information (AIS) part of the Fizen API. Fizen does not provide payment initiation, so payment tools are out of scope.

## License

By contributing you agree that your contribution is licensed under the [Apache License 2.0](LICENSE).
