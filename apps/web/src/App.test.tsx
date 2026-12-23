// @vitest-environment jsdom
import { flush } from "@rakazo/core/test-async";
import type { ReactNode } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { expect, it, vi } from "vitest";

interface SessionState {
  isPending: boolean;
  data: { user: { id: string } } | null;
  error: { status: number } | null;
}

const signedIn: SessionState = { isPending: false, data: { user: { id: "user-1" } }, error: null };
const capability = vi.hoisted(() => ({
  enabled: false,
  boardLoaded: vi.fn(),
  screen: vi.fn(async () => ({ ok: true })),
  session: null as SessionState | null,
  refetch: vi.fn(async () => {}),
  requestLocalOwnerSession: vi.fn(async () => false),
  syncCallIdentity: vi.fn(),
}));
vi.mock("./lib/bootstrap", () => ({
  getLabs: () => (capability.enabled ? ["board"] : []),
  subscribeLabs: () => () => {},
}));
vi.mock("./lib/auth/auth", () => ({
  authClient: {
    useSession: () => ({ ...(capability.session ?? signedIn), refetch: capability.refetch }),
  },
}));
vi.mock("./lib/auth/local-owner", () => ({
  requestLocalOwnerSession: capability.requestLocalOwnerSession,
}));
vi.mock("./lib/calls/call-session", () => ({ syncCallIdentity: capability.syncCallIdentity }));
vi.mock("./lib/preferences/remote-images-preference", () => ({
  remoteImagesPreference: { use: () => false },
}));
vi.mock("./lib/platform/performance", () => ({ markOnce: () => {}, markAfterPaint: () => {} }));
vi.mock("./lib/query/rpc", () => ({
  rpc: { analytics: { screen: capability.screen } },
  selectedSpaceId: () => null,
}));
vi.mock("./pages/Shell", () => ({ ShellPage: () => <div>Shell</div> }));
vi.mock("./components/call/CallLayout", async () => {
  const { Outlet } = await import("react-router-dom");
  return { CallLayout: () => <Outlet /> };
});
vi.mock("./components/messages/markdown-link-prompt", () => ({
  MarkdownLinkPrompt: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("./pages/space/Board", () => {
  capability.boardLoaded();
  return { BoardPage: () => <div>Board page</div> };
});
vi.mock("./pages/integrations/IntegrationSetup", () => ({ IntegrationSetupPage: () => null }));
vi.mock("./pages/integrations/McpOAuthCallback", () => ({
  McpOAuthCallbackPage: () => <div>MCP callback</div>,
}));

vi.mock("./pages/PageAppPage", () => ({
  default: ({ printOnly }: { printOnly: boolean }) => (printOnly ? "Print view" : "Page view"),
}));

import { App } from "./App";

it.each([
  signedIn,
  { isPending: true, data: null, error: null },
  { isPending: false, data: null, error: null },
])(
  "closes the integration callback without loading the app or requiring a web session (%j)",
  async (session) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const close = vi.spyOn(window, "close").mockImplementation(() => {});
    window.history.replaceState(null, "", "/integrations/callback?status=success");
    capability.session = session;
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <MemoryRouter>
            <App />
          </MemoryRouter>,
        ),
      );
      expect(close).toHaveBeenCalledOnce();
      expect(container.textContent).toBe("You can close this window.");
      expect(container.querySelector("[data-rakazo-app-state]")).toBeNull();
    } finally {
      await act(async () => root.unmount());
      close.mockRestore();
      capability.session = null;
      window.history.replaceState(null, "", "/");
      vi.unstubAllGlobals();
    }
  },
);

