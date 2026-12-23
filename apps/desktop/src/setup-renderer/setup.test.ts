// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DesktopLocalStackState, DesktopSetup, RakazoSetup } from "@rakazo/contracts";
import type { Deferred } from "@rakazo/core/test-async";
import { deferred } from "@rakazo/core/test-async";
import { afterEach, describe, expect, it, vi } from "vitest";

const DEFAULT_LOCAL_URL = "http://127.0.0.1:6130";
const ENGLISH: RakazoSetup["locale"] = { lang: "en", dir: "ltr", messages: {} };

const srcDir = path.dirname(fileURLToPath(import.meta.url));
const setupBody = readFileSync(path.join(srcDir, "setup.html"), "utf8").match(
  /<body>([\s\S]*)<\/body>/,
)?.[1];
const setupScript = readFileSync(path.join(srcDir, "setup.js"), "utf8");

function stackState(
  phase: DesktopLocalStackState["phase"],
  message: string | null = null,
): DesktopLocalStackState {
  return { phase, message, output: [], layerBytes: {}, layerTotals: {}, imageTag: "local" };
}

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`setup.html is missing #${id}`);
  return node as T;
}

async function flush(ticks = 40): Promise<void> {
  for (let i = 0; i < ticks; i += 1) await Promise.resolve();
}

interface Harness {
  starts: () => number;
  links: string[];
  saves: DesktopSetup[];
  resolveStackState: (state: DesktopLocalStackState) => void;
  resolveStart: (state: DesktopLocalStackState) => void;
  pushStackState: (state: DesktopLocalStackState) => void;
}

function mount(locale = ENGLISH, platform = "linux"): Harness {
  document.body.innerHTML = setupBody ?? "";
  const stackStateCalls: Array<Deferred<DesktopLocalStackState>> = [];
  const startCalls: Array<Deferred<DesktopLocalStackState>> = [];
  const pushListeners: Array<(state: DesktopLocalStackState) => void> = [];
  const saves: DesktopSetup[] = [];
  const links: string[] = [];
  let starts = 0;

  const bridge = {
    platform,
    thisComputer: true,
    locale,
    state: () => Promise.resolve({ defaultLocalUrl: DEFAULT_LOCAL_URL, saved: null }),
    save: (setup: DesktopSetup) => {
      saves.push(setup);
      return Promise.resolve({ ok: true });
    },
    quit: () => Promise.resolve(),
    openLink: (link: string) => {
      links.push(link);
      return Promise.resolve();
    },
    stack: {
      state: () => {
        const call = deferred<DesktopLocalStackState>();
        stackStateCalls.push(call);
        return call.promise;
      },
      start: () => {
        starts += 1;
        const call = deferred<DesktopLocalStackState>();
        startCalls.push(call);
        return call.promise;
      },
      onChange: (listener: (state: DesktopLocalStackState) => void) => {
        pushListeners.push(listener);
      },
    },
  } as unknown as RakazoSetup;
  (window as { rakazoSetup?: RakazoSetup }).rakazoSetup = bridge;
  new Function(setupScript)();

  return {
    starts: () => starts,
    links,
    saves,
    resolveStackState: (state) => stackStateCalls.shift()?.resolve(state),
    resolveStart: (state) => startCalls.shift()?.resolve(state),
    pushStackState: (state) => {
      for (const listener of pushListeners) listener(state);
    },
  };
}

function submitForm(): void {
  element<HTMLFormElement>("setup").dispatchEvent(
    new Event("submit", { bubbles: true, cancelable: true }),
  );
}

describe("setup (NESTRA local-only)", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
    delete (window as { rakazoSetup?: RakazoSetup }).rakazoSetup;
  });

  it("shows only the local panel: no cloud/existing modes, no server address field", async () => {
    mount();
    await flush();
    expect(document.querySelector('input[name="mode"]')).toBeNull();
    expect(document.getElementById("server-url")).toBeNull();
    expect(document.getElementById("check")).toBeNull();
    expect(document.body.textContent).toContain("Welcome to NESTRA");
    expect(document.body.textContent).toContain("Your bots. Your machine. No cloud. No login.");
    expect(document.body.textContent).not.toContain("Rakazo Cloud");
    expect(document.body.textContent).not.toContain("Existing instance");
  });

  it("auto-starts the local stack and saves the local setup when ready", async () => {
    const ui = mount();
    await flush();
    ui.resolveStackState(stackState("idle"));
    await flush();
    expect(ui.starts()).toBe(1);
    ui.resolveStart(stackState("pulling"));
    await flush();
    expect(element("stack-phase").textContent).toBe(
      "Building NESTRA on this computer (first run can take a while)…",
    );
    ui.resolveStackState(stackState("pulling"));
    await flush();
    ui.pushStackState(stackState("ready"));
    await flush();
    ui.resolveStackState(stackState("ready"));
    await flush();
    expect(element("stack-phase").textContent).toBe("NESTRA is ready.");
    expect(ui.saves).toEqual([{ mode: "new", serverUrl: DEFAULT_LOCAL_URL }]);
  });

  it("offers the Docker download and keeps looking when Docker is missing", async () => {
    const ui = mount();
    await flush();
    ui.resolveStackState(stackState("idle"));
    await flush();
    const missing = stackState("docker-missing", "NESTRA needs Docker to run on this computer.");
    ui.resolveStart(missing);
    await flush();
    ui.resolveStackState(missing);
    await flush();
    expect(element("stack-phase").textContent).toContain("needs Docker");
    expect(element<HTMLButtonElement>("continue").textContent).toBe("Install Docker");
    submitForm();
    await flush();
    expect(ui.links).toEqual(["docker-download"]);
    expect(ui.saves).toEqual([]);
  });

  it("retries after a failed start", async () => {
    const ui = mount();
    await flush();
    ui.resolveStackState(stackState("idle"));
    await flush();
    const failed = stackState("failed", "Building NESTRA on this computer failed.");
    ui.resolveStart(failed);
    await flush();
    ui.resolveStackState(failed);
    await flush();
    expect(element<HTMLButtonElement>("continue").textContent).toBe("Retry");
    submitForm();
    await flush();
    expect(ui.starts()).toBe(2);
    ui.resolveStart(stackState("ready"));
    await flush();
    ui.resolveStackState(stackState("ready"));
    await flush();
    expect(ui.saves).toEqual([{ mode: "new", serverUrl: DEFAULT_LOCAL_URL }]);
  });
});
