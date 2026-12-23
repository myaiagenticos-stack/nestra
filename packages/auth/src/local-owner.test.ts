import { describe, expect, it } from "vitest";
import { createAuth } from "./index.js";
import {
  ensureLocalOwner,
  LOCAL_OWNER_EMAIL,
  type LocalOwnerStore,
  stackTokenMatches,
} from "./local-owner.js";

const stackToken = "test-stack-token-0123456789abcdef";

function authWith(localOwnerStackToken: string | undefined) {
  return createAuth({} as never, {
    secret: "test-secret-with-enough-length-0123456789",
    baseURL: "http://127.0.0.1:5173",
    webOrigin: "http://127.0.0.1:5173",
    signupsEnabled: "false",
    signupAllowlist: undefined,
    localOwnerStackToken,
  });
}

function localOwnerRequest(headers: Record<string, string> = {}) {
  return new Request("http://127.0.0.1:5173/api/auth/local-owner/session", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://127.0.0.1:5173",
      ...headers,
    },
    body: "{}",
  });
}

describe("POST /api/auth/local-owner/session token gate", () => {
  it("does not exist (404) when the stack token is not configured", async () => {
    const response = await authWith(undefined).handler(
      localOwnerRequest({ "x-nestra-stack-token": stackToken }),
    );
    expect(response.status).toBe(404);
  });

  it("rejects a missing or wrong stack token with 401", async () => {
    const auth = authWith(stackToken);
    expect((await auth.handler(localOwnerRequest())).status).toBe(401);
    expect(
      (await auth.handler(localOwnerRequest({ "x-nestra-stack-token": "wrong-token" }))).status,
    ).toBe(401);
    expect(
      (await auth.handler(localOwnerRequest({ "x-nestra-stack-token": `${stackToken}x` })))
        .status,
    ).toBe(401);
  });

  it("compares stack tokens without leaking length", () => {
    expect(stackTokenMatches(stackToken, stackToken)).toBe(true);
    expect(stackTokenMatches(stackToken, "short")).toBe(false);
    expect(stackTokenMatches(stackToken, undefined)).toBe(false);
    expect(stackTokenMatches(stackToken, "")).toBe(false);
    expect(stackTokenMatches(undefined, stackToken)).toBe(false);
    expect(stackTokenMatches("", "")).toBe(false);
  });
});

/** In-memory stand-in for the user/account tables ensureLocalOwner touches. */
function fakeStore() {
  const users: Array<Record<string, unknown>> = [];
  const accounts: Array<Record<string, unknown>> = [];
  const bootstrappedFor: string[] = [];
  const store: LocalOwnerStore = {
    user: {
      findUnique: async ({ where }) =>
        (users.find((user) => user.email === where.email) as never) ?? null,
      create: async ({ data }) => {
        if (users.some((user) => user.email === data.email)) {
          throw new Error("unique constraint failed");
        }
        const { accounts: nested, ...user } = data;
        const row = {
          ...user,
          image: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        users.push(row);
        accounts.push({ ...nested.create });
        return row as never;
      },
      update: async ({ where, data }) => {
        const row = users.find((user) => user.id === where.id)!;
        Object.assign(row, data);
        return row as never;
      },
    },
    account: {
      findFirst: async ({ where }) =>
        (accounts.find(
          (account) => account.userId === undefined && account.accountId === where.userId,
        ) as never) ?? null,
      create: async ({ data }) => {
        accounts.push({ ...data });
        return data;
      },
    },
  };
  return { store, users, accounts, bootstrappedFor };
}

describe("ensureLocalOwner", () => {
  it("creates one verified server-admin owner and reuses it on every later call", async () => {
    const { store, users, accounts, bootstrappedFor } = fakeStore();
    const deps = {
      hashPassword: async (password: string) => `hashed:${password.length}`,
      bootstrapSpace: async (_store: LocalOwnerStore, user: { id: string }) => {
        bootstrappedFor.push(user.id);
      },
    };

    const first = await ensureLocalOwner(store, deps);
    const second = await ensureLocalOwner(store, deps);
    const third = await ensureLocalOwner(store, deps);

    expect(first.email).toBe(LOCAL_OWNER_EMAIL);
    expect(first.emailVerified).toBe(true);
    expect(first.serverAdmin).toBe(true);
    expect(second.id).toBe(first.id);
    expect(third.id).toBe(first.id);
    // Exactly one user, one credential, and workspace bootstrap always targets
    // that same owner (bootstrapUserSpace joins by slug, never a second Space).
    expect(users).toHaveLength(1);
    expect(accounts).toHaveLength(1);
    expect(bootstrappedFor).toEqual([first.id, first.id, first.id]);
    // Only a hash is stored; the generated password itself is nowhere.
    expect(accounts[0]?.password).toMatch(/^hashed:\d+$/);
    expect(accounts[0]?.providerId).toBe("credential");
  });

  it("repairs an existing owner row instead of creating a second one", async () => {
    const { store, users, accounts } = fakeStore();
    users.push({
      id: "existing-owner",
      email: LOCAL_OWNER_EMAIL,
      name: "Owner",
      emailVerified: false,
      serverAdmin: false,
      image: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const owner = await ensureLocalOwner(store, {
      hashPassword: async () => "hashed",
      bootstrapSpace: async () => {},
    });
    expect(owner.id).toBe("existing-owner");
    expect(owner.emailVerified).toBe(true);
    expect(owner.serverAdmin).toBe(true);
    expect(users).toHaveLength(1);
    expect(accounts).toHaveLength(1);
  });
});