it("loads the board chunk only after bootstrap enables the route", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const render = () => (
    <MemoryRouter initialEntries={["/app/board"]}>
      <App />
    </MemoryRouter>
  );
  try {
    await act(async () => root.render(render()));
    expect(container.textContent).toBe("Shell");
    expect(capability.screen).toHaveBeenCalledExactlyOnceWith({ screen: "board", surface: "web" });
    expect(capability.boardLoaded).not.toHaveBeenCalled();
    capability.enabled = true;
    await act(async () => {
      root.render(render());
      await flush();
    });
    expect(capability.boardLoaded).toHaveBeenCalledOnce();
    expect(container.textContent).toBe("Board page");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each([
  ["hands a mobile sign-in back to the app", "mobile-session-1", "MCP callback"],
  [
    "bootstraps the local owner for a browser sign-in, never a login form",
    "session-1",
    "Local stack not ready",
  ],
])("on the MCP OAuth callback, %s", async (_name, state, text) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  capability.session = { isPending: false, data: null, error: null };
  capability.requestLocalOwnerSession.mockResolvedValue(false);
  try {
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={[`/mcp/oauth/callback?code=code-1&state=${state}`]}>
          <App />
        </MemoryRouter>,
      ),
    );
    await vi.waitFor(() => expect(container.textContent).toContain(text));
  } finally {
    capability.session = null;
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each([
  ["/", "/app"],
  ["/sign-in", "/app"],
  ["/sign-up/email", "/app"],
  ["/forgot-password", "/app"],
  ["/redeem/example", "/app"],
  ["/?next=%2Fintegrations%2Fsetup", "/integrations/setup"],
  ["/app?plans=pro&interval=month", "/app"],
])("bootstraps the local owner on a first visit to %s, landing on %s", async (entry, target) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  capability.session = { isPending: false, data: null, error: null };
  capability.requestLocalOwnerSession.mockClear().mockResolvedValue(true);
  capability.refetch.mockClear().mockImplementation(async () => {
    capability.session = signedIn;
  });
  const container = document.createElement("div");
  const root = createRoot(container);
  function CurrentUrl() {
    const { pathname, search } = useLocation();
    return <output>{pathname + search}</output>;
  }
  const render = () =>
    root.render(
      <MemoryRouter initialEntries={[entry]}>
        <CurrentUrl />
        <App />
      </MemoryRouter>,
    );
  try {
    await act(async () => render());
    // The session refetch landed the owner; rerender reads it, as Better Auth would publish it.
    await act(async () => render());
    expect(capability.requestLocalOwnerSession).toHaveBeenCalledOnce();
    expect(capability.refetch).toHaveBeenCalledOnce();
    expect(container.querySelector("output")?.textContent).toBe(target);
  } finally {
    await act(async () => root.unmount());
    capability.session = null;
    capability.refetch.mockReset().mockResolvedValue(undefined);
    capability.requestLocalOwnerSession.mockReset().mockResolvedValue(false);
    vi.unstubAllGlobals();
  }
});

it("shows the local-stack error with one retry at a time, never a login form", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  capability.session = { isPending: false, data: null, error: null };
  capability.requestLocalOwnerSession.mockClear().mockResolvedValue(false);
  try {
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={["/app"]}>
          <App />
        </MemoryRouter>,
      ),
    );
    await vi.waitFor(() =>
      expect(container.textContent).toContain("Local stack not ready"),
    );
    expect(container.textContent).not.toContain("Sign in");
    expect(capability.requestLocalOwnerSession).toHaveBeenCalledOnce();

    capability.requestLocalOwnerSession.mockResolvedValue(true);
    capability.refetch.mockImplementation(async () => {
      capability.session = signedIn;
    });
    const retry = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Retry",
    )!;
    await act(async () => retry.click());
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={["/app"]}>
          <App />
        </MemoryRouter>,
      ),
    );
    expect(container.textContent).toBe("Shell");
    expect(capability.requestLocalOwnerSession).toHaveBeenCalledTimes(2);
  } finally {
    capability.session = null;
    capability.refetch.mockReset().mockResolvedValue(undefined);
    capability.requestLocalOwnerSession.mockReset().mockResolvedValue(false);
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each(["throw", "reject"])(
  "keeps screen reporting failures out of the app error boundary (%s)",
  async (mode) => {
    if (mode === "throw")
      capability.screen.mockImplementationOnce(() => {
        throw new Error("analytics unavailable");
      });
    else capability.screen.mockRejectedValueOnce(new Error("analytics unavailable"));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <MemoryRouter initialEntries={["/app"]}>
            <App />
          </MemoryRouter>,
        ),
      );
      expect(container.textContent).toBe("Shell");
    } finally {
      await act(async () => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

it("tells the call session who is signed in, without counting an unreachable lookup", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const render = async (session: SessionState) => {
    capability.session = session;
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={["/app"]}>
          <App />
        </MemoryRouter>,
      ),
    );
  };
  try {
    capability.syncCallIdentity.mockClear();
    await render(signedIn);
    expect(capability.syncCallIdentity).toHaveBeenLastCalledWith("user-1");
    await render({ isPending: false, data: null, error: { status: 503 } });
    expect(capability.syncCallIdentity).not.toHaveBeenCalledWith(null);
    await render({ isPending: false, data: { user: { id: "user-2" } }, error: null });
    expect(capability.syncCallIdentity).toHaveBeenLastCalledWith("user-2");
    await render({ isPending: false, data: null, error: null });
    expect(capability.syncCallIdentity).toHaveBeenLastCalledWith(null);
  } finally {
    capability.session = null;
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each([
  ["/page/sample/print/", "Print view"],
  ["/page/sample/PRINT", "Print view"],
  ["/page/print", "Page view"],
  ["/page/email", "Page view"],
  ["/page/sample/print/email/", "Print view"],
])("uses the matched page view for %s", async (entry, expected) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={[entry]}>
          <App />
        </MemoryRouter>,
      ),
    );
    await vi.waitFor(() => expect(container.textContent).toBe(expected));
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
