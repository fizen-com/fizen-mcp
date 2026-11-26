// A small client for the account information (AIS) part of the Fizen API.
// Reference: https://docs.fizen.com (the OpenAPI definition is bundled in spec/fizen-api.json).

import type { Config } from "./config.js";

export type OperationType = "AIS";

export type Bank = {
  bankId: string;
  bankName: string;
  active?: boolean;
  health?: boolean;
  [key: string]: unknown;
};

export type LinkingStarted = {
  /** The consent identifier: keep it, every account and transaction read needs it. */
  state: string;
  /** The bank's page where the end user approves access. */
  redirectUri: string;
};

export type ConsentType = "AIS_POLICY_ACCEPTANCE" | "AIS_PERSONAL_DATA_PROCESSING" | "AIS_DATA_TRANSFER" | "AIS_DATA_TRANSFER_TO_THIRD_PARTY";

export const CONSENT_TYPES: [ConsentType, ...ConsentType[]] = ["AIS_POLICY_ACCEPTANCE", "AIS_PERSONAL_DATA_PROCESSING", "AIS_DATA_TRANSFER", "AIS_DATA_TRANSFER_TO_THIRD_PARTY"];

export type AccountType = "retail" | "company";

/** An error answered by the Fizen API, with the fields Fizen support asks for. */
export class FizenApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details: { errorId?: string; fizenStatus?: string; bank?: string; dateTime?: string } = {},
  ) {
    super(message);
    this.name = "FizenApiError";
  }
}

export class MissingCredentialsError extends Error {
  constructor() {
    super("FIZEN_API_KEY and FIZEN_TOKEN are not set.");
    this.name = "MissingCredentialsError";
  }
}

/** The path segment of a bank: company accounts use "<bankId>-company". */
export const bankPath = (bankId: string, accountType: AccountType = "retail") => {
  const id = bankId.trim();
  if (!/^[A-Za-z0-9_-]{2,64}$/.test(id)) throw new Error(`Invalid bankId: ${JSON.stringify(bankId)}`);
  return accountType === "company" && !id.endsWith("-company") ? `${id}-company` : id;
};

/** HTTP header values cannot carry characters outside Latin-1; drop control characters too. */
const headerValue = (v: string) => v.replace(/[^\x20-\x7E\xA0-\xFF]/g, "");

export class FizenClient {
  constructor(
    private readonly config: Config,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get hasCredentials() {
    return Boolean(this.config.apiKey && this.config.token);
  }

  private async call<T>(method: "GET" | "POST", path: string, headers: Record<string, string | undefined> = {}, body?: unknown, timeoutMs = this.config.timeoutMs): Promise<T> {
    if (!this.config.apiKey || !this.config.token) throw new MissingCredentialsError();
    const url = `${this.config.baseUrl}${path}`;
    const extra = Object.fromEntries(Object.entries(headers).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== "").map(([k, v]) => [k, headerValue(v)]));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method,
        signal: controller.signal,
        headers: {
          accept: "application/json",
          apiKey: this.config.apiKey,
          token: this.config.token,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...extra,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") throw new FizenApiError(504, `No answer from the Fizen API within ${Math.round(timeoutMs / 1000)} s.`);
      throw new FizenApiError(503, `Could not reach the Fizen API at ${this.config.baseUrl}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    if (!res.ok) throw errorFrom(res.status, text, `${method} ${path.split("?")[0]}`);
    if (!text) return {} as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new FizenApiError(502, `The Fizen API answered ${method} ${path} with something other than JSON.`);
    }
  }

  /** Banks available for account information. */
  listBanks() {
    return this.call<{ banks: Bank[] }>("GET", "/banks/list", { operationType: "AIS" });
  }

  /** Starts linking a bank account: returns the consent `state` and the bank page for the end user. */
  startLinking(p: {
    bankId: string;
    redirectUri: string;
    accountType?: AccountType;
    userId?: string;
    limitedScope?: boolean;
    endUserIp?: string;
    endUserAgent?: string;
    nip?: string;
    psuContextIdentifierValue?: string;
  }) {
    const company = p.accountType === "company";
    return this.call<LinkingStarted>("GET", `/${bankPath(p.bankId, p.accountType)}/initiate/${encodeURIComponent(p.redirectUri)}`, {
      limitedScope: String(p.limitedScope ?? false),
      userId: p.userId,
      ip: p.endUserIp,
      agent: p.endUserAgent,
      ...(company ? { nip: p.nip, psuContextIdentifierValue: p.psuContextIdentifierValue } : {}),
    });
  }

  /** Owner, number, currency, balances and description of a linked account. */
  accountDetails(p: { bankId: string; accountId: string; state: string; accountType?: AccountType }) {
    return this.call<Record<string, unknown>>("GET", `/${bankPath(p.bankId, p.accountType)}/account/${encodeURIComponent(p.accountId)}`, { state: p.state });
  }

  /** Transaction history of a linked account. Banks can take a while to gather it: at least a minute. */
  transactions(p: { bankId: string; accountId: string; state: string; tradeDateFrom?: string; includeAllTransactionStatuses?: boolean; accountType?: AccountType }) {
    return this.call<Record<string, unknown>>(
      "GET",
      `/${bankPath(p.bankId, p.accountType)}/account/${encodeURIComponent(p.accountId)}/transactions`,
      {
        state: p.state,
        tradeDateFrom: p.tradeDateFrom,
        includeAllTransactionStatuses: p.includeAllTransactionStatuses ? "true" : undefined,
      },
      undefined,
      Math.max(this.config.timeoutMs, 60_000),
    );
  }

  /** The account owner's name and address, for identification (KYC). */
  kyc(p: { bankId: string; accountId: string; state: string; accountType?: AccountType }) {
    return this.call<Record<string, unknown>>("GET", `/${bankPath(p.bankId, p.accountType)}/KYC/${encodeURIComponent(p.accountId)}`, { state: p.state });
  }

  /** The consent definitions (types and versions) configured for this client. */
  consentDefinitions() {
    return this.call<Record<string, unknown>>("GET", "/fizen-consents/consents");
  }

  /** The consents of one end user, with their status. */
  userConsents(userId: string) {
    return this.call<Record<string, unknown>>("GET", `/fizen-consents/consents/${encodeURIComponent(userId)}`);
  }

  grantConsents(userId: string, consentTypes: ConsentType[]) {
    return this.call<Record<string, unknown>>("POST", `/fizen-consents/consents/grant/${encodeURIComponent(userId)}`, {}, { consentTypes });
  }

  revokeConsents(userId: string, consentTypes: ConsentType[]) {
    return this.call<Record<string, unknown>>("POST", `/fizen-consents/consents/revoke/${encodeURIComponent(userId)}`, {}, { consentTypes });
  }
}

/** A Fizen error body as a readable error, keeping the fields Fizen support asks for. */
export const errorFrom = (status: number, body: string, call: string) => {
  let parsed: Record<string, unknown> = {};
  try {
    const v = JSON.parse(body) as unknown;
    if (v && typeof v === "object") parsed = v as Record<string, unknown>;
  } catch {
    // not JSON
  }
  const str = (k: string) => (typeof parsed[k] === "string" || typeof parsed[k] === "number" ? String(parsed[k]) : undefined);
  const message = str("errorMessage") ?? str("message") ?? (body.trim() ? body.trim().slice(0, 300) : `HTTP ${status}`);
  return new FizenApiError(status, `${call} failed with HTTP ${status}: ${message}`, {
    errorId: str("errorId") ?? str("errorID"),
    fizenStatus: str("status"),
    bank: str("bank"),
    dateTime: str("dateTime"),
  });
};
