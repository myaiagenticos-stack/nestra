import { LOCAL_SIGNUP_COOKIE, localSignupKey } from "@rakazo/core/node/local-signup";
import type { Session } from "electron";

const AUTH_PATH = "/api/auth";
/** Auto-session endpoint: the web UI calls it when it has no session. */
export const LOCAL_OWNER_SESSION_PATH = "/api/auth/local-owner/session";
/** Header proving the request came through this desktop shell; the API compares
 * it against its `RAKAZO_DESKTOP_STACK_TOKEN` env (the managed stack token). */
export const NESTRA_STACK_TOKEN_HEADER = "x-nestra-stack-token";

/** Remove the old port-blind cookie. The new key never enters session storage. */
export async function prepareLocalSignup(
  value: Pick<Session, "cookies">,
  localWebUrl: string,
  stackToken: string | null,
) {
  const origin = new URL(localWebUrl).origin;
  await value.cookies.remove(origin + AUTH_PATH, LOCAL_SIGNUP_COOKIE);
  return stackToken ? { origin, key: localSignupKey(stackToken), stackToken } : undefined;
}

export type LocalSignup = Awaited<ReturnType<typeof prepareLocalSignup>>;

/**
 * A redirect can carry the previous request's Cookie header, even across ports.
 * The same applies to the stack-token header: it is stripped from every request
 * and re-added only for the exact local-owner session call to the managed
 * loopback origin, so a page (or a redirect) can never leak or forge it.
 */
export function applyLocalSignup(
  headers: Record<string, string>,
  url: string,
  signup: LocalSignup,
  method = "POST",
) {
  for (const name of Object.keys(headers)) {
    if (name.toLowerCase() === NESTRA_STACK_TOKEN_HEADER) delete headers[name];
  }
  const name = Object.keys(headers).find((key) => key.toLowerCase() === "cookie") ?? "Cookie";
  const prefix = `${LOCAL_SIGNUP_COOKIE}=`;
  const cookies = (headers[name] ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith(prefix));
  if (signup) {
    const target = new URL(url);
    if (target.origin === signup.origin) {
      if (target.pathname === AUTH_PATH || target.pathname.startsWith(`${AUTH_PATH}/`)) {
        cookies.push(prefix + signup.key);
      }
      if (method === "POST" && target.pathname === LOCAL_OWNER_SESSION_PATH) {
        headers[NESTRA_STACK_TOKEN_HEADER] = signup.stackToken;
      }
    }
  }
  if (cookies.length) headers[name] = cookies.join("; ");
  else delete headers[name];
}
