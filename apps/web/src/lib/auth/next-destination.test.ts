import { expect, it } from "vitest";
import { safeNextDestination } from "./next-destination.js";

it("returns to integration setup, plugin admin, MCP sign-in and invite links only", () => {
  expect(safeNextDestination("/integrations/setup")).toBe("/integrations/setup");
  expect(safeNextDestination("/account-data/export")).toBe("/account-data/export");
  expect(safeNextDestination("/account-data/import")).toBe("/account-data/import");
  expect(safeNextDestination("/account/api-keys")).toBe("/account/api-keys");
  expect(safeNextDestination("/admin/plugins")).toBe("/admin/plugins");
  expect(safeNextDestination("/admin/templates")).toBe("/admin/templates");
  expect(safeNextDestination("/onboarding/model")).toBe("/onboarding/model");
  expect(safeNextDestination("/onboarding/model/../../app")).toBeNull();
  expect(safeNextDestination("/mcp/oauth/callback?code=c&state=s")).toBe(
    "/mcp/oauth/callback?code=c&state=s",
  );
  expect(safeNextDestination("/invite/abc_DEF-123")).toBe("/invite/abc_DEF-123");
  expect(safeNextDestination("/join/0b8f3c1e-7a2d-4e6b-9c1f-2d3e4f5a6b7c")).toBe(
    "/join/0b8f3c1e-7a2d-4e6b-9c1f-2d3e4f5a6b7c",
  );
  expect(safeNextDestination("/join/abc/../../app")).toBeNull();
  expect(safeNextDestination(null)).toBeNull();
  expect(safeNextDestination("/app")).toBeNull();
  expect(safeNextDestination("https://example.com/invite/abc")).toBeNull();
  expect(safeNextDestination("//example.com/invite/abc")).toBeNull();
  expect(safeNextDestination("/invite/abc/../../app")).toBeNull();
  expect(safeNextDestination("/invite/")).toBeNull();
});

it("returns to a Page review or the shared Pages list, including a trailing slash", () => {
  for (const next of ["/review", "/review/", "/review/page-1", "/review/page-1/"])
    expect(safeNextDestination(next)).toBe(next);
  for (const next of ["//review/page-1", "/review//", "/review/../app", "/review/%2fapp"])
    expect(safeNextDestination(next)).toBeNull();
});

it("returns to a page open on its own, in its Space", () => {
  for (const next of [
    "/page/page-1",
    "/page/page-1?space=space_1",
    "/page/page-1/print?space=space_1",
  ])
    expect(safeNextDestination(next)).toBe(next);
  for (const next of ["/page/../app", "/page/page-1?next=//evil.test", "/page/page-1/x"])
    expect(safeNextDestination(next)).toBeNull();
});

it("returns to a team-chat conversation's waiting requests, in its Space", () => {
  expect(safeNextDestination("/app/c/conv-1?space=space_1")).toBe("/app/c/conv-1?space=space_1");
  for (const next of ["/app/c/conv-1?next=//evil.test", "/app/c/../admin"])
    expect(safeNextDestination(next)).toBeNull();
});

it("returns to a bot's chat", () => {
  expect(safeNextDestination("/app/bot_1-A")).toBe("/app/bot_1-A");
  expect(safeNextDestination("/app/bot/../../admin")).toBeNull();
});

it("returns to the admin page", () => {
  expect(safeNextDestination("/admin")).toBe("/admin");
});

it("ignores the old paywall plan link", () => {
  expect(safeNextDestination("/app?plans=pro&interval=month")).toBeNull();
  expect(safeNextDestination("/redeem/SPRING-CODE")).toBeNull();
});
