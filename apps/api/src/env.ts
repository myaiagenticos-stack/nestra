import type { WorkspaceExportLimits } from "@rakazo/adapter-kit";
import type {
  ApnsVoipConfig,
  McpOAuthDefaultClients,
  MessagingEnvironmentValues,
  SandboxProviderOptions,
} from "@rakazo/adapters";
import {
  absoluteHttpOrigin,
  apnsVoipConfig,
  autoReviewMinConfidence,
  deploymentLabsFromEnv,
  inboundOrigin,
  liveModelCatalogEnabled,
  mcpStdioOptionsFromEnv,
  messagingEnvFromProcess,
  openAiCompatAllowPublicHosts,
  parseMcpOAuthDefaultClients,
  resolveCloudAgentProvider,
  resolveDeploymentModel,
  resolveSandboxProvider,
  sandboxProviderOptionsFromEnv,
  secretStoreOptionsFromEnv,
  webOriginFromEnv,
  workspaceSaveLimits,
} from "@rakazo/adapters";
import type { OidcConfig, SocialAuthConfig } from "@rakazo/auth";
import { API_KEY_RATE_LIMIT } from "@rakazo/auth";
import type { LabFeature, MinimumClientBuilds, NavLink } from "@rakazo/contracts";
import {
  isPrivateNetworkHost,
  parseMinimumClientBuilds,
  parseNavLinks,
  secureHttpOrigin,
} from "@rakazo/contracts";
import {
  attachmentCountFromEnv,
  parseEnvFlag,
  phoneCallSettings,
  positiveIntFromEnv,
  uploadSizeFromEnv,
} from "@rakazo/core";
import {
  MAX_SANDBOX_COMMAND_TIMEOUT_MS,
  sandboxCommandTimeoutExceedsMax,
} from "@rakazo/core/node/sandbox-command";
import {
  resolveAuthSecret,
  resolveContentEncryption,
  resolveEncryptionKey,
  resolveScreenProxySecret,
  resolveSupervisorToken,
} from "@rakazo/core/node/secrets-guard";
import { getLogger } from "@rakazo/logging";
import type { CreditCode } from "./billing/credit-codes.js";
import { MAX_API_KEYS_PER_ACCOUNT } from "./bot-access/api-key-routes.js";
import type { DeploymentVoice } from "./voice/deployment-config.js";
import { deploymentVoiceFromEnv } from "./voice/deployment-config.js";

export { resolveCloudAgentProvider, resolveSandboxProvider } from "@rakazo/adapters";

