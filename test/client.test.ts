import { describe, expect, it } from "vitest";
import { bankPath, FizenApiError, FizenClient, MissingCredentialsError } from "../src/client.js";
import { configFromEnv } from "../src/config.js";

type Seen = { url: string; method: string; headers: Record<string, string>; body?: string };

const fake = (status: number, body: unknown, seen: Seen[] = []) =>
  (async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), method: init?.method ?? "GET", headers: init?.headers as Record<string, string>, body: init?.body as string | undefined });
    return new Response(body === "" ? null : typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;

const config = configFromEnv({ FIZEN_API_KEY: "test-key", FIZEN_TOKEN: "test-token" });

describe("config", () => {
  it("defaults to the sandbox and keeps consent changes off in production", () => {
    expect(configFromEnv({})).toMatchObject({ environment: "sandbox", baseUrl: "https://api.sandbox.fizen.com", allowConsentChanges: true });
    expect(configFromEnv({ FIZEN_ENV: "production" })).toMatchObject({ baseUrl: "https://api.app.fizen.com", allowConsentChanges: false });
    expect(configFromEnv({ FIZEN_ENV: "production", FIZEN_ALLOW_CONSENT_CHANGES: "true" }).allowConsentChanges).toBe(true);
    expect(configFromEnv({ FIZEN_BASE_URL: "http://localhost:9000/" }).baseUrl).toBe("http://localhost:9000");
    expect(() => configFromEnv({ FIZEN_ENV: "prod" })).toThrow(/sandbox/);
  });
});

describe("Fizen API client", () => {
  it("sends the credentials as headers and encodes the return address in the path", async () => {
    const seen: Seen[] = [];
    const client = new FizenClient(config, fake(200, { state: "s1", redirectUri: "https://bank.example/login" }, seen));
    const r = await client.startLinking({ bankId: "mbank", redirectUri: "https://app.example/back?x=1", userId: "user-1" });
    expect(r.state).toBe("s1");
    expect(seen[0].url).toBe("https://api.sandbox.fizen.com/mbank/initiate/https%3A%2F%2Fapp.example%2Fback%3Fx%3D1");
    expect(seen[0].headers).toMatchObject({ apiKey: "test-key", token: "test-token", userId: "user-1", limitedScope: "false" });
  });

  it("uses company paths and their extra headers for company accounts", async () => {
    const seen: Seen[] = [];
    const client = new FizenClient(config, fake(200, {}, seen));
    await client.startLinking({ bankId: "bnpparibas", redirectUri: "https://app.example/back", accountType: "company", nip: "7252373017" });
    await client.accountDetails({ bankId: "mbank-company", accountId: "acc/1", state: "st", accountType: "company" });
    await client.startLinking({ bankId: "ing", redirectUri: "https://app.example/back", nip: "7252373017" });
    expect(seen[0].url).toContain("/bnpparibas-company/initiate/");
    expect(seen[0].headers.nip).toBe("7252373017");
    expect(seen[1].url).toBe("https://api.sandbox.fizen.com/mbank-company/account/acc%2F1");
    expect(seen[1].headers.state).toBe("st");
    // A retail account sends no company headers.
    expect(seen[2].headers.nip).toBeUndefined();
  });

  it("reads transactions with the date and the status flag as headers", async () => {
    const seen: Seen[] = [];
    const client = new FizenClient(config, fake(200, { transactions: [] }, seen));
    await client.transactions({ bankId: "ing", accountId: "a1", state: "st", tradeDateFrom: "2026-01-01", includeAllTransactionStatuses: true });
    expect(seen[0].url).toBe("https://api.sandbox.fizen.com/ing/account/a1/transactions");
    expect(seen[0].headers).toMatchObject({ tradeDateFrom: "2026-01-01", includeAllTransactionStatuses: "true", state: "st" });
  });

  it("posts consent changes as JSON", async () => {
    const seen: Seen[] = [];
    const client = new FizenClient(config, fake(204, "", seen));
    expect(await client.grantConsents("u 1", ["AIS_POLICY_ACCEPTANCE"])).toEqual({});
    expect(seen[0]).toMatchObject({ method: "POST", url: "https://api.sandbox.fizen.com/fizen-consents/consents/grant/u%201", body: '{"consentTypes":["AIS_POLICY_ACCEPTANCE"]}' });
  });

  it("turns a Fizen error into a readable one with the errorId, without the credentials", async () => {
    const client = new FizenClient(config, fake(430, { status: "Request Failed", errorMessage: "Api Bank service error", errorId: "FIZEN_ERROR_ABC123", bank: "ING" }));
    const e = (await client.listBanks().catch((x: unknown) => x)) as FizenApiError;
    expect(e).toBeInstanceOf(FizenApiError);
    expect(e.status).toBe(430);
    expect(e.message).toContain("Api Bank service error");
    expect(e.details).toMatchObject({ errorId: "FIZEN_ERROR_ABC123", bank: "ING" });
    expect(e.message).not.toContain("test-key");
    expect(e.message).not.toContain("test-token");
  });

  it("refuses to call without credentials and rejects odd bank ids", async () => {
    const client = new FizenClient(configFromEnv({}), fake(200, {}));
    await expect(client.listBanks()).rejects.toBeInstanceOf(MissingCredentialsError);
    expect(() => bankPath("../admin")).toThrow(/bankId/);
    expect(bankPath("mbank", "company")).toBe("mbank-company");
    expect(bankPath("mbank-company", "company")).toBe("mbank-company");
  });
});
