import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import type { DesktopPhoneAccessConfig, DesktopPhoneAccessState } from "@rakazo/contracts";
import { writePrivateFile } from "../setup/setup-store.js";

/**
 * NESTRA is loopback-only: phone/LAN/Tailscale access is removed. The helpers
 * below keep their shapes for the stack controllers but always resolve to
 * "off" / 127.0.0.1, so even a config file written by Rakazo (lan/https)
 * cannot bind the stack beyond this computer.
 */

const STACK_PHONE_ACCESS_FILE = ".desktop-phone-access.json";
const MAX_PHONE_ACCESS_BYTES = 1024;

export const DEFAULT_PHONE_ACCESS: DesktopPhoneAccessConfig = { mode: "off" };

interface PhoneAccessStackEnv {
  webBind: "127.0.0.1" | "0.0.0.0";
  extraAuthOrigins: string[];
  allowedHosts: string[];
  pairingEnabled: boolean;
}

export function parsePhoneAccessConfig(value: unknown): DesktopPhoneAccessConfig | null {
  if (typeof value !== "object" || value === null) return null;
  const { mode } = value as Record<string, unknown>;
  return mode === "off" ? { mode: "off" } : null;
}

export async function readPhoneAccessConfig(stackDir: string): Promise<DesktopPhoneAccessConfig> {
  // A legacy lan/https config is deliberately not honored; loopback only.
  void stackDir;
  return DEFAULT_PHONE_ACCESS;
}

export async function writePhoneAccessConfig(
  stackDir: string,
  config: DesktopPhoneAccessConfig,
): Promise<DesktopPhoneAccessConfig> {
  const parsed = parsePhoneAccessConfig(config);
  if (!parsed) throw new Error("Invalid phone access configuration");
  await writePrivateFile(
    path.join(stackDir, STACK_PHONE_ACCESS_FILE),
    `${JSON.stringify(parsed)}\n`,
  );
  return parsed;
}

function isRfc1918Ipv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts as [number, number, number, number];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

const VIRTUAL_INTERFACE =
  /^(?:docker|br-|veth|virbr|vboxnet|vmnet|utun|tun|tap|wg|tailscale|bridge|awdl|llw|anpi|lo)/i;
const PREFERRED_LAN_INTERFACE = /^(?:en[ops]?\d|eth\d|wlan\d|wl[a-z0-9]|wi-fi|ethernet)/i;

/**
 * Picks the host's private LAN IPv4 address (RFC1918), skipping loopback, link-local,
 * Tailscale CGNAT, and virtual/container bridges (Docker, VMware, utun, etc.), and preferring
 * primary Wi-Fi/Ethernet interfaces.
 */
export function detectLanIpv4(
  interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces(),
): string | null {
  let fallback: string | null = null;
  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries || VIRTUAL_INTERFACE.test(name)) continue;
    for (const entry of entries) {
      if (entry.internal) continue;
      if (entry.family !== "IPv4") continue;
      if (!isRfc1918Ipv4(entry.address)) continue;
      if (PREFERRED_LAN_INTERFACE.test(name)) return entry.address;
      fallback ??= entry.address;
    }
  }
  return fallback;
}

function portOf(localWebUrl: string): number {
  const url = new URL(localWebUrl);
  if (url.port) return Number(url.port);
  return url.protocol === "https:" ? 443 : 80;
}

/** Always loopback: no LAN bind, no extra auth origins, no pairing. */
export function phoneAccessStackEnv(
  config: DesktopPhoneAccessConfig,
  localWebUrl: string,
  lanIp: string | null,
): PhoneAccessStackEnv {
  void config;
  void localWebUrl;
  void lanIp;
  return {
    webBind: "127.0.0.1",
    extraAuthOrigins: [],
    allowedHosts: [],
    pairingEnabled: false,
  };
}

export function buildPhoneAccessState(input: {
  config: DesktopPhoneAccessConfig;
  localWebUrl: string;
  lanIp: string | null;
}): DesktopPhoneAccessState {
  void input.config;
  void input.lanIp;
  return {
    mode: "off",
    reachableOrigin: null,
    lanOrigin: null,
    httpsOrigin: null,
    localPort: portOf(input.localWebUrl),
  };
}

const appliedLanBind = new Map<string, boolean>();

export function recordAppliedLanBind(stackDir: string, bound: boolean) {
  appliedLanBind.set(stackDir, bound);
}

export function phoneAccessStackIdentity(config: DesktopPhoneAccessConfig): string {
  void config;
  return createHash("sha256").update(JSON.stringify({ mode: "off", origin: null })).digest("hex");
}

export function mergeCommaList(existing: string | undefined, additions: readonly string[]): string {
  const values = [
    ...(existing ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
    ...additions,
  ];
  return [...new Set(values)].join(",");
}

export async function resolveNativePhoneAccessEnv(
  deps: { stackDir: string; detectLanIp?: () => string | null },
  localWebUrl: string,
  stackEnv: Map<string, string>,
): Promise<{ apiEnv: Record<string, string>; webEnv: Record<string, string>; identity: string }> {
  const config = await readPhoneAccessConfig(deps.stackDir);
  const lanIp = (deps.detectLanIp ?? detectLanIpv4)();
  const phoneNet = phoneAccessStackEnv(config, localWebUrl, lanIp);
  const extraAuthOrigins = mergeCommaList(
    stackEnv.get("RAKAZO_EXTRA_AUTH_ORIGINS"),
    phoneNet.extraAuthOrigins,
  );
  const allowedHosts = mergeCommaList(stackEnv.get("RAKAZO_ALLOWED_HOSTS"), phoneNet.allowedHosts);
  recordAppliedLanBind(deps.stackDir, phoneNet.webBind === "0.0.0.0");
  return {
    apiEnv: {
      RAKAZO_DESKTOP_PHONE_PAIRING: phoneNet.pairingEnabled ? "true" : "false",
      ...(extraAuthOrigins ? { RAKAZO_EXTRA_AUTH_ORIGINS: extraAuthOrigins } : {}),
    },
    webEnv: {
      WEB_HOST: phoneNet.webBind,
      ...(allowedHosts ? { RAKAZO_ALLOWED_HOSTS: allowedHosts } : {}),
    },
    identity: phoneAccessStackIdentity(config),
  };
}

export async function nativePhoneAccessMatches(
  deps: { stackDir: string },
  appliedIdentity: string | null,
): Promise<boolean> {
  if (appliedIdentity === null) return false;
  return appliedIdentity === phoneAccessStackIdentity(await readPhoneAccessConfig(deps.stackDir));
}
