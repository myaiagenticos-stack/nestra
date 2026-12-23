import { EventEmitter } from "node:events";
import { deferred } from "@rakazo/core/test-async";
import { BrowserWindow } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { desktop } from "../desktop-state.js";
import type { IpcCaller } from "../ipc/ipc.js";
import { selectServerWindow } from "../windows/server-windows.js";
import { readSavedSetup, writeSetup } from "./setup-store.js";
import {
  isSetupSaveInProgress,
  leftBehindStopSettled,
  registerSetupIpc,
  serverWindowClosed,
  showSetupWindow,
} from "./setup-window.js";

type Listener = (event: IpcCaller, ...args: unknown[]) => unknown;
const mocks = vi.hoisted(() => ({ invoke: new Map<string, Listener>() }));
vi.mock("electron", () => ({
  ipcMain: {
    handle: (channel: string, listener: Listener) => mocks.invoke.set(channel, listener),
    on: vi.fn(),
  },
  app: { quit: vi.fn(), isPackaged: true },
  BrowserWindow: vi.fn(),
  screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1200, height: 800 } }) },
  shell: { openExternal: vi.fn() },
}));
vi.mock("../system/monitoring.js", () => ({ reportDesktopError: vi.fn() }));
vi.mock("./setup-store.js", () => ({
  clearSetup: vi.fn(async () => undefined),
  readSavedSetup: vi.fn(async () => ({ setup: null })),
  writeSetup: vi.fn(async () => undefined),
}));

const SERVER = "http://127.0.0.1:45173";
const FAILURE = "Could not open NESTRA. The server page did not become ready.";

function fakeWindow() {
  const frame = {};
  const webContents = Object.assign(new EventEmitter(), {
    mainFrame: frame,
    isCrashed: () => false,
  });
  return {
    isDestroyed: () => false,
    isFocused: () => false,
    reload: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    hide: vi.fn(),
    webContents,
    event: { sender: webContents, senderFrame: frame } as unknown as IpcCaller,
  };
}

let page: ReturnType<typeof fakeWindow>;
let opening: ReturnType<typeof deferred<boolean>>;
const settleLocalStack = vi.fn<() => Promise<void>>();
const applyPendingLinks = vi.fn();
const commitServerSession = vi.fn();
const stopStackLeftBehind = vi.fn();
const recoverFromCrashedSave = vi.fn<() => Promise<string>>();

beforeEach(() => {
  page = fakeWindow();
  opening = deferred<boolean>();
  settleLocalStack.mockReset().mockResolvedValue(undefined);
  applyPendingLinks.mockReset();
  stopStackLeftBehind.mockReset();
  commitServerSession.mockReset();
  recoverFromCrashedSave.mockReset();
  desktop.setupWindow = page as unknown as BrowserWindow;
  desktop.mainWindow = null;
  desktop.setupError = null;
  desktop.currentSetup = null;
  desktop.currentTargetUrl = null;
  desktop.localStack = {
    webUrl: () => SERVER,
    matchesDesiredStack: async () => true,
    servesAddress: vi.fn(async () => false),
    state: vi.fn(),
    managedStackRunning: () => false,
    start: vi.fn(async () => ({ phase: "ready" })),
    stop: vi.fn(),
    abort: vi.fn(),
  } as unknown as typeof desktop.localStack;
  registerSetupIpc({
    userDataDir: "unused",
    appOpener: { busy: () => false, pending: () => null, open: () => opening.promise },
    probeServer: async () => ({ ok: true }),
    reconcileServerWindows: selectServerWindow,
    syncHostComputerAccess: vi.fn(),
    commitPendingAppSwitch: vi.fn(),
    commitServerSession,
    abandonPendingAppSwitch: vi.fn(),
    recoverFromCrashedSave,
    stopStackLeftBehind,
    settleLocalStack,
    applyPendingLinks,
  } as unknown as Parameters<typeof registerSetupIpc>[0]);
});
afterEach(() => {
  desktop.setupWindow = null;
  desktop.setupError = null;
  desktop.mainWindow = null;
  desktop.currentTargetUrl = null;
});

it("rejects a Cloud/existing save payload instead of opening it", async () => {
  const save = mocks.invoke.get("desktop.setup.save")?.(page.event, {
    mode: "existing",
    serverUrl: "http://127.0.0.1:45173",
  });
  await expect(save).resolves.toMatchObject({ ok: false });
  expect(writeSetup).not.toHaveBeenCalled();
});

it("leaves a local start alone when an unrelated remote window closes", () => {
  const previous = desktop.localStack;
  desktop.localStack = { ...previous, webUrl: () => "http://localhost:5173" };
  try {
    serverWindowClosed("existing", "https://remote.example");
    expect(stopStackLeftBehind).not.toHaveBeenCalled();
    serverWindowClosed("existing", "http://127.0.0.1:5173");
    expect(stopStackLeftBehind).toHaveBeenCalledOnce();
  } finally {
    desktop.localStack = previous;
  }
});

