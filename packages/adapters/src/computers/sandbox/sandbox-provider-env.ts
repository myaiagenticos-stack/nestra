import { getLogger } from "@rakazo/logging";
import type {
  SandboxProviderOptions,
  SandboxSettingOption,
} from "../computer-provider-descriptor.js";
import { envBindings, optional } from "../computer-provider-descriptor.js";
import { computerProviders, isKnownSandboxKind } from "../computer-providers.js";

/**
 * NESTRA is local-only: computers run on this machine or not at all. Remote
 * providers (e2b, daytona, boat, boxd, novita, wuying, railway, digitalocean,
 * createos, instabox, exe, kubernetes) stay in the registry for the existing
 * data model but can never be selected through the environment.
 */
export const LOCAL_SANDBOX_KINDS = [
  "docker",
  "desktop",
  "local-vm",
  "incus",
  "none",
  "fake",
] as const;

export function isLocalSandboxKind(kind: string | null | undefined): boolean {
  return !!kind && (LOCAL_SANDBOX_KINDS as readonly string[]).includes(kind);
}

function selectable(kind: string, source: NodeJS.ProcessEnv): boolean {
  if (!isKnownSandboxKind(kind)) return false;
  const provider = computerProviders[kind];
  const missing = envBindings(provider).some(
    ([, binding]) => binding.required && !optional(source[binding.name]),
  );
  return !missing && !provider.unavailable?.(source);
}

/**
 * Empty becomes none so services can boot. A remote provider is never
 * selected in NESTRA: it degrades to docker when docker itself is selectable
 * here, otherwise to none, with a warning naming only the requested kind.
 * An unknown kind passes through so the factory can refuse it by name.
 */
export function resolveSandboxProvider(source: NodeJS.ProcessEnv = process.env): string {
  const configured = source.SANDBOX_PROVIDER;
  if (configured !== undefined && !configured.trim()) return "none";
  const requested = configured?.trim() || "docker";
  if (!isKnownSandboxKind(requested)) return requested;
  if (!isLocalSandboxKind(requested)) {
    const fallback = selectable("docker", source) ? "docker" : "none";
    getLogger().warn(
      "NESTRA is local-only; remote computer provider is not selectable, using a local fallback",
      { requested, fallback },
    );
    return fallback;
  }
  return selectable(requested, source) ? requested : "none";
}

export function sandboxProviderOptionsFromEnv(
  source: NodeJS.ProcessEnv = process.env,
): Pick<SandboxProviderOptions, SandboxSettingOption | "hostComputerUrl" | "hostComputerToken"> {
  const options: Record<string, unknown> = {
    hostComputerUrl: source.SANDBOX_HOST_URL,
    hostComputerToken: source.SANDBOX_HOST_TOKEN,
  };
  for (const provider of Object.values(computerProviders)) {
    for (const [option, binding] of envBindings(provider)) {
      options[option] = (binding.read ?? optional)(source[binding.name], source);
    }
  }
  return options;
}