export interface AppEnv extends MessagingEnvironmentValues {
  firstAccountSetup?: boolean;
  deploymentVoice?: DeploymentVoice;
  passwordAuth?: boolean;
  /** Opt-in Have I Been Pwned check for new passwords. Default off: it calls an outside service. */
  breachedPasswordCheck?: boolean;
  oidc?: OidcConfig;
  /** Google and Apple sign-in. Absent when neither provider is configured. */
  social?: SocialAuthConfig;
  /** Bearer token the identity provider presents to provision accounts over SCIM. */
  scimBearerToken?: string;
  enrollmentOrganizationId?: string;
  nodeEnv: string;
  desktopStackToken?: string;
  desktopPhonePairing?: boolean;
  databaseUrl: string;
  realtimeDatabaseUrl: string;
  authSecret: string;
  authUrl: string;
  webOrigin: string;
  /** Extra browser origins trusted for sign-in and CORS, from `RAKAZO_EXTRA_AUTH_ORIGINS`. */
  extraAuthOrigins: string[];
  /** `<TEAM_ID>.<bundle id>` of iOS apps that may use this domain's passkeys. */
  passkeyAppleAppIds: string[];
  /** SHA-256 signing certificate fingerprints of Android apps that may use this domain's passkeys. */
  passkeyAndroidCertFingerprints: string[];
  /** Application ID of the Android app those certificates sign. */
  passkeyAndroidPackage: string;
  privacyPolicyUrl?: string;
  apiUrl: string;
  /** The public origin outside services post webhooks to, when an ingress provider publishes one. */
  publishedInboundOrigin?: string;
  apiHost: string;
  /** Proxies whose forwarded client address is believed; empty means local networks. */
  trustedProxies: string[];
  clientIpHeader: string;
  signupsEnabled: string | undefined;
  signupAllowlist: string | undefined;
  blockDisposableEmails?: boolean;
  encryptionKey: string;
  contentEncryption: boolean;
  dataDir: string;
  /** Opt-in Pi JSONL session recording under DATA_DIR/pi-sessions. Default off. */
  piSessionRecording: boolean;
  /** Labs features this deployment turns on for every account. */
  deploymentLabs: LabFeature[];
  /** USER_DEVICES_ENABLED=false stops users connecting their own computers. Default on. */
  userDevicesEnabled: boolean;
  /** Private address peers use to reach this instance's desktop sockets, if different from its bind address. */
  userDeviceForwardOrigin?: string;
  /** COMPUTER_SETTINGS_ENABLED=true lets Settings choose where computers run. Default off. */
  computerSettingsEnabled: boolean;
  /** BROWSER_SYNC_ENABLED=true enables Chrome session sync for self-hosted/private installs. Default off. */
  browserSyncEnabled: boolean;
  /** Operator menu links that frame a same-origin page (RAKAZO_NAV_LINKS). */
  navLinks?: NavLink[];
  /** Verified accounts that review plugin submissions, add stdio MCP servers, and grant access
   * (RAKAZO_ADMIN_EMAILS), lowercased. */
  adminEmails: string[];
  /** Codes an account owner redeems once for free credits (CREDIT_CODES), keyed by code. */
  creditCodes: Map<string, CreditCode>;
  phoneCallsEnabled: boolean;
  phoneCallRingSeconds: number;
  phoneCallCooldownMinutes: number;
  maxUploadSizeBytes: number;
  /** What one computer save may copy; the worker reads the same setting. */
  workspaceSaveLimits: WorkspaceExportLimits;
  maxAttachmentsPerMessage: number;
  /** Maximum API keys one account may hold (MAX_API_KEYS_PER_ACCOUNT, default 50). */
  maxApiKeysPerAccount: number;
  /** Requests one API key or MCP OAuth client may make per minute (API_KEY_REQUESTS_PER_MINUTE, default 60). */
  apiKeyRequestsPerMinute: number;
  /** Bot replies longer than this are read aloud as a summary; unset reads every reply in full. */
  voiceSummaryMinChars: number | undefined;
  sandboxSupervisorUrl: string;
  sandboxSupervisorToken: string | undefined;
  /** Opt-in private URL of the Compose updater sidecar (RAKAZO_UPDATER_URL). */
  updaterUrl: string | undefined;
  /** Shared bearer token for the updater sidecar (RAKAZO_UPDATER_TOKEN). */
  updaterToken: string | undefined;
  screenProxySecret: string;
  sandboxProvider: string;
  cloudAgentProvider: string;
  cloudAgentSpaceId: string | undefined;
  cursorApiKey: string | undefined;
  /** Raw PAYMENT_WALLET_* values; createPaymentWalletProvider resolves them. */
  paymentWalletProvider: string | undefined;
  paymentWalletClientId: string | undefined;
  agentRuntime: string;
  deploymentModelKey: string | undefined;
  /** The deployment default model can run; see resolveDeploymentModel. */
  deploymentModelConfigured: boolean;
  /** The deployment default model runs on the host's credentials rather than a key. */
  deploymentModelHostCredentials: boolean;
  /** Every computer provider's options, read through the provider's own environment bindings. */
  sandboxOptions: SandboxProviderOptions;
  composioApiKey: string | undefined;
  /** Optional integrations.sh-compatible catalog base URL. */
  integrationsCatalogUrl: string | undefined;
  /** PLUGIN_REGISTRIES_ENABLED=false stops reading the public plugin registries. Default on. */
  pluginRegistriesEnabled?: boolean;
  pluginShareCardsUrl: string | undefined;
  pipedreamClientId: string | undefined;
  pipedreamClientSecret: string | undefined;
  pipedreamProjectId: string | undefined;
  pipedreamEnvironment: "development" | "production";
  digitaloceanActionGatewayToken: string | undefined;
  expoAccessToken: string | undefined;
  apnsVoip?: ApnsVoipConfig;
  smtpUrl: string | undefined;
  botEmailSmtpUrl?: string;
  emailProvider?: string;
  emailApiKey?: string;
  emailFrom: string | undefined;
  emailReplyTo?: string;
  /** Mail to bots' addresses, posted by a relay; off unless the domain and secret are both set. */
  inboundEmail?: { domain: string; secret: string };
  /** Billing turns on only when all three are set; self-hosted installs leave them unset. */
  storeBillingConfig?: string;
  appStoreBillingConfig?: string;
  stripeSecretKey: string | undefined;
  stripeWebhookSecret: string | undefined;
  stripePriceId: string | undefined;
  /** Reports signups and plan payments to the affiliate program; off when unset. */
  dubApiKey: string | undefined;
  emailEmulator: boolean;
  billingEmulator: boolean;
  /** A/B tests this deployment runs, by key; none by default. */
  experiments: string | undefined;
  slackClientId?: string;
  slackClientSecret?: string;
  /** Unknown chat senders auto-provision their own accounts when true. */
  messagingOpenSignup: boolean;
  /** Bot that owns team/external chat rooms on the messaging surface. */
  teamChatBotId: string | undefined;
  /** Optional model override for ambient engagement judging. */
  teamChatJudgeProvider: string | undefined;
  teamChatJudgeModel: string | undefined;
  defaultProvider: string;
  defaultModel: string;
  wakeupDriver: string;
  mcpStdioEnabled: boolean;
  mcpStdioAllowedCommands: string[];
  mcpStdio: ReturnType<typeof mcpStdioOptionsFromEnv>;
  /** Deployment-owner escape for remote MCP on RFC1918 / Docker-network hosts. */
  mcpAllowPrivateEndpoint: boolean;
  /** Clients registered for every user, keyed by authorization server (MCP_OAUTH_DEFAULT_CLIENTS). */
  mcpOAuthDefaultClients: McpOAuthDefaultClients;
  port: number;
  gitSha: string | undefined;
  /** RELEASE_CHECK_ENABLED=false stops asking GitHub how far behind this build is. Default on. */
  releaseCheckEnabled: boolean;
  /** Oldest client build per kind the API still serves (RAKAZO_MIN_CLIENT_BUILD). */
  minimumClientBuilds?: MinimumClientBuilds;
  /** Browser error reporting, served to the web app at runtime. The DSN is public by design. */
  browserMonitoring:
    | { dsn: string; environment?: string; release?: string; pseudonymSecret?: string }
    | undefined;
  /** Crisp chat on the paywall, for the hosted service; self-hosted installs leave it unset. */
  crispWebsiteId?: string | null;
  /** DEMO_ACCOUNT_EMAIL and DEMO_ACCOUNT_PASSWORD, published to sign-in; only for throwaway demo servers. */
  demoAccount?: { email: string; password: string } | null;
}

