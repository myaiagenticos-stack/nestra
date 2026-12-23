import { flush } from "@rakazo/core/test-async";
import { getLogger } from "@rakazo/logging";
import type { BrowserWindow } from "electron";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractDeepLinkFromArgv,
  extractMcpOAuthLinkFromArgv,
  extractSsoLinkFromArgv,
  navigateWindowToDeepLink,
  parseDeepLink,
  parseMcpOAuthLink,
  parseSsoLink,
  resolveDeepLinkTarget,
} from "./deep-link.js";

describe("parseDeepLink", () => {
  it("parses valid nestra://app/<botId> links with optional query and hash", () => {
    expect(parseDeepLink("nestra://app/c000000000000000000000001")).toEqual({
      botId: "c000000000000000000000001",
      search: "",
      hash: "",
    });
    expect(parseDeepLink("nestra://app/bot_1-Alpha?m=msg_42&routine=r1#bottom")).toEqual({
      botId: "bot_1-Alpha",
      search: "?m=msg_42&routine=r1",
      hash: "#bottom",
    });
    expect(parseDeepLink("NESTRA://APP/BotCase123")).toEqual({
      botId: "BotCase123",
      search: "",
      hash: "",
    });
  });

  it.each([
    ["empty string", ""],
    ["non-nestra scheme", "https://example.com/app/bot-1"],
    ["old rakazo scheme", "rakazo://app/bot-1"],
    ["javascript scheme", "javascript:alert(1)"],
    ["opaque nestra without slashes", "nestra:app/bot-1"],
    ["unknown host billing", "nestra://billing"],
    ["unknown host sign-in", "nestra://sign-in"],
    ["unknown host mcp-oauth", "nestra://mcp-oauth?code=123"],
    ["arbitrary origin host", "nestra://evil.example/app/bot-1"],
    ["missing bot id", "nestra://app"],
    ["empty bot id", "nestra://app/"],
    ["trailing slash", "nestra://app/bot-1/"],
    ["extra path segments", "nestra://app/bot-1/settings"],
    ["protocol-relative path", "nestra://app//evil.example"],
    ["dot traversal", "nestra://app/.."],
    ["nested dot traversal", "nestra://app/bot-1/../billing"],
    ["encoded traversal", "nestra://app/..%2Fbilling"],
    ["encoded slash", "nestra://app/bot%2Fother"],
    ["backslash in path", "nestra://app/bot\\other"],
    ["embedded credentials", "nestra://user:pass@app/bot-1"],
    ["embedded user only", "nestra://user@app/bot-1"],
    ["explicit port", "nestra://app:8443/bot-1"],
    ["reserved route board", "nestra://app/board"],
    ["reserved route artifacts", "nestra://app/artifacts"],
    ["reserved route group prefix", "nestra://app/g"],
    ["reserved route nav link prefix", "nestra://app/x"],
    ["reserved route case-insensitive", "nestra://app/BOARD"],
    ["control char newline", "nestra://app/bot-1\n"],
    ["control char null", "nestra://app/bot-1\u0000"],
    ["leading whitespace", " nestra://app/bot-1"],
    ["embedded space", "nestra://app/bot 1"],
    ["overlong bot id", `nestra://app/${"a".repeat(201)}`],
  ])("rejects %s", (_label, input) => {
    expect(parseDeepLink(input)).toBeNull();
  });
});

describe("extractDeepLinkFromArgv", () => {
  it("picks the last valid deep link and ignores invalid rakazo links or flags", () => {
    expect(
      extractDeepLinkFromArgv([
        "/usr/bin/rakazo",
        "nestra://app/bot-first",
        "nestra://billing",
        "--flag=nestra://app/ignored",
        "nestra://app/bot-second",
      ]),
    ).toEqual({
      botId: "bot-second",
      search: "",
      hash: "",
    });
  });

  it("returns null when no valid deep link is present", () => {
    expect(
      extractDeepLinkFromArgv(["Rakazo.exe", "--headless", "nestra://billing", "https://x.test"]),
    ).toBeNull();
  });
});