it("checks the selected stack before saving a local connection", async () => {
  const previousStack = desktop.localStack;
  const selected = deferred<void>();
  const serverUrl = "http://127.0.0.1:47000";
  const matchesDesiredStack = vi.fn().mockResolvedValue(false);
  settleLocalStack.mockImplementationOnce(async () => {
    await selected.promise;
    desktop.localStack = {
      webUrl: () => serverUrl,
      matchesDesiredStack,
      servesAddress: vi.fn(),
      state: vi.fn(),
      managedStackRunning: () => false,
      start: vi.fn(),
      stop: vi.fn(),
      abort: vi.fn(),
    };
  });

  try {
    const save = mocks.invoke.get("desktop.setup.save")?.(page.event, { mode: "new", serverUrl });
    expect(settleLocalStack).toHaveBeenCalledOnce();
    expect(matchesDesiredStack).not.toHaveBeenCalled();
    selected.resolve();
    await expect(save).resolves.toMatchObject({ ok: false });
    expect(matchesDesiredStack).toHaveBeenCalledOnce();
    expect(desktop.localStack.start).not.toHaveBeenCalled();
    expect(matchesDesiredStack).toHaveBeenCalledOnce();
  } finally {
    desktop.localStack = previousStack;
  }
});

describe("showSetupWindow", () => {
  it("reloads the open setup page to show a launch failure", () => {
    showSetupWindow("Could not reach the server.");
    expect(page.reload).toHaveBeenCalledOnce();
    expect(desktop.setupError).toBe("Could not reach the server.");
  });

  it("keeps the page and answers its pending save when the server fails to open", async () => {
    const save = mocks.invoke.get("desktop.setup.save")?.(page.event, {
      mode: "new",
      serverUrl: SERVER,
    });
    // The opener reports the failure through the setup window while the save waits.
    showSetupWindow(FAILURE);
    opening.resolve(false);

    await expect(save).resolves.toEqual({ ok: false, error: FAILURE });
    expect(page.reload).not.toHaveBeenCalled();
    expect(desktop.setupError).toBeNull();
  });

  it("reloads again once the save has finished", async () => {
    const save = mocks.invoke.get("desktop.setup.save")?.(page.event, {
      mode: "new",
      serverUrl: SERVER,
    });
    opening.resolve(false);
    await save;
    expect(applyPendingLinks).toHaveBeenCalledOnce();
    showSetupWindow("Could not reach the server.");
    expect(page.reload).toHaveBeenCalledOnce();
  });
});

