import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Docs } from "../src/docs.js";

const docs = new Docs();

describe("documentation", () => {
  it("lists the sections and the account information endpoints, without payments", () => {
    const ids = docs.list().map((e) => e.id);
    expect(ids).toEqual(expect.arrayContaining(["environments", "notifications", "getting-started", "ais-retail", "ais-company", "consents"]));
    expect(ids).toContain("GET /{bankId}/account/{accountId}/transactions");
    expect(ids).toContain("GET /{bankId}-company/initiate/{redirectUri}");
    expect(ids.some((id) => /payment|fizenPay|analytics/i.test(id))).toBe(false);
  });

  it("finds sections and endpoints by keywords, ignoring case and Polish letters", () => {
    expect(docs.search("sandbox")[0]?.id).toBe("environments");
    expect(docs.search("callback accounts").map((r) => r.id)).toContain("notifications");
    expect(docs.search("Transakcje transactions").map((r) => r.id)).toContain("GET /{bankId}/account/{accountId}/transactions");
    expect(docs.search("NIP company").map((r) => r.id)).toContain("GET /{bankId}-company/initiate/{redirectUri}");
    expect(docs.search("  ")).toEqual([]);
  });

  it("reads an endpoint with its parameters, responses and example", () => {
    const page = docs.read("GET /{bankId}/account/{accountId}/transactions")!;
    expect(page).toContain("| tradeDateFrom | header |");
    expect(page).toContain("includeAllTransactionStatuses");
    expect(page).toContain("## Responses");
    expect(page).toContain("transactions");
    expect(page).toContain("https://api.sandbox.fizen.com");
  });

  it("reads a section by id or by its title", () => {
    expect(docs.read("environments")).toContain("8 AM to 6 PM UTC");
    expect(docs.read("State lifetime")).toContain("200 days");
    expect(docs.read("ais-company")).toContain("GET /{bankId}-company/account/{accountId}");
    expect(docs.read("nothing-here")).toBeUndefined();
    expect(docs.read("GET /nothing")).toBeUndefined();
  });

  it("keeps example credentials out of the bundled definition", () => {
    const spec = readFileSync(new URL("../spec/fizen-api.json", import.meta.url), "utf8");
    expect(spec).not.toMatch(/apiKey: (?!YOUR_API_KEY)[A-Za-z0-9]{8,}/i);
    expect(spec).not.toMatch(/token: (?!YOUR_TOKEN)[A-Za-z0-9+/=]{8,}/);
    expect(docs.read("GET /banks/list")).toContain("apiKey: YOUR_API_KEY");
  });
});
