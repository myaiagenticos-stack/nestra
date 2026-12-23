import { getLogger } from "@rakazo/logging";

/**
 * NESTRA is local-only: cloud agents (Cursor, T3 Code, or any other remote
 * coding agent) are disabled regardless of environment configuration. Only
 * the offline emulator may be selected, for tests and development; everything
 * else resolves to none so cloud-agent tools stay uninjected.
 */
export function resolveCloudAgentProvider(source: NodeJS.ProcessEnv = process.env): string {
  const requested = (source.CLOUD_AGENT_PROVIDER?.trim() || "none").toLowerCase();
  if (requested === "emulator" || requested === "fake") return "emulator";
  if (requested !== "none" && requested !== "") {
    getLogger().warn("NESTRA is local-only; cloud agent provider is disabled", {
      requested,
    });
  }
  return "none";
}
