import type { TransactionalEmailProvider } from "@rakazo/adapter-kit";
import type { Auth } from "@rakazo/auth";
import { MOBILE_PASSKEY_SIGN_IN_PATH } from "@rakazo/auth";
import type { AuthCapabilities } from "@rakazo/contracts";
import type { Db } from "@rakazo/db";
import type { Hono } from "hono";
import type { BillingService } from "../billing/billing.js";
import type { AppEnv } from "../env.js";
import { nativePasskeys } from "../http/app-association.js";
import { mountFirstAccount } from "./first-account.js";
import { cacheFirstAccountAvailability, firstAccountAvailable } from "./first-account-link.js";

/** `GET /api/auth/capabilities`: the sign-in options this deployment offers. */
export function mountAuthCapabilities(
  app: Hono,
  {
    env,
    auth,
    email,
    billing: _billing,
    prisma,
  }: {
    env: AppEnv;
    auth: Auth;
    email: TransactionalEmailProvider | undefined;
    billing: BillingService | undefined;
    prisma: Db;
  },
) {
  const setupAvailability = cacheFirstAccountAvailability(() => firstAccountAvailable(prisma));
  app.get("/api/auth/capabilities", async (c) => {
    // NESTRA is local-only: no cloud sign-in providers, no billing, and public
    // registration is always closed, whatever the environment or a caller
    // injected. The desktop shell signs the local owner in automatically.
    return c.json({
      sso: null,
      providers: [],
      passwordAuth: env.passwordAuth !== false,
      passwordReset: env.passwordAuth !== false && Boolean(email),
      resetUrl:
        env.passwordAuth !== false && email ? new URL("/reset-password", env.webOrigin).href : null,
      emailCode: auth.emailCodeSignIn,
      registrationOpen: false,
      firstAccountSetup: env.firstAccountSetup ? await setupAvailability.read() : undefined,
      billing: false,
      passkeyRpId: auth.passkeyRpId,
      nativePasskeys: nativePasskeys(env, auth.passkeyRpId),
      passkeySignInUrl: auth.passkeyRpId
        ? new URL(MOBILE_PASSKEY_SIGN_IN_PATH, env.webOrigin).href
        : null,
      crispWebsiteId: null,
      demoAccount: null,
    } satisfies AuthCapabilities);
  });
  mountFirstAccount(app, { env, auth, prisma, onSetupClosed: setupAvailability.close });
}
