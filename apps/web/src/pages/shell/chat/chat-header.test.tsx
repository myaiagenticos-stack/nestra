// @vitest-environment jsdom

import { i18n } from "@lingui/core";
import type { Bot } from "@rakazo/contracts";
import { BOT_COLORS } from "@rakazo/contracts";
import type * as UiWeb from "@rakazo/ui-web";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import { act } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const writeText = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("@rakazo/ui-web", async (importOriginal) => {
  const actual = await importOriginal<typeof UiWeb>();
  const Plain = ({ children }: { children?: ReactNode }) => <>{children}</>;
  return {
    ...actual,
    BotAvatar: () => null,
    Input: (props: Record<string, unknown>) => <input {...props} />,
    GroupAvatar: () => null,
    Button: ({
      variant: _v,
      size: _s,
      ...props
    }: ComponentProps<"button"> & Record<string, unknown>) => <button type="button" {...props} />,
    Dialog: ({ open, children }: { open: boolean; children?: ReactNode }) =>
      open ? <div role="dialog">{children}</div> : null,
    DialogClose: Plain,
    DialogContent: Plain,
    DialogHeader: Plain,
    DialogTitle: Plain,
  };
});
vi.mock("../../../components/IconTooltip", () => ({
  IconTooltip: ({ children }: { children: ReactNode }) => children,
}));

import { spaceQueries } from "../../../lib/query/query";
import { ChatHeader } from "./chat-header";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  writeText.mockClear();
  delete window.rakazoDesktop;
  vi.unstubAllGlobals();
});

function renderHeader({ inGroup = false } = {}) {
  act(() =>
    root.render(
      <MemoryRouter>
        <ChatHeader
          inGroup={inGroup}
          active={
            inGroup ? undefined : ({ id: "bot-1", name: "Helper", color: BOT_COLORS[0] } as Bot)
          }
          activeGroup={undefined}
          activeSnapshot={null}
          panelOpen={false}
          onOpenNavigation={() => undefined}
          onTogglePanel={() => undefined}
        />
      </MemoryRouter>,
    ),
  );
}

const gift = () => container.querySelector<HTMLButtonElement>('[aria-label="Invite a friend"]');

it("clears the macOS traffic lights beside Open navigation on a narrow desktop window", () => {
  window.rakazoDesktop = { platform: "darwin" } as never;
  renderHeader();
  const spacer = container.querySelector<HTMLElement>('[aria-hidden="true"].app-drag');
  expect(spacer?.style.width).toBe("72px");

  delete window.rakazoDesktop;
  renderHeader();
  expect(container.querySelector(".app-drag")).toBeNull();
});

it("shows no referral invite in a local-only build", () => {
  renderHeader();
  expect(gift()).toBeNull();
});

it.each([false, true])(
  "opens the calendar on Back with Meetings already open: %s",
  async (alreadyOpen) => {
    i18n.load("en", {});
    i18n.activate("en");
    const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
    const queries = spaceQueries(null, null);
    const input = { botId: "bot-1" };
    client.setQueryData(queries.meetings.list.queryKey({ input }) as readonly unknown[], {
      enabled: true,
      meetings: [],
    });
    client.setQueryData(queries.meetingCalendar.status.queryKey({ input }) as readonly unknown[], {
      available: true,
    });
    let navigate!: ReturnType<typeof useNavigate>;
    function Chat() {
      navigate = useNavigate();
      return (
        <ChatHeader
          inGroup={false}
          active={{ id: input.botId, name: "Helper", color: BOT_COLORS[0] } as Bot}
          activeGroup={undefined}
          activeSnapshot={null}
          panelOpen={false}
          onOpenNavigation={() => undefined}
          onTogglePanel={() => undefined}
        />
      );
    }
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={["/app/bot-1?meeting-calendar=1", "/app/bot-1"]}>
            <Routes>
              <Route path="/app/:botId" element={<Chat />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    if (alreadyOpen) {
      await act(async () =>
        container.querySelector<HTMLButtonElement>('button[aria-label="Meetings"]')!.click(),
      );
      await act(() => vi.dynamicImportSettled());
      expect(container.querySelector('[role="dialog"] button[aria-expanded="false"]')).toBeTruthy();
    }
    await act(async () => navigate(-1));
    await act(() => vi.dynamicImportSettled());
    expect(container.querySelector('[role="dialog"] button[aria-expanded="true"]')).toBeTruthy();
  },
);
