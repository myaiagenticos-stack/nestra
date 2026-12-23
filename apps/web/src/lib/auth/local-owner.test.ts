import { deferred } from "@rakazo/core/test-async";
import { describe, expect, it, vi } from "vitest";
import {
  LOCAL_OWNER_ATTEMPTS,
  LOCAL_OWNER_SESSION_PATH,
  requestLocalOwnerSession,
} from "./local-owner.js";

const noSleep = async () => {};

describe("local owner session bootstrap", () => {
  it("POSTs once with credentials and reports success", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true }));
    await expect(requestLocalOwnerSession(fetchImpl, noSleep)).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(LOCAL_OWNER_SESSION_PATH, {
      method: "POST",
      credentials: "include",
    });
  });

  it("retries a starting stack a bounded number of times, then succeeds", async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error("connection refused"))
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true });
    await expect(requestLocalOwnerSession(fetchImpl, noSleep)).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(LOCAL_OWNER_ATTEMPTS);
  });

  it("gives up after the bounded attempts instead of looping", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false }));
    await expect(requestLocalOwnerSession(fetchImpl, noSleep)).resolves.toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(LOCAL_OWNER_ATTEMPTS);
  });

  it("shares one in-flight bootstrap between concurrent callers", async () => {
    const gate = deferred<{ ok: boolean }>();
    const fetchImpl = vi.fn(() => gate.promise);
    const first = requestLocalOwnerSession(fetchImpl, noSleep);
    const second = requestLocalOwnerSession(fetchImpl, noSleep);
    expect(second).toBe(first);
    gate.resolve({ ok: true });
    await expect(first).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("allows a fresh attempt after a failure, for the Retry button", async () => {
    const failing = vi.fn(async () => ({ ok: false }));
    await expect(requestLocalOwnerSession(failing, noSleep)).resolves.toBe(false);
    const succeeding = vi.fn(async () => ({ ok: true }));
    await expect(requestLocalOwnerSession(succeeding, noSleep)).resolves.toBe(true);
  });
});
