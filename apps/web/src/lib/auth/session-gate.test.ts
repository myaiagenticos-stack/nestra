import { describe, expect, it } from "vitest";
import { sessionGate } from "./session-gate.js";

const user = { user: { id: "u_1" } };

describe("session gate", () => {
  it("shows the app once the owner session resolves", () => {
    expect(sessionGate({ data: user, isPending: false, error: null })).toBe("authenticated");
  });

  it("waits while the first lookup is in flight", () => {
    expect(sessionGate({ data: null, isPending: true, error: null })).toBe("loading");
  });

  it("bootstraps the local owner when there is no session yet", () => {
    expect(sessionGate({ data: null, isPending: false, error: null })).toBe("anonymous");
    expect(sessionGate({ data: null, isPending: false, error: { status: 401 } })).toBe("anonymous");
  });

  it("reports a lookup that never reached the local stack separately", () => {
    expect(sessionGate({ data: null, isPending: false, error: { status: 503 } })).toBe(
      "unreachable",
    );
    // A thrown fetch has no status at all.
    expect(sessionGate({ data: null, isPending: false, error: {} })).toBe("unreachable");
  });

  it("keeps showing the app when a refresh fails for an established session", () => {
    expect(sessionGate({ data: user, isPending: false, error: { status: 500 } })).toBe(
      "authenticated",
    );
  });
});