/** Overrides win key by key inside `sandboxOptions`, so a partial one keeps the rest of the environment's. */
export function withEnvOverrides(env: AppEnv, overrides: Partial<AppEnv>): AppEnv {
  return {
    ...env,
    ...overrides,
    sandboxOptions: { ...env.sandboxOptions, ...overrides.sandboxOptions },
  };
}

function userDeviceForwardOrigin(value: string | undefined): string | undefined {
  const configured = optional(value);
  if (!configured) return undefined;
  const url = URL.parse(configured);
  if (
    !url ||
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("USER_DEVICE_FORWARD_ORIGIN must be an HTTP(S) origin without credentials");
  }
  return url.origin;
}

/**
 * NESTRA is local-only: "Your bots. Your machine. No cloud. No login." Cloud
 * identity (Google/Apple/OIDC/SCIM), billing, public signups, remote computers
 * and cloud agents, and phone-home services (analytics, error reporting,
 * release checks, plugin registries, experiments) are hard-disabled here at
 * the composition root. Setting their environment variables has no effect;
 * they are ignored (and, for the ones other packages read straight from
 * `process.env`, removed) with a warning that names variables, never values.
 */
const PHONE_HOME_ENV = [
  "ANALYTICS_PROVIDER",
  "ANALYTICS_KEY",
  "ANALYTICS_HOST",
  "ANALYTICS_PSEUDONYM_SECRET",
  "SENTRY_DSN",
  "SENTRY_BROWSER_DSN",
  "SENTRY_ENVIRONMENT",
  "SENTRY_RELEASE",
  "AXIOM_TOKEN",
  "AXIOM_DATASET",
  "AXIOM_EDGE",
  "AXIOM_EDGE_URL",
] as const;

