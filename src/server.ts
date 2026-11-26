// The Fizen MCP server: documentation tools (no credentials needed) and account information (AIS)
// tools that call the Fizen API with the developer's own key and token.

import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { CONSENT_TYPES, FizenApiError, FizenClient, MissingCredentialsError } from "./client.js";
import type { Config } from "./config.js";
import { Docs } from "./docs.js";

/** The package's version, from package.json (next to dist/ in the npm package and in the Claude Desktop bundle). */
export const VERSION = (() => {
  try {
    return String((JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: string }).version ?? "0.0.0");
  } catch {
    return "0.0.0";
  }
})();

const SIGN_UP = "https://company.fizen.com/signup?as=developer";
const DOCS = "https://docs.fizen.com";

export const INSTRUCTIONS = `Fizen API: Open Banking account information (AIS, PSD2) for banks in Poland and Central Europe. Fizen is a licensed account information service provider (KNF register AISP13/2022).

Documentation tools (fizen_docs_*) work without credentials: use them to answer questions about the API and to write integration code.

Account tools call the Fizen API with the developer's own key. The flow:
1. fizen_list_banks: pick the bankId.
2. fizen_start_linking: returns a consent "state" and a bank page (redirectUri). The end user opens that page and approves access at the bank.
3. Fizen then sends a POST callback to the AIS return address configured for this API client, with state, userId, bankId, accounts (account ids) and consentExpirationDateTime. The callback does not come to this MCP server: ask the developer for the account id from it.
4. fizen_get_account, fizen_get_transactions and fizen_get_account_owner read data with bankId, accountId and state.

Payments are not part of this server: Fizen provides account information only.`;

type Deps = { client?: FizenClient; docs?: Docs };

const text = (s: string): CallToolResult => ({ content: [{ type: "text", text: s }] });
const json = (v: unknown): CallToolResult => text(JSON.stringify(v, null, 2));
const fail = (s: string): CallToolResult => ({ content: [{ type: "text", text: s }], isError: true });

const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;
const local = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const bankId = z.string().min(2).max(64).describe('Bank identifier from fizen_list_banks, e.g. "mbank" or "fizenbank" (sandbox test bank).');
const accountType = z.enum(["retail", "company"]).default("retail").describe('"company" for business accounts: the API uses "<bankId>-company" paths. Default "retail".');
const accountId = z.string().min(1).max(200).describe("Account id from the AIS callback (the accounts list Fizen posts after the user approves access).");
const state = z.string().min(8).max(2000).describe("The consent state returned by fizen_start_linking (also in the callback). Valid for 200 days.");
const userId = z.string().min(1).max(40).describe("Your own id of the end user (up to 40 characters). Consents with the same userId and bank are grouped, which extends how long history can be read.");

