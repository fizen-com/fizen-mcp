#!/usr/bin/env node
// Runs the Fizen MCP server over stdio, for Claude Code, Claude Desktop, Cursor, VS Code and other MCP clients.

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { configFromEnv } from "./config.js";
import { createServer, VERSION } from "./server.js";

if (process.argv.includes("--version") || process.argv.includes("-v")) {
  console.log(VERSION);
  process.exit(0);
}

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`fizen-mcp ${VERSION}: MCP server for the Fizen API (stdio)

Environment:
  FIZEN_ENV                    sandbox (default) or production
  FIZEN_API_KEY, FIZEN_TOKEN   your Fizen API credentials (the documentation tools work without them)
  FIZEN_BASE_URL               override the API address
  FIZEN_TIMEOUT_MS             request timeout, default 30000
  FIZEN_ALLOW_CONSENT_CHANGES  true: allow granting and revoking consents in production

Docs: https://github.com/fizen-com/fizen-mcp
Open source under the Apache License 2.0, provided as is, without warranty; not part of the Fizen API service.`);
  process.exit(0);
}

try {
  const config = configFromEnv();
  const server = createServer(config);
  await server.connect(new StdioServerTransport());
  // stdout carries the protocol; anything for people goes to stderr.
  console.error(`Fizen MCP ${VERSION} running on stdio (${config.environment}, ${config.baseUrl}${config.apiKey && config.token ? "" : ", no credentials: documentation tools only"})`);
} catch (e) {
  console.error(`fizen-mcp: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