/** Environment variables NESTRA ignores outright; presence only earns a warning. */
const IGNORED_CLOUD_ENV = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "APPLE_CLIENT_ID",
  "APPLE_TEAM_ID",
  "APPLE_KEY_ID",
  "APPLE_PRIVATE_KEY",
  "APPLE_PRIVATE_KEY_FILE",
  "AUTH_SOCIAL_ENABLED",
  "OIDC_ISSUER",
  "OIDC_CLIENT_ID",
  "OIDC_CLIENT_SECRET",
  "OIDC_DISCOVERY_URL",
  "OIDC_NAME",
  "OIDC_SCOPES",
  "OIDC_ALLOW_SIGNUP_BYPASS",
  "OIDC_EMAIL_VERIFIED_CLAIM",
  "OIDC_AUTHORIZATION_PARAMS",
  "SCIM_BEARER_TOKEN",
  "AUTH_ENROLLMENT_ORGANIZATION_ID",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_ID",
  "STORE_BILLING_CONFIG",
  "APP_STORE_BILLING_CONFIG",
  "BILLING_EMULATOR",
  "CREDIT_CODES",
  "DUB_API_KEY",
  "CRISP_WEBSITE_ID",
  "DEMO_ACCOUNT_EMAIL",
  "DEMO_ACCOUNT_PASSWORD",
  "PAYMENT_WALLET_PROVIDER",
  "PAYMENT_WALLET_CLIENT_ID",
  "CURSOR_API_KEY",
  "CLOUD_AGENT_SPACE_ID",
  "SIGNUP_ALLOWLIST",
  "MESSAGING_OPEN_SIGNUP",
  "EXPERIMENTS",
  "PLUGIN_SHARE_CARDS_URL",
  "DIGITALOCEAN_ACTION_GATEWAY_TOKEN",
  "RAKAZO_UPDATER_URL",
  "RAKAZO_UPDATER_TOKEN",
  "RELEASE_CHECK_ENABLED",
  "PLUGIN_REGISTRIES_ENABLED",
] as const;

function warnIgnored(source: NodeJS.ProcessEnv, names: readonly string[], what: string) {
  const present = names.filter((name) => optional(source[name]));
  if (present.length > 0) {
    getLogger().warn(`NESTRA is local-only; ignoring ${what} environment variables`, {
      variables: present.join(","),
    });
  }
  return present;
}

/**
 * Removes phone-home configuration from `source` (the process environment by
 * default) so packages that read it directly — product analytics, Sentry,
 * Axiom — stay off even when the variables are set. Call before building the
 * root logger; `loadEnv` calls it again for everything after.
 */
