import { getSupabaseClient } from "./supabaseClient";
import { currentXAccount, X_ACCOUNT_KEY_PREFIX, type XAccount } from "./xAccount";

/**
 * OAuth 2.0 for our X accounts (GOO-926). X switches off OAuth 1.0a on
 * 2027-03-31, so every X call sends an OAuth 2.0 access token as a bearer
 * token.
 *
 * An access token lasts two hours. When it runs out, we send the refresh token
 * that came with it to X and get a new pair. X accepts each refresh token only
 * once. So an account has exactly one working pair at a time, and every
 * process that calls X for it reads and renews that pair in the database table
 * x_oauth2_tokens (migration 216 of cn-return-bot). This file is the same in
 * cn-return-bot and wsdm-notewriter. Change both together.
 *
 * The first pair comes from X's token exchange, which turns the account's
 * OAuth 1.0a access token into an OAuth 2.0 pair without a login
 * (https://docs.x.com/fundamentals/authentication/oauth-2-0/oauth-1-0a-token-exchange).
 * X stops offering the exchange on 2027-03-31 as well.
 *
 * The environment holds, for an account whose key prefix is P (xAccount.ts):
 * P_OAUTH2_CLIENT_ID and P_OAUTH2_CLIENT_SECRET, the app's OAuth 2.0 client
 * from the X Developer Portal, and P_ACCESS_TOKEN and P_ACCESS_TOKEN_SECRET,
 * the OAuth 1.0a token the exchange starts from.
 */

const TOKEN_URL = "https://api.x.com/2/oauth2/token";

/** We renew a token this long before X's deadline, so a request never leaves
 *  with a token that runs out on the way. */
const RENEW_MARGIN_MS = 5 * 60_000;

type StoredTokens = { access_token: string; refresh_token: string; expires_at: string; scope: string };

type TokenAnswer = { access_token: string; refresh_token: string; expires_in: number; scope: string };

class XTokenError extends Error {
  constructor(readonly status: number, readonly code: string | undefined, message: string) {
    super(message);
    this.name = "XTokenError";
  }
}

/** The pair this process used last. A process keeps using it until it nears
 *  its deadline, so most X calls need no database read. */
let cachedTokens: { account: XAccount; tokens: StoredTokens } | undefined;

/** The Authorization header for an X call on behalf of this process's account. */
export async function xAuthHeaders(): Promise<{ Authorization: string }> {
  const account = currentXAccount();
  if (cachedTokens?.account !== account || !isFresh(cachedTokens.tokens)) {
    cachedTokens = { account, tokens: await freshTokens(account) };
  }
  return { Authorization: `Bearer ${cachedTokens.tokens.access_token}` };
}

function isFresh(tokens: StoredTokens): boolean {
  return Date.parse(tokens.expires_at) - Date.now() > RENEW_MARGIN_MS;
}

/** Returns a pair whose access token still has some life in it. It renews the
 *  stored pair when that is about to run out. */
async function freshTokens(account: XAccount): Promise<StoredTokens> {
  const stored = await readStoredTokens(account);
  if (!stored) return exchangeOAuth1Token(account);
  if (isFresh(stored)) return stored;
  try {
    const answer = await requestTokens(account, { grant_type: "refresh_token", refresh_token: stored.refresh_token });
    return storeRenewedTokens(account, stored.refresh_token, answer);
  } catch (err) {
    if (!isRefusedToken(err)) throw err;
    return recoverRefusedRefresh(account, stored);
  }
}

/** X's documentation says a refused refresh token gets the error code
 *  invalid_grant. On 2026-12-10 X answered a used refresh token with
 *  invalid_request and "Value passed for the token was invalid." instead, so
 *  we accept both. */
function isRefusedToken(err: unknown): boolean {
  return err instanceof XTokenError && err.status === 400 && (err.code === "invalid_grant" || err.code === "invalid_request");
}

/** X refused the stored refresh token. Usually another process renewed the
 *  same pair a moment earlier, and the table already holds the newer pair.
 *  If the table still holds the refused token, the pair is lost. That happens
 *  when a process got a new pair from X but died before saving it. Then we
 *  start over with the token exchange. */
