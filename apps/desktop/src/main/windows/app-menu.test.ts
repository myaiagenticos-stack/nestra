import { deferred, flush } from "@rakazo/core/test-async";
import type { BrowserWindow, MenuItemConstructorOptions } from "electron";
import { afterEach, describe, expect, it, vi } from "vitest";
import { desktop } from "../desktop-state.js";
import { destroySetupWindow } from "../setup/setup-window.js";
import { applicationMenuInstaller, followUpdateState, installUpdate } from "./app-menu.js";

const mocks = vi.hoisted(() => ({
  template: [] as MenuItemConstructorOptions[],
  showMessageBox: vi.fn(),
  leftBehindStopSettled: vi.fn<() => Promise<unknown> | null>(),
}));
vi.mock("electron", () => ({
  app: { name: "NESTRA", getPath: () => "unused" },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: { showMessageBox: mocks.showMessageBox },
  Menu: {
    buildFromTemplate: (template: MenuItemConstructorOptions[]) => {
      mocks.template = template;
      return {};
    },
    setApplicationMenu: () => {},
  },
}));
vi.mock("../i18n.js", () => ({ t: (text: string) => text, desktopLocale: () => "en" }));
vi.mock("../setup/setup-window.js", () => ({
  leftBehindStopSettled: mocks.leftBehindStopSettled,
  destroySetupWindow: vi.fn(),
  showSetupWindow: vi.fn(),
}));
vi.mock("../this-computer/stop-local-stack.js", () => ({
  quitAndStopBotsItem: () => ({ visible: false }),
}));
vi.mock("../updates/auto-update.js", () => ({ updaterSupport: () => ({ supported: true }) }));

function item(label: string, items = mocks.template): MenuItemConstructorOptions | undefined {
  for (const entry of items) {
    if (entry.label === label) return entry;
    const found = Array.isArray(entry.submenu) ? item(label, entry.submenu) : undefined;
    if (found) return found;
  }
  return undefined;
}

function windowStub(options: { visible?: boolean; minimized?: boolean } = {}) {
  const { visible = false, minimized = false } = options;
  return {
    isDestroyed: () => false,
    isVisible: () => visible,
    isMinimized: () => minimized,
    show: vi.fn(),
    focus: vi.fn(),
    webContents: { send: vi.fn() },
  };
}

afterEach(() => {
  desktop.currentSetup = null;
  desktop.currentTargetUrl = null;
  desktop.mainWindow = null;
  desktop.setupWindow = null;
  desktop.desktopUpdater = undefined as never;
  desktop.quitting = false;
  mocks.leftBehindStopSettled.mockReset();
  mocks.showMessageBox.mockReset();
});

describe("the app menu (local-only)", () => {
  it("offers Point and Ask once the app has a target and setup is closed", () => {
    desktop.localStack = { managedStackRunning: () => false } as typeof desktop.localStack;
    const activatePointAsk = vi.fn();
    const rebuild = applicationMenuInstaller({
      activatePointAsk,
      revokeLocalComputerAccess: async () => {},
      updaterEnvironment: {} as never,
    });
    desktop.currentTargetUrl = "http://127.0.0.1:45173";
    desktop.setupWindow = windowStub() as unknown as BrowserWindow;
    rebuild();
    expect(item("Point and Ask")?.enabled).toBe(false);
    desktop.setupWindow = null;
    rebuild();
    expect(item("Point and Ask")?.enabled).toBe(true);
    item("Point and Ask")!.click!(undefined as never, undefined, {} as never);
    expect(activatePointAsk).toHaveBeenCalledOnce();
  });

  it("has no server-switching entries", () => {
    desktop.localStack = { managedStackRunning: () => false } as typeof desktop.localStack;
    desktop.currentSetup = { mode: "new", serverUrl: "http://127.0.0.1:45173" };
    applicationMenuInstaller({
      activatePointAsk: vi.fn(),
      revokeLocalComputerAccess: async () => {},
      updaterEnvironment: {} as never,
    })();
    expect(item("Switch Server")).toBeUndefined();
    expect(item("Change Rakazo Server…")).toBeUndefined();
    expect(item("Add Server…")).toBeUndefined();
    expect(item("Open Server in New Window")).toBeUndefined();
  });
});

describe("the Settings menu item", () => {
  function choose(win: ReturnType<typeof windowStub>) {
    desktop.mainWindow = win as unknown as BrowserWindow;
    desktop.localStack = { managedStackRunning: () => false } as typeof desktop.localStack;
    applicationMenuInstaller({
      activatePointAsk: vi.fn(),
      revokeLocalComputerAccess: async () => {},
      updaterEnvironment: {} as never,
    })();
    item("Settings…")!.click!(undefined as never, undefined, {} as never);
  }

  it("brings a closed app window back before opening Settings in it", () => {
    const win = windowStub();
    choose(win);
    expect(win.show).toHaveBeenCalledOnce();
    expect(win.webContents.send).toHaveBeenCalledWith("desktop.settings.open");
  });

  it("leaves the app window behind an open setup window", () => {
    desktop.setupWindow = { isDestroyed: () => false } as unknown as BrowserWindow;
    const win = windowStub();
    choose(win);
    expect(win.show).not.toHaveBeenCalled();
  });
});

