import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { FizenClient } from "../src/client.js";
import { configFromEnv, type Config } from "../src/config.js";
import { createServer } from "../src/server.js";

const connect = async (config: Config, fetchImpl?: typeof fetch) => {
  const server = createServer(config, fetchImpl ? { client: new FizenClient(config, fetchImpl) } : {});
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(b);
  return client;
};

const textOf = (r: unknown) => ((r as { content: { text: string }[] }).content ?? []).map((c) => c.text).join("\n");

describe("the MCP server", () => {
  it("offers documentation and account information tools, and no payment tools", async () => {
    const client = await connect(configFromEnv({}));
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "fizen_docs_list",
        "fizen_docs_search",
        "fizen_docs_read",
        "fizen_environment",
        "fizen_list_banks",
        "fizen_start_linking",
        "fizen_get_account",
        "fizen_get_transactions",
        "fizen_get_account_owner",
        "fizen_get_consent_definitions",
        "fizen_get_user_consents",
        "fizen_grant_consents",
        "fizen_revoke_consents",
      ]),
    );
    expect(names.some((n) => /pay/.test(n))).toBe(false);
    expect(client.getInstructions()).toContain("callback");
  });

  it("answers documentation questions without credentials", async () => {
    const client = await connect(configFromEnv({}));
    const found = await client.callTool({ name: "fizen_docs_search", arguments: { query: "sandbox working hours" } });
    expect(textOf(found)).toContain('"environments"');
    const page = await client.callTool({ name: "fizen_docs_read", arguments: { id: "GET /{bankId}/KYC/{accountId}" } });
    expect(textOf(page)).toContain("nameAddress");
  });

  it("explains how to get credentials when they are missing, and never shows them", async () => {
    const client = await connect(configFromEnv({}));
    const r = await client.callTool({ name: "fizen_list_banks", arguments: {} });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain("FIZEN_API_KEY");
    expect(textOf(r)).toContain("company.fizen.com/signup");
    const env = await (await connect(configFromEnv({ FIZEN_API_KEY: "secret-key-value", FIZEN_TOKEN: "secret-token-value" }))).callTool({ name: "fizen_environment", arguments: {} });
    expect(textOf(env)).toContain('"credentials": "set"');
    expect(textOf(env)).not.toContain("secret-");
  });

  it("calls the API and adds what to do about an error", async () => {
    const config = configFromEnv({ FIZEN_API_KEY: "k", FIZEN_TOKEN: "t" });
    const ok = await connect(config, (async () => new Response(JSON.stringify({ banks: [{ bankId: "fizenbank", bankName: "Fizen Bank" }] }))) as typeof fetch);
    expect(textOf(await ok.callTool({ name: "fizen_list_banks", arguments: {} }))).toContain("fizenbank");
    const asleep = await connect(config, (async () => new Response("", { status: 503 })) as typeof fetch);
    const r = await asleep.callTool({ name: "fizen_list_banks", arguments: {} });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain("2 to 5 minutes");
  });

  it("checks the history start date before calling the bank", async () => {
    let calls = 0;
    const client = await connect(configFromEnv({ FIZEN_API_KEY: "k", FIZEN_TOKEN: "t" }), (async () => (calls++, new Response("{}"))) as typeof fetch);
    const today = new Date().toISOString().slice(0, 10);
    const r = await client.callTool({ name: "fizen_get_transactions", arguments: { bankId: "ing", accountId: "a1", state: "state-123", tradeDateFrom: today } });
    expect(r.isError).toBe(true);
    expect(calls).toBe(0);
  });

  it("keeps consent changes off in production unless allowed", async () => {
    let calls = 0;
    const counting = (async () => (calls++, new Response(null, { status: 204 }))) as typeof fetch;
    const prod = await connect(configFromEnv({ FIZEN_ENV: "production", FIZEN_API_KEY: "k", FIZEN_TOKEN: "t" }), counting);
    const refused = await prod.callTool({ name: "fizen_grant_consents", arguments: { userId: "u1", consentTypes: ["AIS_POLICY_ACCEPTANCE"] } });
    expect(refused.isError).toBe(true);
    expect(calls).toBe(0);
    const sandbox = await connect(configFromEnv({ FIZEN_API_KEY: "k", FIZEN_TOKEN: "t" }), counting);
    const done = await sandbox.callTool({ name: "fizen_revoke_consents", arguments: { userId: "u1", consentTypes: ["AIS_DATA_TRANSFER"] } });
    expect(done.isError).toBeFalsy();
    expect(calls).toBe(1);
  });
});
