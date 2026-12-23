import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@rakazo/db";
import { bootstrapUserSpace } from "@rakazo/db";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";

/**
 * NESTRA local-only auto-session. The desktop shell injects the stack token as
 * `x-nestra-stack-token` into requests to the local origin; the web app POSTs
 * `/api/auth/local-owner/session` when it has no session and receives the one
 * local owner's Better Auth session cookie, exactly as a normal sign-in sets it.
 * No login form, no cloud identity provider, no second workspace.
 */
export const LOCAL_OWNER_EMAIL = "owner@nestra.local";
export const LOCAL_OWNER_TOKEN_HEADER = "x-nestra-stack-token";
export const LOCAL_OWNER_SESSION_PATH = "/local-owner/session";

/** Constant-time token check that also hides the expected token's length. */
export function stackTokenMatches(
  expected: string | undefined,
  supplied: string | null | undefined,
): boolean {
  if (!expected || !supplied) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(expected), digest(supplied));
}

type LocalOwnerUser = {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  serverAdmin: boolean;
  image: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const localOwnerSelect = {
  id: true,
  email: true,
  name: true,
  emailVerified: true,
  serverAdmin: true,
  image: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** The slice of the database `ensureLocalOwner` needs; a test can fake it. */
export interface LocalOwnerStore {
  user: {
    findUnique(args: {
      where: { email: string };
      select: typeof localOwnerSelect;
    }): Promise<LocalOwnerUser | null>;
    create(args: {
      data: {
        id: string;
        name: string;
        email: string;
        emailVerified: boolean;
        serverAdmin: boolean;
        accounts: {
          create: { id: string; accountId: string; providerId: string; password: string };
        };
      };
      select: typeof localOwnerSelect;
    }): Promise<LocalOwnerUser>;
    update(args: {
      where: { id: string };
      data: { emailVerified: boolean; serverAdmin: boolean };
      select: typeof localOwnerSelect;
    }): Promise<LocalOwnerUser>;
  };
  account: {
    findFirst(args: {
      where: { userId: string; providerId: string };
      select: { id: true };
    }): Promise<{ id: string } | null>;
    create(args: {
      data: { id: string; accountId: string; providerId: string; password: string };
    }): Promise<unknown>;
  };
}

export interface EnsureLocalOwnerDeps {
  /** Better Auth's password hasher (`auth.$context.password.hash`). */
  hashPassword: (password: string) => Promise<string>;
  /** Workspace provisioning; idempotent and slug-convergent. Defaults to the shared bootstrap. */
  bootstrapSpace?: (store: LocalOwnerStore, user: { id: string }) => Promise<unknown>;
}

/**
 * Idempotently ensure the single local owner and its workspace. The credential
 * password is random, generated per creation, and only its hash is stored; the
 * plaintext is never returned, logged, or kept, so password sign-in as the
 * owner is unusable by design. Safe across restarts and concurrent calls: a
 * create race on the unique email re-reads the winner, and
 * `bootstrapUserSpace` joins the existing organization/Space by slug instead
 * of making a second workspace.
 */
export async function ensureLocalOwner(
  store: LocalOwnerStore,
  { hashPassword, bootstrapSpace }: EnsureLocalOwnerDeps,
): Promise<LocalOwnerUser> {
  const bootstrap =
    bootstrapSpace ??
    ((s: LocalOwnerStore, user: { id: string }) =>
      bootstrapUserSpace(s as unknown as PrismaClient, user));
  const unusablePasswordHash = () =>
    hashPassword(randomBytes(32).toString("base64url"));

  let user = await store.user.findUnique({
    where: { email: LOCAL_OWNER_EMAIL },
    select: localOwnerSelect,
  });
  if (!user) {
    const id = randomUUID();
    try {
      user = await store.user.create({
        data: {
          id,
          name: "Owner",
          email: LOCAL_OWNER_EMAIL,
          emailVerified: true,
          serverAdmin: true,
          accounts: {
            create: {
              id: randomUUID(),
              accountId: id,
              providerId: "credential",
              password: await unusablePasswordHash(),
            },
          },
        },
        select: localOwnerSelect,
      });
    } catch (error) {
      // A concurrent first call won the unique-email race; adopt its owner.
      user = await store.user.findUnique({
        where: { email: LOCAL_OWNER_EMAIL },
        select: localOwnerSelect,
      });
      if (!user) throw error;
    }
  }
  if (!user.emailVerified || !user.serverAdmin) {
    user = await store.user.update({
      where: { id: user.id },
      data: { emailVerified: true, serverAdmin: true },
      select: localOwnerSelect,
    });
  }
  const credential = await store.account.findFirst({
    where: { userId: user.id, providerId: "credential" },
    select: { id: true },
  });
  if (!credential) {
    await store.account.create({
      data: {
        id: randomUUID(),
        accountId: user.id,
        providerId: "credential",
        password: await unusablePasswordHash(),
      },
    });
  }
  // Membership must exist before the session is created: the session-create
  // hook only provisions a workspace for admitted signups, and public signups
  // are closed in NESTRA.
  await bootstrap(store, user);
  return user;
}

/**
 * `POST /api/auth/local-owner/session`, mounted only when the desktop stack
 * token is configured (unset token: the route does not exist and answers 404).
 * A missing or wrong `x-nestra-stack-token` header answers 401. On success the
 * session is created through Better Auth's internal adapter and the cookie is
 * set with `setSessionCookie`, the same mechanism phone pairing and normal
 * sign-in use, so session hooks, account switching and cookie attributes all
 * behave identically.
 */
export function localOwnerSession(prisma: PrismaClient, stackToken: string): BetterAuthPlugin {
  return {
    id: "local-owner",
    endpoints: {
      createLocalOwnerSession: createAuthEndpoint(
        LOCAL_OWNER_SESSION_PATH,
        { method: "POST" },
        async (ctx) => {
          ctx.setHeader("cache-control", "no-store");
          if (!stackTokenMatches(stackToken, ctx.headers?.get(LOCAL_OWNER_TOKEN_HEADER))) {
            throw new APIError("UNAUTHORIZED", {
              message: "Local owner session requires the desktop stack token.",
              code: "LOCAL_OWNER_TOKEN_REQUIRED",
            });
          }
          const origin = ctx.headers?.get("origin")?.trim();
          if (origin && !(await ctx.context.isTrustedOrigin(origin))) {
            throw new APIError("FORBIDDEN", {
              message: "Invalid origin",
              code: "INVALID_ORIGIN",
            });
          }
          const user = await ensureLocalOwner(prisma as unknown as LocalOwnerStore, {
            hashPassword: (password) => ctx.context.password.hash(password),
          });
          const session = await ctx.context.internalAdapter.createSession(user.id, false, {
            userAgent: ctx.headers?.get("user-agent") ?? undefined,
          });
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ ok: true });
        },
      ),
    },
  };
}