describe("the Check for Updates menu item", () => {
  const idleState = {
    phase: "idle" as const,
    currentVersion: "0.16.0",
    availableVersion: null,
    percent: null,
    message: null,
  };

  async function checkForUpdates() {
    desktop.localStack = { managedStackRunning: () => false } as typeof desktop.localStack;
    desktop.desktopUpdater = {
      state: () => idleState,
      check: vi.fn(async () => idleState),
    } as unknown as typeof desktop.desktopUpdater;
    mocks.showMessageBox.mockResolvedValue({ response: 0, checkboxChecked: false });
    applicationMenuInstaller({
      activatePointAsk: vi.fn(),
      revokeLocalComputerAccess: async () => {},
      updaterEnvironment: {} as never,
    })();
    item("Check for Updates…")!.click!(undefined as never, undefined, {} as never);
    await vi.waitFor(() => expect(mocks.showMessageBox).toHaveBeenCalledOnce());
    // Let runMenuUpdateCheck clear its in-flight guard before the next test.
    await flush();
  }

  it("shows a standalone alert when the app window is hidden after closing on macOS", async () => {
    desktop.mainWindow = windowStub({ visible: false }) as unknown as BrowserWindow;
    await checkForUpdates();
    expect(mocks.showMessageBox).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: "NESTRA is up to date." }),
    );
  });

  it("attaches the alert to an open setup window instead of the hidden app window", async () => {
    const setup = windowStub({ visible: true }) as unknown as BrowserWindow;
    desktop.setupWindow = setup;
    desktop.mainWindow = windowStub({ visible: false }) as unknown as BrowserWindow;
    await checkForUpdates();
    expect(mocks.showMessageBox).toHaveBeenCalledExactlyOnceWith(
      setup,
      expect.objectContaining({ message: "NESTRA is up to date." }),
    );
  });

  it("shows a standalone alert when the app window is minimized", async () => {
    desktop.mainWindow = windowStub({
      visible: true,
      minimized: true,
    }) as unknown as BrowserWindow;
    await checkForUpdates();
    expect(mocks.showMessageBox).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: "NESTRA is up to date." }),
    );
  });

  it("attaches the alert to the visible app window", async () => {
    const main = windowStub({ visible: true }) as unknown as BrowserWindow;
    desktop.mainWindow = main;
    await checkForUpdates();
    expect(mocks.showMessageBox).toHaveBeenCalledExactlyOnceWith(
      main,
      expect.objectContaining({ message: "NESTRA is up to date." }),
    );
  });
});

it("waits for a pending stack stop before installing an update", async () => {
  const stopped = deferred<void>();
  const ready = {
    phase: "ready",
    currentVersion: "0.16.0",
    availableVersion: "0.17.0",
    percent: null,
    message: null,
  } as const;
  const install = vi.fn(async () => ({ ...ready, phase: "installing" as const }));
  desktop.desktopUpdater = {
    state: () => ready,
    installedElsewhere: () => false,
    install,
  } as unknown as typeof desktop.desktopUpdater;
  mocks.leftBehindStopSettled.mockReturnValue(stopped.promise);
  const installing = installUpdate();
  expect(install).not.toHaveBeenCalled();
  stopped.resolve();
  await installing;
  expect(install).toHaveBeenCalledOnce();
  expect(desktop.quitting).toBe(true);
});

it("clears the download progress from a window that stops being the app window", () => {
  let publish = (_state: { phase: string; percent: number | null }) => {};
  desktop.desktopUpdater = {
    state: () => ({ phase: "idle" }),
    subscribe: (listener: typeof publish) => {
      publish = listener;
      return () => {};
    },
  } as unknown as typeof desktop.desktopUpdater;
  const progressWindow = () => ({ isDestroyed: () => false, setProgressBar: vi.fn() });
  const first = progressWindow();
  const second = progressWindow();
  followUpdateState(() => {});
  desktop.mainWindow = first as unknown as BrowserWindow;
  publish({ phase: "downloading", percent: 40 });
  desktop.mainWindow = second as unknown as BrowserWindow;
  publish({ phase: "downloading", percent: 60 });
  expect(first.setProgressBar).toHaveBeenLastCalledWith(-1);
  expect(second.setProgressBar).toHaveBeenLastCalledWith(0.6);
  publish({ phase: "installing", percent: 100 });
  expect(second.setProgressBar).toHaveBeenLastCalledWith(2);
});
