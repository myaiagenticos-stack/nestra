import { Trans } from "@lingui/react/macro";
import type { LinkFavicons } from "@rakazo/chat-ui/web";
import { LinkFaviconsContext, RemoteImagesContext } from "@rakazo/chat-ui/web";
import {
  ACCOUNT_EXPORT_PAGE_PATH,
  ACCOUNT_IMPORT_PAGE_PATH,
  API_KEYS_PAGE_PATH,
  BOT_MCP_CONSENT_PATH,
  COMPUTER_SIGN_IN_CALLBACK_PATH,
  mcpOAuthAppReturnUrl,
} from "@rakazo/contracts";
import { analyticsScreen } from "@rakazo/core";
import { Button, Spinner } from "@rakazo/ui-web";
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import { AiDataConsentPrompt } from "./components/call/AiDataConsentPrompt";
import { CallLayout } from "./components/call/CallLayout";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { MarkdownLinkPrompt } from "./components/messages/markdown-link-prompt";
import { PageLoading } from "./components/PageLoading";
import { authClient } from "./lib/auth/auth";
import { requestLocalOwnerSession } from "./lib/auth/local-owner";
import {
  MCP_OAUTH_CALLBACK_PATH,
  safeNextDestination,
  SLACK_INSTALL_CALLBACK_PATH,
} from "./lib/auth/next-destination";
import { sessionGate } from "./lib/auth/session-gate";
import { completeSsoCallback, SSO_CALLBACK_PATH } from "./lib/auth/sso-flow";
import { syncWebLogoAvatarIdentity } from "./lib/bots/logo-avatar-activity";
import { syncCallIdentity } from "./lib/calls/call-session";
import { analyticsSurface } from "./lib/platform/desktop";
import { identifyMonitoringUser } from "./lib/platform/monitoring";
import { markAfterPaint, markOnce } from "./lib/platform/performance";
import { lazyComponent } from "./lib/platform/preload-recovery";
import { remoteImagesPreference } from "./lib/preferences/remote-images-preference";
import { QueryUserProvider, setQueryUser } from "./lib/query/query";
import { rpc } from "./lib/query/rpc";
import { useWorkspaceApps } from "./lib/use-lab";
import { IntegrationCallbackPage } from "./pages/integrations/IntegrationCallback";
import { ShellPage } from "./pages/Shell";
import { AppRailLayout } from "./pages/shell/app-rail";
import { readShellOverlay, shellOverlayAnalyticsScreen } from "./pages/shell/shell-overlay-url";

const IntegrationSetupPage = lazyComponent(() =>
  import("./pages/integrations/IntegrationSetup").then((module) => module.IntegrationSetupPage),
);
const McpOAuthCallbackPage = lazyComponent(() =>
  import("./pages/integrations/McpOAuthCallback").then((module) => module.McpOAuthCallbackPage),
);
const SlackInstallCallbackPage = lazyComponent(() =>
  import("./pages/integrations/SlackInstallCallback").then(
    (module) => module.SlackInstallCallbackPage,
  ),
);
const SharedPagePage = lazyComponent(() =>
  import("./pages/SharedPage").then((module) => module.SharedPagePage),
);
const ComputerSignInCallbackPage = lazyComponent(() =>
  import("./pages/settings/ComputerSignInCallback").then(
    (module) => module.ComputerSignInCallbackPage,
  ),
);
const AccountApiKeysPage = lazyComponent(() =>
  import("./pages/settings/AccountApiKeysPage").then((module) => module.default),
);
const AccountDataPage = lazyComponent(() =>
  import("./pages/settings/AccountDataPage").then((module) => module.default),
);
const PageAppPage = lazyComponent(() =>
  import("./pages/PageAppPage").then((module) => module.default),
);
const ConversationAsksPage = lazyComponent(() =>
  import("./pages/ConversationAsksPage").then((module) => module.default),
);
const PageReviewHost = lazyComponent(() =>
  import("./components/pages/PageReviewHost").then((module) => module.default),
);
const McpConsentPage = lazyComponent(() =>
  import("./pages/auth/McpConsent").then((module) => module.default),
);
const OnboardingPage = lazyComponent(() =>
  import("./pages/onboarding/Onboarding").then((module) => module.OnboardingPage),
);
const NotFoundPage = lazyComponent(() =>
  import("./pages/NotFound").then((module) => module.NotFoundPage),
);
const ArtifactsPage = lazyComponent(() =>
  import("./pages/space/Artifacts").then((module) => module.ArtifactsPage),
);
const BoardPage = lazyComponent(() =>
  import("./pages/space/Board").then((module) => module.BoardPage),
);
const CalendarPage = lazyComponent(() =>
  import("./pages/space/Calendar").then((module) => module.CalendarPage),
);
const CollectionsPage = lazyComponent(() =>
  import("./pages/space/Collections").then((module) => module.CollectionsPage),
);
const MailPage = lazyComponent(() =>
  import("./pages/space/Mail").then((module) => module.MailPage),
);
const AdminDefaultsPage = lazyComponent(() =>
  import("./pages/auth/AdminDefaultsPage").then((module) => module.AdminDefaultsPage),
);
const AdminPage = lazyComponent(() =>
  import("./pages/auth/AdminPage").then((module) => module.AdminPage),
);
const AdminPluginsPage = lazyComponent(() =>
  import("./pages/plugins/AdminPluginsPage").then((module) => module.AdminPluginsPage),
);
const AdminBotTemplatesPage = lazyComponent(() =>
  import("./pages/bot-templates/AdminBotTemplatesPage").then(
    (module) => module.AdminBotTemplatesPage,
  ),
);
const AdminAccessPage = lazyComponent(() =>
  import("./pages/auth/AdminAccessPage").then((module) => module.AdminAccessPage),
);
const NavLinkPage = lazyComponent(() =>
  import("./pages/NavLinkPage").then((module) => module.NavLinkPage),
);
const InvitePage = lazyComponent(() =>
  import("./pages/auth/Invite").then((module) => module.InvitePage),
);
const JoinOrganizationPage = lazyComponent(() =>
  import("./pages/auth/JoinOrganization").then((module) => module.JoinOrganizationPage),
);