describe("parseSsoLink", () => {
  it("reads the attempt, the page to open, the provider's refusal and the one-time code", () => {
    expect(
      parseSsoLink(
        "nestra://sso?nonce=6f1c&returnTo=https%3A%2F%2Frakazo.example%2Fapp&code=code_1",
      ),
    ).toEqual({
      nonce: "6f1c",
      returnTo: "https://rakazo.example/app",
      error: null,
      code: "code_1",
    });
    expect(
      parseSsoLink(
        "NESTRA://SSO?nonce=6f1c&returnTo=https%3A%2F%2Frakazo.example%2Fsign-in&error=access_denied",
      ),
    ).toEqual({
      nonce: "6f1c",
      returnTo: "https://rakazo.example/sign-in",
      error: "access_denied",
      code: null,
    });
    // A code the server would not have issued is dropped, so the page lands without a session.
    expect(
      parseSsoLink(
        "nestra://sso?nonce=6f1c&returnTo=https%3A%2F%2Frakazo.example&code=has%20spaces",
      ),
    ).toMatchObject({ code: null });
  });

  it.each([
    ["empty string", ""],
    ["a bot deep link", "nestra://app/bot-1"],
    ["no nonce", "nestra://sso?returnTo=https%3A%2F%2Frakazo.example"],
    ["no page to open", "nestra://sso?nonce=6f1c"],
    [
      "a nonce with other characters",
      "nestra://sso?nonce=6f%2Fc&returnTo=https%3A%2F%2Frakazo.example",
    ],
    ["two slashes", "nestra://sso//?nonce=6f1c&returnTo=https%3A%2F%2Frakazo.example"],
    ["a path under sso", "nestra://sso/done?nonce=6f1c&returnTo=https%3A%2F%2Frakazo.example"],
    ["a port", "nestra://sso:8443?nonce=6f1c&returnTo=https%3A%2F%2Frakazo.example"],
    ["credentials", "nestra://u:p@sso?nonce=6f1c&returnTo=https%3A%2F%2Frakazo.example"],
    ["leading whitespace", " nestra://sso?nonce=6f1c&returnTo=https%3A%2F%2Frakazo.example"],
  ])("rejects %s", (_label, input) => {
    expect(parseSsoLink(input)).toBeNull();
  });

  it("is not a bot deep link", () => {
    expect(
      parseDeepLink("nestra://sso?nonce=6f1c&returnTo=https%3A%2F%2Frakazo.example"),
    ).toBeNull();
  });
});

describe("extractSsoLinkFromArgv", () => {
  it("picks the last valid sign-in return and ignores flags and bot links", () => {
    expect(
      extractSsoLinkFromArgv([
        "Rakazo.exe",
        "--flag=nestra://sso?nonce=ignored&returnTo=https%3A%2F%2Frakazo.example",
        "nestra://app/bot-1",
        "nestra://sso?nonce=first&returnTo=https%3A%2F%2Frakazo.example",
        "nestra://sso?nonce=&returnTo=https%3A%2F%2Frakazo.example",
      ]),
    ).toEqual({
      nonce: "first",
      returnTo: "https://rakazo.example",
      error: null,
      code: null,
    });
    expect(extractSsoLinkFromArgv(["Rakazo.exe", "nestra://app/bot-1"])).toBeNull();
  });
});

describe("resolveDeepLinkTarget", () => {
  it("resolves against the configured server origin and never lets the link pick an origin", () => {
    const link = parseDeepLink("nestra://app/bot-123?m=msg-9#top");
    expect(link).not.toBeNull();
    expect(resolveDeepLinkTarget(link!, "https://rakazo.example:8443/some/old/path")).toBe(
      "https://rakazo.example:8443/app/bot-123?m=msg-9#top",
    );
    expect(resolveDeepLinkTarget(link!, "http://127.0.0.1:45173")).toBe(
      "http://127.0.0.1:45173/app/bot-123?m=msg-9#top",
    );
  });

  it("returns null when no valid http(s) target server is configured", () => {
    const link = parseDeepLink("nestra://app/bot-123")!;
    expect(resolveDeepLinkTarget(link, null)).toBeNull();
    expect(resolveDeepLinkTarget(link, "")).toBeNull();
    expect(resolveDeepLinkTarget(link, "not-a-url")).toBeNull();
    expect(resolveDeepLinkTarget(link, "file:///tmp/index.html")).toBeNull();
    expect(resolveDeepLinkTarget(link, "data:text/html,hi")).toBeNull();
  });
});

