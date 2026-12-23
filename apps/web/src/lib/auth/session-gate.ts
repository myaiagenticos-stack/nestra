export interface SessionGateInput {
  data: { user?: unknown } | null | undefined;
  isPending: boolean;
  error: { status?: number } | null;
}

export type SessionGate = "loading" | "unreachable" | "authenticated" | "anonymous";

/**
 * NESTRA has no sign-out: "anonymous" means the local stack has not minted
 * the owner session yet, and "unreachable" means the lookup never reached
 * it. Both route to the local-owner bootstrap, never to a login form. A
 * failed refresh for an established session keeps the app open.
 */
export function sessionGate(session: SessionGateInput): SessionGate {
  if (session.data?.user) return "authenticated";
  if (session.isPending) return "loading";
  // 401 is the server answering: there is genuinely no session yet.
  if (session.error && session.error.status !== 401) return "unreachable";
  return "anonymous";
}
