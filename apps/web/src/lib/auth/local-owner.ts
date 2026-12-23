/**
 * NESTRA has no login: the local stack owns one owner account, and the API
 * mints its session at this endpoint. In the desktop app the shell injects
 * the stack-token header; browser JS only POSTs with credentials so the
 * session cookie lands in this origin.
 */
export const LOCAL_OWNER_SESSION_PATH = "/api/auth/local-owner/session";

/** Bounded startup retries: the desktop stack may still be coming up. */
export const LOCAL_OWNER_ATTEMPTS = 3;
export const LOCAL_OWNER_RETRY_DELAY_MS = 1_000;

type FetchLike = (input: string, init: RequestInit) => Promise<{ ok: boolean }>;

// One bootstrap at a time, however many renders ask: StrictMode double
// effects and a manual Retry must not race two session mints.
let inFlight: Promise<boolean> | null = null;

async function attempt(fetchImpl: FetchLike): Promise<boolean> {
  try {
    const response = await fetchImpl(LOCAL_OWNER_SESSION_PATH, {
      method: "POST",
      credentials: "include",
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Asks the local stack for the owner session, retrying a bounded number of
 * times while it starts. Resolves false when the stack is not ready; the
 * caller shows the local-stack error screen instead of any login form.
 */
export function requestLocalOwnerSession(
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
  sleep: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<boolean> {
  inFlight ??= (async () => {
    try {
      for (let tries = 0; tries < LOCAL_OWNER_ATTEMPTS; tries += 1) {
        if (await attempt(fetchImpl)) return true;
        if (tries + 1 < LOCAL_OWNER_ATTEMPTS) await sleep(LOCAL_OWNER_RETRY_DELAY_MS);
      }
      return false;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