describe("app readiness after setup", () => {
  function openSetup({ crashOnClose = false, owner = null as BrowserWindow | null } = {}) {
    let closed: (() => void) | undefined;
    let crashed = false;
    desktop.mainWindow =
      owner ??
      ({
        ...fakeWindow(),
        webContents: { once: vi.fn(), removeListener: vi.fn(), isCrashed: () => crashed },
      } as unknown as BrowserWindow);
    desktop.currentTargetUrl = SERVER;
    desktop.setupWindow = null;
    const setup = Object.assign(fakeWindow(), {
      once: (_event: "closed", listener: () => void) => {
        closed = listener;
      },
      destroy: () => {
        closed?.();
        crashed = crashOnClose;
      },
      loadFile: vi.fn().mockResolvedValue(undefined),
    });
    Object.assign(setup.webContents, { setWindowOpenHandler: vi.fn() });
    vi.mocked(BrowserWindow).mockImplementationOnce(function mockWindow() {
      return setup as unknown as BrowserWindow;
    });
    showSetupWindow();
    return {
      setup,
      close: setup.destroy,
      save: () =>
        mocks.invoke.get("desktop.setup.save")?.(setup.event, {
          mode: "new",
          serverUrl: SERVER,
        }),
    };
  }

  it("resumes a local start only when setup reopens from the window that started it", async () => {
    const previous = desktop.localStack;
    const running = deferred<ReturnType<typeof previous.state>>();
    desktop.localStack = {
      ...previous,
      start: () => running.promise,
      state: vi.fn(),
      webUrl: () => "http://localhost:5173",
    };
    const saved = { mode: "new", serverUrl: SERVER } as const;
    desktop.currentSetup = saved;
    try {
      const first = openSetup();
      const owner = desktop.mainWindow;
      await mocks.invoke.get("desktop.setup.stack.start")?.(first.setup.event);
      first.close();
      const other = openSetup();
      expect(await mocks.invoke.get("desktop.setup.state")?.(other.setup.event)).toMatchObject({
        saved,
      });
      other.close();
      const reopened = openSetup({ owner });
      expect(await mocks.invoke.get("desktop.setup.state")?.(reopened.setup.event)).toMatchObject({
        saved: null,
      });
    } finally {
      running.resolve(desktop.localStack.state());
      desktop.localStack = previous;
    }
  });

  it("loads the opening server's settings even if focus changes before setup reads them", async () => {
    const previous = desktop.localStack;
    desktop.localStack = { ...previous, webUrl: () => "http://localhost:5173" };
    try {
      const saved = { mode: "new", serverUrl: SERVER } as const;
      desktop.currentSetup = saved;
      const { setup } = openSetup();
      desktop.currentSetup = { mode: "new", serverUrl: "http://127.0.0.1:45174" };
      expect(await mocks.invoke.get("desktop.setup.state")?.(setup.event)).toMatchObject({ saved });
    } finally {
      desktop.localStack = previous;
    }
  });

  it("notifies after saving the server and closing setup", async () => {
    const { save } = openSetup();
    const result = save();
    expect(isSetupSaveInProgress()).toBe(true);
    opening.resolve(true);
    await expect(result).resolves.toEqual({ ok: true });
    expect(applyPendingLinks).toHaveBeenCalledOnce();
    expect(commitServerSession).toHaveBeenCalledWith(desktop.mainWindow);
    expect(desktop.setupWindow).toBeNull();
    expect(isSetupSaveInProgress()).toBe(false);
  });

  it("waits for the left-behind decision before starting the stack again", async () => {
    const deciding = deferred<void>();
    stopStackLeftBehind.mockReturnValue({ decided: deciding.promise, settled: deciding.promise });
    const result = openSetup().save();
    opening.resolve(true);
    await expect(result).resolves.toEqual({ ok: true });

    const previousStack = desktop.localStack;
    const start = vi.fn();
    desktop.localStack = { ...previousStack, start, state: vi.fn() };
    try {
      desktop.setupWindow = page as unknown as BrowserWindow;
      const starting = mocks.invoke.get("desktop.setup.stack.start")?.(page.event);
      expect(start).not.toHaveBeenCalled();
      deciding.resolve();
      await starting;
      expect(start).toHaveBeenCalledOnce();
    } finally {
      deciding.resolve();
      await leftBehindStopSettled();
      desktop.localStack = previousStack;
    }
  });

  it("waits for the stack stop a save registers", async () => {
    const stopped = deferred<void>();
    stopStackLeftBehind.mockReturnValue({ decided: Promise.resolve(), settled: stopped.promise });
    const saving = openSetup().save();
    opening.resolve(true);
    await expect(saving).resolves.toEqual({ ok: true });
    let quitReady = false;
    const quitting = leftBehindStopSettled()?.then(() => {
      quitReady = true;
    });
    expect(quitting).toBeDefined();
    expect(quitReady).toBe(false);
    stopped.resolve();
    await quitting;
    expect(quitReady).toBe(true);
  });

  it("waits for a failed save before notifying when setup closed during the save", async () => {
    const { save, close } = openSetup();
    const result = save();
    close();
    expect(applyPendingLinks).not.toHaveBeenCalled();

    opening.resolve(false);
    await expect(result).resolves.toMatchObject({ ok: false });
    expect(applyPendingLinks).toHaveBeenCalledOnce();
  });

  it("restores the disk selection when the pending window closes during the write", async () => {
    const { save } = openSetup();
    const startup = { mode: "new", serverUrl: "http://127.0.0.1:45175" } as const;
    const focused = { mode: "new", serverUrl: "http://127.0.0.1:45176" } as const;
    desktop.currentSetup = focused;
    vi.mocked(readSavedSetup).mockResolvedValueOnce({ setup: startup });
    vi.mocked(writeSetup).mockImplementationOnce(async () => {
      desktop.mainWindow!.isDestroyed = () => true;
      desktop.mainWindow = null;
    });
    const result = save();
    opening.resolve(true);
    await expect(result).resolves.toMatchObject({ ok: false });
    expect(commitServerSession).not.toHaveBeenCalled();
    expect(writeSetup).toHaveBeenLastCalledWith("unused", startup);
  });

  it("keeps the session uncommitted when a renderer crash reopens setup", async () => {
    const { setup, save } = openSetup({ crashOnClose: true });
    recoverFromCrashedSave.mockImplementation(async () => {
      desktop.setupWindow = setup as unknown as BrowserWindow;
      return "Renderer stopped.";
    });
    const result = save();
    opening.resolve(true);
    await expect(result).resolves.toMatchObject({ ok: false });
    expect(commitServerSession).not.toHaveBeenCalled();
    expect(applyPendingLinks).toHaveBeenCalledOnce();
  });
});