function SsoCallbackPage() {
  useEffect(() => {
    completeSsoCallback();
  }, []);
  return null;
}

// Link icons come from our API, which fetches and caches them; the browser never asks the site.
const linkFavicons: LinkFavicons = {
  load: (origin) => rpc.links.favicon({ origin }),
};

/** A page app's own address, whichever of its legacy sign-in steps is showing. */
function pageAppPath(pathname: string): string {
  return pathname.replace(/^(\/page\/[^/]+(?:\/print)?)\/email\/*$/i, "$1");
}

/** Pre-NESTRA auth and paywall addresses: there is no login to send anyone to. */
const LEGACY_AUTH_PATHS = [
  "/sign-in",
  "/sign-in/email",
  "/sign-up",
  "/sign-up/email",
  "/forgot-password",
  "/reset-password",
  "/redeem",
  "/redeem/:code",
];

export function App() {
  const loadRemoteImages = remoteImagesPreference.use();
  return (
    <RemoteImagesContext.Provider value={loadRemoteImages}>
      <LinkFaviconsContext.Provider value={linkFavicons}>
        <ErrorBoundary fallback={<AppFailed />}>
          {window.location.pathname === SSO_CALLBACK_PATH ? (
            <SsoCallbackPage />
          ) : window.location.pathname === "/integrations/callback" ? (
            <IntegrationCallbackPage />
          ) : (
            <SessionApp />
          )}
        </ErrorBoundary>
      </LinkFaviconsContext.Provider>
    </RemoteImagesContext.Provider>
  );
}

function SessionApp() {
  const [searchParams, setSearchParams] = useSearchParams();
  const next = safeNextDestination(searchParams.get("next"));
  const workspaceApps = useWorkspaceApps();
  const mailEnabled = workspaceApps.some((app) => app.id === "mail");
  const calendarEnabled = workspaceApps.some((app) => app.id === "calendar");
  const boardEnabled = workspaceApps.some((app) => app.id === "board");
  const collectionsEnabled = workspaceApps.some((app) => app.id === "collections");
  const session = authClient.useSession();
  const { pathname, search } = useLocation();
  const screen =
    shellOverlayAnalyticsScreen(readShellOverlay(searchParams)) ?? analyticsScreen(pathname);
  const analyticsUserId = session.data?.user.id;
  const lastScreen = useRef<string | undefined>(undefined);
  useEffect(() => {
    // A pending session is not a sign-out; startup already tagged the signed-in user.
    if (session.isPending) return;
    void identifyMonitoringUser(Boolean(analyticsUserId));
  }, [analyticsUserId, session.isPending]);
  useEffect(() => {
    if (!analyticsUserId) {
      lastScreen.current = undefined;
      return;
    }
    if (!screen) return;
    const key = `${analyticsUserId}:${screen}`;
    if (lastScreen.current === key) return;
    lastScreen.current = key;
    void Promise.resolve()
      .then(() => rpc.analytics.screen({ screen, surface: analyticsSurface() }))
      .catch(() => undefined);
  }, [analyticsUserId, screen]);
  const gate = sessionGate(session);
  useLayoutEffect(() => {
    if (gate !== "authenticated" && gate !== "anonymous") return;
    syncWebLogoAvatarIdentity(analyticsUserId ?? null);
    syncCallIdentity(analyticsUserId ?? null);
  }, [gate, analyticsUserId]);
  useEffect(() => {
    if (gate === "authenticated" || gate === "anonymous") setQueryUser(analyticsUserId ?? null);
  }, [gate, analyticsUserId]);

  useLayoutEffect(() => {
    if (session.isPending) return;
    markOnce("rk:renderer:session-committed");
    markAfterPaint("rk:renderer:session-painted");
  }, [session.isPending]);

  // A shared page and a native MCP sign-in return work without the owner
  // session; everything else waits for the local-owner bootstrap below.
  const publicPath =
    pathname.startsWith("/p/") ||
    (pathname === MCP_OAUTH_CALLBACK_PATH &&
      Boolean(mcpOAuthAppReturnUrl(new URLSearchParams(search))));

  // No session means the local stack has not minted the owner session yet
  // (first run, cleared cookies, stack still starting) — never a login form.
  // One bounded attempt per mount, then one per Retry click: no retry loop.
  const [attempt, setAttempt] = useState(0);
  const [failedAttempt, setFailedAttempt] = useState(-1);
  const startedAttempt = useRef(-1);
  const refetchSession = useRef(session.refetch);
  refetchSession.current = session.refetch;
  useEffect(() => {
    if (publicPath || (gate !== "anonymous" && gate !== "unreachable")) return;
    if (startedAttempt.current === attempt) return;
    startedAttempt.current = attempt;
    // No cleanup guard: the session refetch flips the gate through "loading",
    // which would cancel this effect and strand the loading screen.
    void (async () => {
      const minted = await requestLocalOwnerSession();
      if (minted) await refetchSession.current().catch(() => undefined);
      setFailedAttempt(attempt);
    })();
  }, [attempt, gate, publicPath]);

  // `?plans` opened the old paywall; drop it so shared links stay clean.
  useEffect(() => {
    if (!searchParams.has("plans") && !searchParams.has("interval")) return;
    setSearchParams(
      (params) => {
        params.delete("plans");
        params.delete("interval");
        return params;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  if (!publicPath && gate !== "authenticated") {
    if (failedAttempt === attempt && gate !== "loading") {
      return <LocalStackUnavailable onRetry={() => setAttempt((value) => value + 1)} />;
    }
    return <NestraLoading />;
  }

  const user = session.data?.user;
  const home = <Navigate to="/" replace />;
  return (
    <QueryUserProvider value={user?.id ?? null}>
      <AiDataConsentPrompt key={user?.id ?? "anonymous"} />
      <MarkdownLinkPrompt>
        <div className="h-full" data-rakazo-app-state="ready">
          <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route path="/" element={<Navigate to={next ?? "/app"} replace />} />
              {LEGACY_AUTH_PATHS.map((path) => (
                <Route
                  key={path}
                  path={path}
                  element={<Navigate to={next ?? "/app"} replace />}
                />
              ))}
              {(
                [
                  ["export", ACCOUNT_EXPORT_PAGE_PATH],
                  ["import", ACCOUNT_IMPORT_PAGE_PATH],
                ] as const
              ).map(([mode, path]) => (
                <Route
                  key={path}
                  path={path}
                  element={user ? <AccountDataPage email={user.email} mode={mode} /> : home}
                />
              ))}
              <Route
                path={API_KEYS_PAGE_PATH}
                element={user ? <AccountApiKeysPage email={user.email} /> : home}
              />
              <Route path="/p/:slugToken" element={<SharedPagePage />} />
              {[
                "/page/:pageId",
                "/page/:pageId/email",
                "/page/:pageId/print",
                "/page/:pageId/print/email",
              ].map((path) => (
                <Route
                  key={path}
                  path={path}
                  element={
                    path.endsWith("/email") ? (
                      <Navigate to={`${pageAppPath(pathname)}${search}`} replace />
                    ) : (
                      <PageAppPage printOnly={path.endsWith("/print")} />
                    )
                  }
                />
              ))}
              <Route path="/review/:pageId?" element={user ? <PageReviewHost /> : home} />
              <Route
                path={BOT_MCP_CONSENT_PATH}
                element={user ? <McpConsentPage email={user.email} /> : home}
              />
              <Route
                path={MCP_OAUTH_CALLBACK_PATH}
                element={
                  // A native sign-in returns to the app without needing a web session.
                  user || mcpOAuthAppReturnUrl(new URLSearchParams(search)) ? (
                    <McpOAuthCallbackPage />
                  ) : (
                    home
                  )
                }
              />
              <Route
                path={COMPUTER_SIGN_IN_CALLBACK_PATH}
                element={user ? <ComputerSignInCallbackPage /> : home}
              />
              <Route
                path={SLACK_INSTALL_CALLBACK_PATH}
                element={user ? <SlackInstallCallbackPage /> : home}
              />
              <Route
                path="/integrations/setup"
                element={user ? <IntegrationSetupPage /> : home}
              />
              <Route path="/admin" element={user ? <AdminPage /> : home} />
              <Route path="/admin/plugins" element={user ? <AdminPluginsPage /> : home} />
              <Route path="/admin/templates" element={user ? <AdminBotTemplatesPage /> : home} />
              <Route
                path="/join/:invitationId"
                element={user ? <JoinOrganizationPage /> : home}
              />
              <Route path="/invite/:token" element={user ? <InvitePage /> : home} />
              <Route path="/admin/defaults" element={user ? <AdminDefaultsPage /> : home} />
              <Route path="/admin/access" element={user ? <AdminAccessPage /> : home} />
              <Route element={<AppRailLayout apps={workspaceApps} />}>
                <Route path="/app" element={<ShellPage />} />
                <Route path="/app/g/:groupId" element={<ShellPage />} />
                <Route path="/app/:botId" element={<ShellPage />} />
                {mailEnabled ? (
                  <Route element={<CallLayout />}>
                    <Route path="/app/mail" element={<MailPage />} />
                  </Route>
                ) : null}
                {calendarEnabled ? (
                  <Route element={<CallLayout />}>
                    <Route path="/app/calendar" element={<CalendarPage />} />
                  </Route>
                ) : null}
                {boardEnabled ? (
                  <Route element={<CallLayout />}>
                    <Route path="/app/board" element={<BoardPage />} />
                  </Route>
                ) : null}
                {collectionsEnabled ? (
                  <Route element={<CallLayout />}>
                    <Route path="/app/collections" element={<CollectionsPage />} />
                    <Route path="/app/collections/:collectionId" element={<CollectionsPage />} />
                  </Route>
                ) : null}
              </Route>
              <Route element={<CallLayout />}>
                <Route path="/onboarding/:step?" element={<OnboardingPage />} />
                <Route path="/app/artifacts" element={<ArtifactsPage />} />
                <Route path="/app/artifacts/:artifactId" element={<ArtifactsPage />} />
                <Route path="/app/x/:linkId" element={<NavLinkPage />} />
                <Route path="/app/c/:conversationId" element={<ConversationAsksPage />} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </div>
      </MarkdownLinkPrompt>
    </QueryUserProvider>
  );
}

/** The calm first screen while the local stack mints the owner session. */
function NestraLoading() {
  return (
    <div
      className="grid h-full place-items-center bg-background px-6 text-center"
      data-rakazo-app-state="session-pending"
    >
      <div className="flex flex-col items-center">
        <p className="text-display font-semibold tracking-wide text-foreground">NESTRA</p>
        <p className="mt-2 text-body text-muted-foreground/80">
          <Trans>Your bots. Your machine. No cloud. No login.</Trans>
        </p>
        <Spinner className="mt-6 size-5 text-muted-foreground motion-reduce:animate-none" />
      </div>
    </div>
  );
}

/**
 * The local stack did not mint an owner session: it is not running yet, or
 * this browser reached NESTRA without the desktop app. There is no login to
 * fall back to, so say that plainly and offer one retry at a time.
 */
function LocalStackUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      className="grid h-full place-items-center bg-background px-6 text-center"
      data-rakazo-app-state="local-stack-unavailable"
    >
      <div className="flex max-w-sm flex-col items-center">
        <p className="text-display font-semibold tracking-wide text-foreground">NESTRA</p>
        <p className="mt-3 text-body text-muted-foreground/80">
          <Trans>
            Local stack not ready — open the NESTRA desktop app, or check that the local stack is
            running, then try again.
          </Trans>
        </p>
        <div className="mt-5">
          <Button variant="secondary" onClick={onRetry}>
            <Trans>Retry</Trans>
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Last resort for a render failure no inner boundary caught: offer a reload instead of a blank page. */
function AppFailed() {
  return (
    <div
      className="grid h-full place-items-center bg-background px-6 text-center"
      data-rakazo-app-state="failed"
    >
      <div className="flex flex-col items-center">
        <p className="text-body text-muted-foreground/80">
          <Trans>Something went wrong. Try again.</Trans>
        </p>
        <div className="mt-4">
          <Button variant="secondary" onClick={() => window.location.reload()}>
            <Trans>Refresh</Trans>
          </Button>
        </div>
      </div>
    </div>
  );
}
