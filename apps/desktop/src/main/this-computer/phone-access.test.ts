import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildPhoneAccessState,
  DEFAULT_PHONE_ACCESS,
  mergeCommaList,
  parsePhoneAccessConfig,
  phoneAccessStackEnv,
  readPhoneAccessConfig,
  writePhoneAccessConfig,
} from "./phone-access.js";

describe("desktop phone access (removed: loopback only)", () => {
  it("always reads as off, even with a legacy LAN/HTTPS config on disk", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "nestra-phone-access-"));
    try {
      expect(await readPhoneAccessConfig(dir)).toEqual(DEFAULT_PHONE_ACCESS);
      await writeFile(path.join(dir, ".desktop-phone-access.json"), '{"mode":"lan"}\n');
      expect(await readPhoneAccessConfig(dir)).toEqual({ mode: "off" });
      await writeFile(
        path.join(dir, ".desktop-phone-access.json"),
        '{"mode":"https","origin":"https://mac-mini.tail1234.ts.net"}\n',
      );
      expect(await readPhoneAccessConfig(dir)).toEqual({ mode: "off" });
      await expect(writePhoneAccessConfig(dir, { mode: "lan" })).rejects.toThrow();
      await writePhoneAccessConfig(dir, { mode: "off" });
      expect(await readPhoneAccessConfig(dir)).toEqual({ mode: "off" });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("parses only off", () => {
    expect(parsePhoneAccessConfig({ mode: "off" })).toEqual({ mode: "off" });
    expect(parsePhoneAccessConfig({ mode: "lan" })).toBeNull();
    expect(
      parsePhoneAccessConfig({ mode: "https", origin: "https://mac-mini.tail1234.ts.net" }),
    ).toBeNull();
    expect(parsePhoneAccessConfig({ mode: "unknown" })).toBeNull();
  });

  it("keeps the bind on loopback for every legacy mode", () => {
    const loopback = {
      webBind: "127.0.0.1",
      extraAuthOrigins: [],
      allowedHosts: [],
      pairingEnabled: false,
    };
    expect(phoneAccessStackEnv({ mode: "off" }, "http://127.0.0.1:45173", "192.168.1.20")).toEqual(
      loopback,
    );
    expect(phoneAccessStackEnv({ mode: "lan" }, "http://127.0.0.1:45173", "192.168.1.20")).toEqual(
      loopback,
    );
    expect(
      phoneAccessStackEnv(
        { mode: "https", origin: "https://mac-mini.tail1234.ts.net" },
        "http://127.0.0.1:45173",
        "192.168.1.20",
      ),
    ).toEqual(loopback);
  });

  it("builds an off state and merges comma lists", () => {
    expect(
      buildPhoneAccessState({
        config: { mode: "lan" },
        localWebUrl: "http://127.0.0.1:45173",
        lanIp: "192.168.1.42",
      }),
    ).toEqual({
      mode: "off",
      reachableOrigin: null,
      lanOrigin: null,
      httpsOrigin: null,
      localPort: 45173,
    });

    expect(mergeCommaList("a.example, b.example", ["b.example", "c.example"])).toBe(
      "a.example,b.example,c.example",
    );
  });
});