export function scrubPhoneHomeEnv(source: NodeJS.ProcessEnv = process.env): void {
  warnIgnored(source, PHONE_HOME_ENV, "analytics/telemetry");
  for (const name of PHONE_HOME_ENV) delete source[name];
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  secretStoreOptionsFromEnv(source);
  if (sandboxCommandTimeoutExceedsMax(source)) {
    getLogger().warn("SANDBOX_COMMAND_TIMEOUT_MS is above the maximum; using the maximum", {
      maximumMs: MAX_SANDBOX_COMMAND_TIMEOUT_MS,
    });
  }
  scrubPhoneHomeEnv(source);
  warnIgnored(source, IGNORED_CLOUD_ENV, "cloud sign-in/billing/signup");
  const signupsRequested = optional(source.SIGNUPS_ENABLED)?.toLowerCase();
  if (signupsRequested && signupsRequested !== "false" && signupsRequested !== "0") {
    getLogger().warn("NESTRA is local-only; public signups stay closed (SIGNUPS_ENABLED ignored)");
  }
  if (source.AUTH_PASSWORD_ENABLED === "false") {
    getLogger().warn(
      "NESTRA keeps the local owner's credential enabled; AUTH_PASSWORD_ENABLED=false is ignored",
    );
  }
  for (const key of ["RAKAZO_FIRST_ACCOUNT_SETUP", "BLOCK_DISPOSABLE_EMAILS"]) {
    const value = source[key];
    if (value && !["true", "false"].includes(value))
      throw new Error(`${key} must be true or false`);
  }
  // Same for the model endpoint switch: read at request time, so refuse a bad value at boot.
  openAiCompatAllowPublicHosts(source);
  // Fail at boot rather than on the first review, which would quietly ask every time.
  autoReviewMinConfidence(source);
  liveModelCatalogEnabled(source);
  // The local owner's generated credential must keep working; there is no
  // cloud provider to fall back to, so password auth cannot be switched off.
  const passwordAuth = true;
  const firstAccountSetup = source.RAKAZO_FIRST_ACCOUNT_SETUP === "true";
  if (firstAccountSetup && source.RAKAZO_DESKTOP_STACK_TOKEN) {
    throw new Error(
      "RAKAZO_FIRST_ACCOUNT_SETUP requires password sign-in and closed signups on a self-hosted server",
    );
  }
  if (firstAccountSetup && !secureHttpOrigin(webOriginFromEnv(source))) {
    throw new Error("RAKAZO_FIRST_ACCOUNT_SETUP requires HTTPS or a loopback web origin");
  }
  const authSecret = resolveAuthSecret(source);
  const webOrigin = webOriginFromEnv(source);
  const sandboxProvider = resolveSandboxProvider(source);
  const cloudAgentProvider = resolveCloudAgentProvider(source);
  const deploymentModel = resolveDeploymentModel(source);
  let sandboxOptions: SandboxProviderOptions | undefined;
  return {
    passwordAuth,
    // Have I Been Pwned is an outside service; NESTRA never calls it.
    breachedPasswordCheck: false,
    // Hard-disabled in NESTRA, whatever the environment says (see above).
    oidc: undefined,
    social: undefined,
    scimBearerToken: undefined,
    enrollmentOrganizationId: undefined,
    nodeEnv: source.NODE_ENV ?? "",
    databaseUrl: required(source, "DATABASE_URL"),
    realtimeDatabaseUrl: source.REALTIME_DATABASE_URL ?? required(source, "DATABASE_URL"),
    desktopStackToken: optional(source.RAKAZO_DESKTOP_STACK_TOKEN),
    desktopPhonePairing: source.RAKAZO_DESKTOP_PHONE_PAIRING === "true",
    authSecret,
    authUrl: absoluteHttpOrigin(source.BETTER_AUTH_URL, webOrigin, "BETTER_AUTH_URL"),
    webOrigin,
    extraAuthOrigins: parseExtraAuthOrigins(source.RAKAZO_EXTRA_AUTH_ORIGINS),
    passkeyAppleAppIds: list(source.PASSKEY_APPLE_APP_IDS),
    passkeyAndroidCertFingerprints: androidCertFingerprints(source.PASSKEY_ANDROID_CERT_SHA256),
    passkeyAndroidPackage: androidPackage(source.PASSKEY_ANDROID_PACKAGE),
    privacyPolicyUrl: optional(source.PRIVACY_POLICY_URL),
    ...messagingEnvFromProcess(source),
    apiUrl: source.API_URL ?? "http://127.0.0.1:3100",
    publishedInboundOrigin: inboundOrigin(source),
    apiHost: source.API_HOST ?? "127.0.0.1",
    trustedProxies: (source.TRUSTED_PROXIES ?? "")
      .split(/[\s,]+/)
      .map((value) => value.trim())
      .filter(Boolean),
    clientIpHeader: optional(source.CLIENT_IP_HEADER)?.toLowerCase() ?? "x-forwarded-for",
    firstAccountSetup,
    signupsEnabled: "false",
    signupAllowlist: undefined,
    blockDisposableEmails: source.BLOCK_DISPOSABLE_EMAILS === "true",
    encryptionKey: resolveEncryptionKey(source),
    contentEncryption: resolveContentEncryption(source),
    dataDir: source.DATA_DIR ?? "./data",
    piSessionRecording: source.PI_SESSION_RECORDING === "true",
    deploymentLabs: deploymentLabsFromEnv(source),
    userDevicesEnabled: parseEnvFlag("USER_DEVICES_ENABLED", source.USER_DEVICES_ENABLED, true),
    userDeviceForwardOrigin: userDeviceForwardOrigin(source.USER_DEVICE_FORWARD_ORIGIN),
    // Settings must not be able to select a remote computer provider.
    computerSettingsEnabled: false,
    browserSyncEnabled: source.BROWSER_SYNC_ENABLED === "true",
    navLinks: parseNavLinks(source.RAKAZO_NAV_LINKS),
    adminEmails: list(source.RAKAZO_ADMIN_EMAILS).map((email) => email.toLowerCase()),
    creditCodes: new Map(),
    ...phoneCallSettings(source),
    maxUploadSizeBytes: uploadSizeFromEnv(source),
    workspaceSaveLimits: workspaceSaveLimits(source),
    maxAttachmentsPerMessage: attachmentCountFromEnv(source),
    maxApiKeysPerAccount: positiveIntFromEnv(
      "MAX_API_KEYS_PER_ACCOUNT",
      source.MAX_API_KEYS_PER_ACCOUNT,
      MAX_API_KEYS_PER_ACCOUNT,
      2_147_483_647,
    ),
    apiKeyRequestsPerMinute: positiveIntFromEnv(
      "API_KEY_REQUESTS_PER_MINUTE",
      source.API_KEY_REQUESTS_PER_MINUTE,
      API_KEY_RATE_LIMIT.maxRequests,
      2_147_483_647,
    ),
    deploymentVoice: deploymentVoiceFromEnv(
      source.DEPLOYMENT_VOICE,
      source.MCP_ALLOW_PRIVATE_ENDPOINT === "true",
    ),
    voiceSummaryMinChars: voiceSummaryMinCharsFromEnv(source.VOICE_SUMMARY_MIN_CHARS),
    sandboxSupervisorUrl: source.SANDBOX_SUPERVISOR_URL ?? "http://127.0.0.1:7091",
    sandboxSupervisorToken:
      sandboxProvider === "docker" ? resolveSupervisorToken(source) : undefined,
    // No updater sidecar / release check in NESTRA.
    updaterUrl: undefined,
    updaterToken: undefined,
    screenProxySecret: resolveScreenProxySecret(source),
    sandboxProvider,
    cloudAgentProvider,
    cloudAgentSpaceId: undefined,
    cursorApiKey: undefined,
    paymentWalletProvider: undefined,
    paymentWalletClientId: undefined,
    agentRuntime: source.AGENT_RUNTIME ?? "pi",
    // Provider, model and key resolve together: see resolveDeploymentModel.
    deploymentModelKey: deploymentModel.key,
    deploymentModelConfigured: deploymentModel.configured,
    deploymentModelHostCredentials: deploymentModel.hostCredentials,
    // Read on first use, so a malformed computer setting stops only the services that build one.
    get sandboxOptions() {
      sandboxOptions ??= sandboxProviderOptionsFromEnv(source);
      return sandboxOptions;
    },
    composioApiKey: source.COMPOSIO_API_KEY,
    integrationsCatalogUrl: optional(source.INTEGRATIONS_CATALOG_URL),
    pluginRegistriesEnabled: false,
    pluginShareCardsUrl: undefined,
    pipedreamClientId: optional(source.PIPEDREAM_CLIENT_ID),
    pipedreamClientSecret: optional(source.PIPEDREAM_CLIENT_SECRET),
    pipedreamProjectId: optional(source.PIPEDREAM_PROJECT_ID),
    pipedreamEnvironment:
      source.PIPEDREAM_ENVIRONMENT === "production" ? "production" : "development",
    digitaloceanActionGatewayToken: undefined,
    expoAccessToken: optional(source.EXPO_ACCESS_TOKEN),
    apnsVoip: apnsVoipConfig(source),
    smtpUrl: optional(source.SMTP_URL),
    botEmailSmtpUrl: optional(source.BOT_EMAIL_SMTP_URL),
    emailProvider: optional(source.EMAIL_PROVIDER),
    emailApiKey: optional(source.EMAIL_API_KEY),
    emailFrom: optional(source.EMAIL_FROM),
    emailReplyTo: optional(source.EMAIL_REPLY_TO),
    inboundEmail: inboundEmailFromEnv(source),
    storeBillingConfig: undefined,
    appStoreBillingConfig: undefined,
    stripeSecretKey: undefined,
    stripeWebhookSecret: undefined,
    stripePriceId: undefined,
    dubApiKey: undefined,
    emailEmulator: source.EMAIL_EMULATOR === "true" && source.NODE_ENV !== "production",
    experiments: undefined,
    billingEmulator: false,
    slackClientId: optional(source.SLACK_CLIENT_ID),
    slackClientSecret: optional(source.SLACK_CLIENT_SECRET),
    messagingOpenSignup: false,
    teamChatBotId: optional(source.TEAM_CHAT_BOT_ID) ?? optional(source.SLACK_RAKAZO_BOT_ID),
    teamChatJudgeProvider: optional(source.TEAM_CHAT_JUDGE_PROVIDER),
    teamChatJudgeModel: optional(source.TEAM_CHAT_JUDGE_MODEL),
    defaultProvider: deploymentModel.provider,
    defaultModel: deploymentModel.model,
    wakeupDriver: source.WAKEUP_DRIVER ?? "graphile",
    mcpStdioEnabled: source.MCP_STDIO_ENABLED === "true",
    mcpStdioAllowedCommands: (source.MCP_STDIO_ALLOWED_COMMANDS ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
    mcpStdio: mcpStdioOptionsFromEnv(source),
    mcpAllowPrivateEndpoint: source.MCP_ALLOW_PRIVATE_ENDPOINT === "true",
    mcpOAuthDefaultClients: parseMcpOAuthDefaultClients(source.MCP_OAUTH_DEFAULT_CLIENTS),
    port: Number(source.API_PORT ?? 3100),
    gitSha: optional(source.GIT_SHA) ?? optional(source.RAKAZO_GIT_SHA),
    releaseCheckEnabled: false,
    minimumClientBuilds: parseMinimumClientBuilds(source.RAKAZO_MIN_CLIENT_BUILD),
    browserMonitoring: undefined,
    crispWebsiteId: null,
    demoAccount: null,
  };
}

/**
 * Comma-separated origins an operator adds for a second address of the same install (a tailnet
 * or LAN URL). Only bare `https://` origins, or `http://` on loopback or a private network, are
 * kept; anything else is dropped with a warning so a typo cannot widen trust.
 */
export function parseExtraAuthOrigins(value: string | undefined): string[] {
  const origins = new Set<string>();
  for (const raw of (value ?? "").split(/[\s,]+/).filter(Boolean)) {
    try {
      const url = new URL(raw);
      const bare =
        url.pathname === "/" && !url.search && !url.hash && !url.username && !url.password;
      const allowed =
        url.protocol === "https:" ||
        (url.protocol === "http:" && isPrivateNetworkHost(url.hostname));
      if (!bare || !allowed) throw new Error();
      origins.add(url.origin);
    } catch {
      // The entry is not logged: it may carry credentials.
      getLogger().warn("ignoring invalid RAKAZO_EXTRA_AUTH_ORIGINS entry");
    }
  }
  return [...origins];
}

function required(source: NodeJS.ProcessEnv, key: string): string {
  const value = source[key];
  if (!value) throw new Error(`Missing ${key}`);
  return value;
}


function voiceSummaryMinCharsFromEnv(value: string | undefined): number | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) === 0) {
    throw new Error("VOICE_SUMMARY_MIN_CHARS must be a positive whole number of characters");
  }
  return Number(raw);
}

