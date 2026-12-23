import type { BillingProvider } from "@rakazo/adapter-kit";
import type { AppEnv } from "../env.js";

/**
 * NESTRA has no billing: no Stripe, no app-store subscriptions, no emulator,
 * whatever the environment says. `loadEnv` already strips the billing
 * variables; this is the second lock, so no provider is ever constructed from
 * configuration and run gating / model credits stay inert
 * (`billingEnabled: false`). The billing tables and service code remain for
 * the existing data model, and an explicitly injected provider (tests only —
 * unreachable from environment configuration) is still honoured so the
 * service stays covered.
 */
export function billingProviders(_env: AppEnv, billingOverride?: BillingProvider) {
  return { stores: [], billingProvider: billingOverride };
}
