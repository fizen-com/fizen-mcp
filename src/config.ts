// Configuration from the environment. The API key and token never leave this process except as
// request headers to the Fizen API, and are never written to logs or tool results.

export type Environment = "sandbox" | "production";

export type Config = {
  environment: Environment;
  baseUrl: string;
  apiKey?: string;
  token?: string;
  /** Per-request timeout; transaction history gets at least a minute. */
  timeoutMs: number;
  /** Granting and revoking end-user consents in production (off unless explicitly enabled). */
  allowConsentChanges: boolean;
};

export const BASE_URLS: Record<Environment, string> = {
  sandbox: "https://api.sandbox.fizen.com",
  production: "https://api.app.fizen.com",
};

const truthy = (v: string | undefined) => /^(1|true|yes|on)$/i.test(v?.trim() ?? "");

export const configFromEnv = (env: NodeJS.ProcessEnv = process.env): Config => {
  const raw = (env.FIZEN_ENV ?? "sandbox").trim().toLowerCase();
  if (raw !== "sandbox" && raw !== "production") {
    throw new Error(`FIZEN_ENV must be "sandbox" or "production", not "${raw}"`);
  }
  const environment: Environment = raw;
  const timeout = Number(env.FIZEN_TIMEOUT_MS ?? "");
  return {
    environment,
    baseUrl: (env.FIZEN_BASE_URL?.trim() || BASE_URLS[environment]).replace(/\/+$/, ""),
    apiKey: env.FIZEN_API_KEY?.trim() || undefined,
    token: env.FIZEN_TOKEN?.trim() || undefined,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 30_000,
    allowConsentChanges: environment === "sandbox" || truthy(env.FIZEN_ALLOW_CONSENT_CHANGES),
  };
};