function inboundEmailFromEnv(source: NodeJS.ProcessEnv): AppEnv["inboundEmail"] {
  const domain = optional(source.INBOUND_EMAIL_DOMAIN)?.toLowerCase();
  const secret = optional(source.INBOUND_EMAIL_SECRET);
  if (!domain && !secret) return undefined;
  if (!domain || !secret) {
    throw new Error("Set INBOUND_EMAIL_DOMAIN and INBOUND_EMAIL_SECRET together");
  }
  // The last label is letters, or the ASCII form of an internationalized one.
  if (
    !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{0,58}[a-z0-9])$/.test(
      domain,
    )
  ) {
    throw new Error("INBOUND_EMAIL_DOMAIN must be a domain name such as bots.example.com");
  }
  if (secret.length < 32) throw new Error("INBOUND_EMAIL_SECRET must be at least 32 characters");
  return { domain, secret };
}



function optional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function list(value: string | undefined): string[] {
  return (value ?? "").split(/[\s,]+/).filter(Boolean);
}

/** SHA-256 signing certificate fingerprints, normalized to the `AA:BB:…` form Digital Asset Links uses. */
function androidCertFingerprints(value: string | undefined): string[] {
  return list(value).map((fingerprint) => {
    const hex = fingerprint.replace(/:/g, "");
    if (!/^[0-9a-f]{64}$/i.test(hex)) {
      throw new Error("PASSKEY_ANDROID_CERT_SHA256 must list SHA-256 fingerprints");
    }
    return hex.toUpperCase().match(/../g)!.join(":");
  });
}

function androidPackage(value: string | undefined): string {
  const name = optional(value) ?? "com.rakazo.app";
  if (!/^[a-z]\w*(\.[a-z]\w*)+$/i.test(name)) {
    throw new Error("PASSKEY_ANDROID_PACKAGE must be an Android application ID");
  }
  return name;
}