describe("navigateWindowToDeepLink", () => {
  function fakeWindow(currentUrl = "https://rakazo.example/app/other") {
    const loadURL = vi.fn(() => Promise.resolve());
    return {
      isDestroyed: vi.fn(() => false),
      webContents: {
        getURL: vi.fn(() => currentUrl),
        isLoadingMainFrame: vi.fn(() => false),
        loadURL,
      },
    } as unknown as BrowserWindow & {
      webContents: {
        isLoadingMainFrame: ReturnType<typeof vi.fn>;
        loadURL: ReturnType<typeof vi.fn>;
      };
    };
  }

  it("loads the resolved in-app URL on the existing window", () => {
    const win = fakeWindow("https://rakazo.example/app/other");
    const link = parseDeepLink("nestra://app/bot-42")!;
    expect(navigateWindowToDeepLink(win, link, "https://rakazo.example")).toBe(true);
    expect(win.webContents.loadURL).toHaveBeenCalledWith("https://rakazo.example/app/bot-42");
  });

  it("skips reloading when the window is already on the exact target URL", () => {
    const win = fakeWindow("https://rakazo.example/app/bot-42");
    const link = parseDeepLink("nestra://app/bot-42")!;
    expect(navigateWindowToDeepLink(win, link, "https://rakazo.example")).toBe(true);
    expect(win.webContents.loadURL).not.toHaveBeenCalled();
  });

  it("loads the latest target when a navigation is already in progress", () => {
    const win = fakeWindow("https://rakazo.example/app/bot-42");
    win.webContents.isLoadingMainFrame.mockReturnValue(true);
    const link = parseDeepLink("nestra://app/bot-42")!;
    expect(navigateWindowToDeepLink(win, link, "https://rakazo.example")).toBe(true);
    expect(win.webContents.loadURL).toHaveBeenCalledWith("https://rakazo.example/app/bot-42");
  });

  it("returns false when the window is destroyed or no target server is set", () => {
    const destroyed = fakeWindow();
    (destroyed.isDestroyed as ReturnType<typeof vi.fn>).mockReturnValue(true);
    const link = parseDeepLink("nestra://app/bot-42")!;
    expect(navigateWindowToDeepLink(destroyed, link, "https://rakazo.example")).toBe(false);
    expect(destroyed.webContents.loadURL).not.toHaveBeenCalled();

    const alive = fakeWindow();
    expect(navigateWindowToDeepLink(alive, link, null)).toBe(false);
    expect(alive.webContents.loadURL).not.toHaveBeenCalled();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("ignores ERR_ABORTED navigation aborts without logging a warning", async () => {
    const warn = vi.spyOn(getLogger(), "warn").mockImplementation(() => undefined);
    const win = fakeWindow();
    const aborted = Object.assign(new Error("ERR_ABORTED"), { code: "ERR_ABORTED", errno: -3 });
    win.webContents.loadURL.mockRejectedValueOnce(aborted);
    const link = parseDeepLink("nestra://app/bot-42")!;
    expect(navigateWindowToDeepLink(win, link, "https://rakazo.example")).toBe(true);
    await flush();
    expect(warn).not.toHaveBeenCalled();
  });

  it("logs unexpected load failures through bestEffort", async () => {
    const warn = vi.spyOn(getLogger(), "warn").mockImplementation(() => undefined);
    const win = fakeWindow();
    const failure = new Error("ERR_CONNECTION_REFUSED");
    win.webContents.loadURL.mockRejectedValueOnce(failure);
    const link = parseDeepLink("nestra://app/bot-42")!;
    expect(navigateWindowToDeepLink(win, link, "https://rakazo.example")).toBe(true);
    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalledWith("best effort failed: navigate to desktop deep link", {
        error: failure,
      });
    });
  });
});

describe("parseMcpOAuthLink", () => {
  it("parses desktop MCP OAuth codes and refusals", () => {
    expect(parseMcpOAuthLink("nestra://mcp-oauth?state=desktop-1&code=abc")).toEqual({
      state: "desktop-1",
      code: "abc",
    });
    expect(parseMcpOAuthLink("nestra://mcp-oauth/?state=desktop-1&code=abc")).toEqual({
      state: "desktop-1",
      code: "abc",
    });
    expect(parseMcpOAuthLink("NESTRA://MCP-OAUTH?state=desktop-1&error=access_denied")).toEqual({
      state: "desktop-1",
      code: null,
    });
    expect(
      extractMcpOAuthLinkFromArgv(["Rakazo", "nestra://mcp-oauth?state=desktop-2&code=xyz"]),
    ).toEqual({
      state: "desktop-2",
      code: "xyz",
    });
  });

  it("rejects non-desktop states, duplicate parameters, and malformed links", () => {
    expect(parseMcpOAuthLink("nestra://mcp-oauth?state=mobile-1&code=abc")).toBeNull();
    expect(parseMcpOAuthLink("nestra://mcp-oauth?state=desktop-1&code=a&code=b")).toBeNull();
    expect(parseMcpOAuthLink("nestra://mcp-oauth?state=desktop-1&code=a&error=denied")).toBeNull();
    expect(parseMcpOAuthLink("nestra://mcp-oauth?state=desktop-1")).toBeNull();
    expect(parseMcpOAuthLink("nestra://mcp-oauth?state=desktop-1&code=abc\n")).toBeNull();
  });
});
