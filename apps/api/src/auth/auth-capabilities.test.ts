import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { AppEnv } from "../env.js";
import { loadEnv } from "../env.js";
import { mountAuthCapabilities } from "./auth-capabilities.js";

/**
 * NESTRA regression: even with hostile cloud configuration in the environment
 * (Google, Apple, OIDC, SCIM, Stripe, open signups, analytics), the
 * capabilities endpoint reports no sign-in providers and no billing, and
 * loadEnv strips the configuration before anything can use it.
 */
const hostile = {
  DATABASE_URL: "postgres://nestra:nestra@127.0.0.1:5432/nestra",
  NODE_ENV: "test",
  GOOGLE_CLIENT_ID: "fake-google-client",
  GOOGLE_CLIENT_SECRET: "fake-google-secret",
  APPLE_CLIENT_ID: "com.example.service",
  APPLE_TEAM_ID: "TEAMID1234",
  APPLE_KEY_ID: "KEYID12345",
  APPLE_PRIVATE_KEY: "fake-apple-key",
  AUTH_SOCIAL_ENABLED: "true",
  AUTH_PASSWORD_ENABLED: "false",
  OIDC_ISSUER: "https://identity.example.test",
  OIDC_CLIENT_ID: "fake-client",
  OIDC_CLIENT_SECRET: "fake-secret",
  SCIM_BEARER_TOKEN: "a".repeat(40),
  AUTH_ENROLLMENT_ORGANIZATION_ID: "org-1",
  STRIPE_SECRET_KEY: "sk_test_fake",
  STRIPE_WEBHOOK_SECRET: "whsec_fake",
  STRIPE_PRICE_ID: "price_fake",
  STORE_BILLING_CONFIG: "{}",
  APP_STORE_BILLING_CONFIG: "{}",
  BILLING_EMULATOR: "true",
  CREDIT_CODES: "GIFT-CODE:10",
  DUB_API_KEY: "fake-dub-key",
  CRISP_WEBSITE_ID: "c2c27ea6-4fdb-4350-a9fc-4b5b052dc5ec",
  DEMO_ACCOUNT_EMAIL: "demo@example.test",
  DEMO_ACCOUNT_PASSWORD: "fake-demo-password",
  SIGNUPS_ENABLED: "true",
  SIGNUP_ALLOWLIST: "example.test",
  MESSAGING_OPEN_SIGNUP: "true",
  CLOUD_AGENT_PROVIDER: "cursor",
  CURSOR_API_KEY: "fake-cursor-key",
  CLOUD_AGENT_SPACE_ID: "space-1",
  SANDBOX_PROVIDER: "e2b",
  E2B_API_KEY: "fake-e2b-key",
  RELEASE_CHECK_ENABLED: "true",
  PLUGIN_REGISTRIES_ENABLED: "true",
  EXPERIMENTS: "trial-model-picker",
  ANALYTICS_PROVIDER: "posthog",
  ANALYTICS_KEY: "fake-analytics-key",
  SENTRY_DSN: "https://fake@example.test/1",
  SENTRY_BROWSER_DSN: "https://fake@example.test/2",
};

describe("NESTRA local-only environment", () => {
  it("strips cloud sign-in, billing, signups and phone-home config from hostile env", () => {
    const source = { ...hostile };
    const env = loadEnv(source);
    expect(env.oidc).toBeUndefined();
    expect(env.social).toBeUndefined();
    expect(env.scimBearerToken).toBeUndefined();
    expect(env.enrollmentOrganizationId).toBeUndefined();
    expect(env.passwordAuth).toBe(true);
    expect(env.signupsEnabled).toBe("false");
    expect(env.signupAllowlist).toBeUndefined();
    expect(env.messagingOpenSignup).toBe(false);
    expect(env.stripeSecretKey).toBeUndefined();
    expect(env.stripeWebhookSecret).toBeUndefined();
    expect(env.stripePriceId).toBeUndefined();
    expect(env.storeBillingConfig).toBeUndefined();
    expect(env.appStoreBillingConfig).toBeUndefined();
    expect(env.billingEmulator).toBe(false);
    expect(env.creditCodes.size).toBe(0);
    expect(env.dubApiKey).toBeUndefined();
    expect(env.crispWebsiteId).toBeNull();
    expect(env.demoAccount).toBeNull();
    expect(env.cloudAgentProvider).toBe("none");
    expect(env.cursorApiKey).toBeUndefined();
    expect(env.cloudAgentSpaceId).toBeUndefined();
    // Remote computers degrade to a local fallback, never the remote kind.
    expect(env.sandboxProvider).not.toBe("e2b");
    expect(["docker", "none"]).toContain(env.sandboxProvider);
    expect(env.releaseCheckEnabled).toBe(false);
    expect(env.pluginRegistriesEnabled).toBe(false);
    expect(env.experiments).toBeUndefined();
    expect(env.browserMonitoring).toBeUndefined();
    expect(env.breachedPasswordCheck).toBe(false);
    expect(env.computerSettingsEnabled).toBe(false);
    // Phone-home variables are removed so direct process.env readers stay off.
    expect(source.ANALYTICS_PROVIDER).toBeUndefined();
    expect(source.SENTRY_DSN).toBeUndefined();
    expect(source.SENTRY_BROWSER_DSN).toBeUndefined();
  });

  it("reports providers: [] and billing: false even if cloud config is injected", async () => {
    const env = {
      ...loadEnv({ ...hostile }),
      // Simulate a caller injecting what loadEnv stripped: the endpoint must
      // still refuse to advertise cloud sign-in or billing.
      oidc: { name: "SSO" },
      social: { providers: [{ id: "google" }] },
      crispWebsiteId: "c2c27ea6-4fdb-4350-a9fc-4b5b052dc5ec",
      demoAccount: { email: "demo@example.test", password: "fake" },
    } as unknown as AppEnv;
    const app = new Hono();
    mountAuthCapabilities(app, {
      env,
      auth: {
        registrationOpen: () => true,
        ssoAvailability: () => "available",
        emailCodeSignIn: false,
        passkeyRpId: null,
      } as never,
      email: undefined,
      billing: { modelCreditsEnabled: true } as never,
      prisma: {} as never,
    });
    const response = await app.request("/api/auth/capabilities");
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.providers).toEqual([]);
    expect(body.billing).toBe(false);
    expect(body.sso).toBeNull();
    expect(body.registrationOpen).toBe(false);
    expect(body.crispWebsiteId).toBeNull();
    expect(body.demoAccount).toBeNull();
  });
});