export const createServer = (config: Config, deps: Deps = {}) => {
  const client = deps.client ?? new FizenClient(config);
  const docs = deps.docs ?? new Docs();
  const server = new McpServer({ name: "fizen", title: "Fizen API", version: VERSION }, { instructions: INSTRUCTIONS });

  /** Runs an API call and turns Fizen's errors into an answer the assistant can act on. */
  const api = async (call: () => Promise<unknown>): Promise<CallToolResult> => {
    try {
      return json(await call());
    } catch (e) {
      if (e instanceof MissingCredentialsError) {
        return fail(
          `This tool needs Fizen API credentials. Set FIZEN_API_KEY and FIZEN_TOKEN in the MCP server's environment (sandbox keys: open a developer account at ${SIGN_UP} and request the sandbox). The documentation tools work without them.`,
        );
      }
      if (e instanceof FizenApiError) return fail([e.message, ...details(e), ...hints(e, config)].join("\n"));
      return fail(e instanceof Error ? e.message : String(e));
    }
  };

  // Documentation

  server.registerTool(
    "fizen_docs_list",
    {
      title: "List Fizen API documentation",
      description: "Lists every section (getting started, environments, notifications, consents, account information) and endpoint of the Fizen API documentation, with the ids fizen_docs_read takes.",
      inputSchema: {},
      annotations: local,
    },
    async () => json({ source: DOCS, entries: docs.list() }),
  );

  server.registerTool(
    "fizen_docs_search",
    {
      title: "Search Fizen API documentation",
      description: 'Searches the Fizen API documentation (sections and endpoints) by keywords, e.g. "sandbox banks", "callback accounts", "transactions statuses", "company NIP". Returns ids for fizen_docs_read.',
      inputSchema: {
        query: z.string().min(1).max(200).describe("Keywords to look for."),
        limit: z.number().int().min(1).max(20).default(8).describe("How many results, at most."),
      },
      annotations: local,
    },
    async ({ query, limit }) => {
      const results = docs.search(query, limit);
      return results.length ? json({ results }) : text(`Nothing matches "${query}". Try other words, or fizen_docs_list for everything.`);
    },
  );

  server.registerTool(
    "fizen_docs_read",
    {
      title: "Read Fizen API documentation",
      description: 'Reads one section (e.g. "environments", "notifications", "getting-started", "lifetime", "ais-retail") or one endpoint (e.g. "GET /{bankId}/account/{accountId}/transactions") in full: parameters, request body, responses and a cURL example.',
      inputSchema: { id: z.string().min(1).max(300).describe("A section id or an endpoint as METHOD /path, from fizen_docs_list or fizen_docs_search.") },
      annotations: local,
    },
    async ({ id }) => {
      const page = docs.read(id);
      return page ? text(page) : fail(`No section or endpoint "${id}". Use fizen_docs_list for the ids.`);
    },
  );

  server.registerTool(
    "fizen_environment",
    {
      title: "Show Fizen API environment",
      description: "Shows which Fizen API environment this server uses (sandbox or production), its address, whether credentials are set (never their values) and what to know about it.",
      inputSchema: {},
      annotations: local,
    },
    async () =>
      json({
        environment: config.environment,
        baseUrl: config.baseUrl,
        credentials: client.hasCredentials ? "set" : `not set: FIZEN_API_KEY and FIZEN_TOKEN (sandbox keys via ${SIGN_UP})`,
        consentChanges: config.allowConsentChanges ? "allowed" : "off in production (set FIZEN_ALLOW_CONSENT_CHANGES=true to allow)",
        notes:
          config.environment === "sandbox"
            ? [
                "Sandbox banks: fizenbank (Fizen's test bank), ing, alior, mbank. Test data: see the Environments section of the docs.",
                "The sandbox works 8:00 to 18:00 UTC. Outside those hours the first request wakes it up, which takes 2 to 5 minutes.",
                "The IP address is not checked in the sandbox.",
              ]
            : [
                "Production returns real people's bank data. Handle it under your agreement with Fizen and the GDPR.",
                "Production requests must come from the IP address registered with Fizen.",
              ],
      }),
  );

  // Account information (AIS)

  server.registerTool(
    "fizen_list_banks",
    {
      title: "List banks",
      description: "Lists the banks available for account information (AIS) in the current environment, with their bankId.",
      inputSchema: {},
      annotations: read,
    },
    async () => api(() => client.listBanks()),
  );

  server.registerTool(
    "fizen_start_linking",
    {
      title: "Start linking a bank account",
      description:
        "Starts the account information consent at a bank. Returns the consent state (keep it) and redirectUri, the bank page where the end user logs in and approves access. After approval the user returns to your redirect address and Fizen posts the account ids to the AIS callback address configured for your API client.",
      inputSchema: {
        bankId,
        redirectUri: z.string().url().max(1000).describe("Where the end user returns after approving at the bank (http or https)."),
        accountType,
        userId: userId.optional(),
        limitedScope: z.boolean().default(false).describe("true: access limited to basic account data."),
        endUserIp: z.string().max(64).optional().describe("The end user's IP address, when known."),
        endUserAgent: z.string().max(400).optional().describe("The end user's browser user agent, when known."),
        nip: z.string().regex(/^\d{10}$/).optional().describe("Company tax number (NIP, 10 digits). Required for company accounts at BNP Paribas and Credit Agricole."),
        psuContextIdentifierValue: z.string().max(200).optional().describe("Required for company accounts at PKO BP: the value from PKO's online banking."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (a) => {
      if (!/^https?:\/\//i.test(a.redirectUri)) return fail("redirectUri must be an http or https address.");
      return api(async () => ({
        ...(await client.startLinking(a)),
        next: "Open redirectUri in the end user's browser. After approval, take the account id from the AIS callback and read data with fizen_get_account and fizen_get_transactions, passing this state.",
      }));
    },
  );

  server.registerTool(
    "fizen_get_account",
    {
      title: "Get account details",
      description: "Account details for a linked account: owner name and address, account number, currency, available and booked balance, description and consent expiry. Fields vary by bank.",
      inputSchema: { bankId, accountId, state, accountType },
      annotations: read,
    },
    async (a) => api(() => client.accountDetails(a)),
  );

  server.registerTool(
    "fizen_get_transactions",
    {
      title: "Get account transactions",
      description:
        "Transaction history of a linked account. By default only DONE, PENDING and HOLD transactions; includeAllTransactionStatuses adds REJECTED, CANCELED and SCHEDULED. If some statuses could not be fetched, transactionsStatusesFetchFailures lists them. Banks limit how often and how far back history can be read: read once and store it on your side.",
      inputSchema: {
        bankId,
        accountId,
        state,
        accountType,
        tradeDateFrom: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe("First day to return (YYYY-MM-DD, inclusive). Must be before today."),
        includeAllTransactionStatuses: z.boolean().default(false),
      },
      annotations: read,
    },
    async (a) => {
      if (a.tradeDateFrom && a.tradeDateFrom >= new Date().toISOString().slice(0, 10)) return fail("tradeDateFrom must be a day before today (the API does not accept today or later).");
      return api(() => client.transactions(a));
    },
  );

  server.registerTool(
    "fizen_get_account_owner",
    {
      title: "Get account owner (KYC)",
      description: "The account owner's name and address as the bank reports it, to identify the user (KYC).",
      inputSchema: { bankId, accountId, state, accountType },
      annotations: read,
    },
    async (a) => api(() => client.kyc(a)),
  );

  // Consents (Fizen's consent records for end users)

  server.registerTool(
    "fizen_get_consent_definitions",
    {
      title: "Get consent definitions",
      description: "The consents configured for your API client, with their versions: AIS_POLICY_ACCEPTANCE, AIS_PERSONAL_DATA_PROCESSING and AIS_DATA_TRANSFER are required, AIS_DATA_TRANSFER_TO_THIRD_PARTY is optional.",
      inputSchema: {},
      annotations: read,
    },
    async () => api(() => client.consentDefinitions()),
  );

  server.registerTool(
    "fizen_get_user_consents",
    {
      title: "Get an end user's consents",
      description: "The consents recorded for one end user, with their status.",
      inputSchema: { userId },
      annotations: read,
    },
    async ({ userId }) => api(() => client.userConsents(userId)),
  );

  const consentTypes = z.array(z.enum(CONSENT_TYPES)).min(1).max(4).describe("Consent types.");
  const consentNote = "Record only what the end user actually agreed to in your product. In production this tool is off unless FIZEN_ALLOW_CONSENT_CHANGES=true.";

  server.registerTool(
    "fizen_grant_consents",
    {
      title: "Record consents granted by an end user",
      description: `Records consents an end user granted (updates existing ones). ${consentNote}`,
      inputSchema: { userId, consentTypes },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ userId, consentTypes }) => {
      if (!config.allowConsentChanges) return fail(`Consent changes are off in production. ${consentNote}`);
      return api(async () => ({ granted: consentTypes, userId, ...(await client.grantConsents(userId, [...new Set(consentTypes)])) }));
    },
  );

  server.registerTool(
    "fizen_revoke_consents",
    {
      title: "Revoke an end user's consents",
      description: `Revokes consents of an end user. ${consentNote}`,
      inputSchema: { userId, consentTypes },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    },
    async ({ userId, consentTypes }) => {
      if (!config.allowConsentChanges) return fail(`Consent changes are off in production. ${consentNote}`);
      return api(async () => ({ revoked: consentTypes, userId, ...(await client.revokeConsents(userId, [...new Set(consentTypes)])) }));
    },
  );

  return server;
};

const details = (e: FizenApiError) => {
  const d = e.details;
  return [d.errorId && `errorId: ${d.errorId} (quote it to Fizen support)`, d.fizenStatus && `status: ${d.fizenStatus}`, d.bank && d.bank !== "UNKNOWN" && `bank: ${d.bank}`, d.dateTime && `time: ${d.dateTime}`].filter((x): x is string => Boolean(x));
};

const hints = (e: FizenApiError, config: Config) => {
  const out: string[] = [];
  if (e.status === 401 || e.status === 403 || /api ?key|token/i.test(e.message)) {
    out.push(`Check FIZEN_API_KEY and FIZEN_TOKEN: they must be the ${config.environment} ones.`);
    if (config.environment === "production") out.push("Production requests must come from the IP address registered with Fizen.");
  }
  if (e.status === 430) out.push("The bank's service returned an error. Retrying later often helps; if it persists, send the errorId to contact@fizen.com.");
  if ((e.status === 502 || e.status === 503 || e.status === 504) && config.environment === "sandbox") {
    out.push("The sandbox sleeps outside 8:00 to 18:00 UTC and takes 2 to 5 minutes to wake up after the first request. Wait and retry.");
  }
  if (e.status === 404) out.push("Check bankId (company accounts: accountType company), the accountId from the callback and the state.");
  return out;
};