async function recoverRefusedRefresh(account: XAccount, refused: StoredTokens): Promise<StoredTokens> {
  const latest = await readStoredTokens(account);
  if (latest && latest.refresh_token !== refused.refresh_token) return latest;
  console.warn(`[xAuth] X refused the stored refresh token of ${account}. Getting a new pair through the token exchange.`);
  return exchangeOAuth1Token(account);
}

async function readStoredTokens(account: XAccount): Promise<StoredTokens | null> {
  const { data, error } = await getSupabaseClient()
    .from("x_oauth2_tokens")
    .select("access_token, refresh_token, expires_at, scope")
    .eq("x_account", account)
    .maybeSingle();
  if (error) throw new Error(`Reading the X tokens of ${account} failed: ${error.message}`);
  return data;
}

/** Saves a renewed pair, but only over the pair it was renewed from. If the
 *  row changed in the meantime, another process ran the token exchange, which
 *  made X drop our new pair. The row then holds the only working pair. */
async function storeRenewedTokens(account: XAccount, previousRefreshToken: string, answer: TokenAnswer): Promise<StoredTokens> {
  const tokens = toStoredTokens(answer);
  const { data, error } = await getSupabaseClient()
    .from("x_oauth2_tokens")
    .update({ ...tokens, updated_at: new Date().toISOString() })
    .eq("x_account", account)
    .eq("refresh_token", previousRefreshToken)
    .select("x_account");
  if (error) throw new Error(`Saving the renewed X tokens of ${account} failed: ${error.message}`);
  if (data.length > 0) return tokens;
  const latest = await readStoredTokens(account);
  if (!latest) throw new Error(`The X tokens of ${account} disappeared from x_oauth2_tokens while we renewed them`);
  return latest;
}

/** Turns the account's OAuth 1.0a token into a new OAuth 2.0 pair and saves it.
 *  X then stops accepting any pair it issued for the account before. */
async function exchangeOAuth1Token(account: XAccount): Promise<StoredTokens> {
  const prefix = X_ACCOUNT_KEY_PREFIX[account];
  const answer = await requestTokens(account, {
    grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
    subject_token: requiredEnv(`${prefix}_ACCESS_TOKEN`),
    subject_token_type: "urn:x:params:oauth:token-type:oauth1_token",
    oauth_token_secret: requiredEnv(`${prefix}_ACCESS_TOKEN_SECRET`),
  });
  const tokens = toStoredTokens(answer);
  const { error } = await getSupabaseClient()
    .from("x_oauth2_tokens")
    .upsert({ x_account: account, ...tokens, updated_at: new Date().toISOString() });
  if (error) throw new Error(`Saving the exchanged X tokens of ${account} failed: ${error.message}`);
  console.log(`[xAuth] Got a new OAuth 2.0 pair for ${account} through the token exchange.`);
  return tokens;
}

async function requestTokens(account: XAccount, form: Record<string, string>): Promise<TokenAnswer> {
  const prefix = X_ACCOUNT_KEY_PREFIX[account];
  const client = `${requiredEnv(`${prefix}_OAUTH2_CLIENT_ID`)}:${requiredEnv(`${prefix}_OAUTH2_CLIENT_SECRET`)}`;
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(client).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(30_000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new XTokenError(
      response.status,
      body.error,
      `X's token endpoint answered ${response.status} to the ${form.grant_type} request for ${account}: ${JSON.stringify(body)}`,
    );
  }
  return body;
}

function toStoredTokens(answer: TokenAnswer): StoredTokens {
  return {
    access_token: answer.access_token,
    refresh_token: answer.refresh_token,
    expires_at: new Date(Date.now() + answer.expires_in * 1000).toISOString(),
    scope: answer.scope,
  };
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

/** Checks the account's OAuth 2.0 setup: it gets a working token, renewing or
 *  exchanging as needed, and reads one of the account's notes with it.
 *  Run it as: X_ACCOUNT=<account> bun run src/api/xAuth.ts */
async function checkXAuth() {
  const headers = await xAuthHeaders();
  const { tokens } = cachedTokens!;
  console.log(`Token of ${currentXAccount()} valid until ${tokens.expires_at}. Scopes: ${tokens.scope}`);
  const response = await fetch("https://api.x.com/2/notes/search/notes_written?test_mode=false&max_results=1", { headers });
  console.log(`notes_written answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
  if (!response.ok) process.exit(1);
}

if (import.meta.main) await checkXAuth();
