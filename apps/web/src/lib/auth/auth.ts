import type { OrganizationClientOptions } from "better-auth/client/plugins";
import { organizationClient } from "better-auth/client/plugins";
import type { ReactAuthClient } from "better-auth/react";
import { createAuthClient } from "better-auth/react";
import { CLIENT_BUILD_HEADERS } from "../platform/client-build";

/**
 * Session reader for the one local owner. There is no sign-in, sign-up,
 * passkey or email-code client in NESTRA: the session is minted by the
 * local stack (see local-owner.ts) and only read here.
 */
export const authClient: ReactAuthClient<{
  // An uninstantiated generic resolves to `any`, which would erase every plugin's actions.
  plugins: [ReturnType<typeof organizationClient<OrganizationClientOptions>>];
}> = createAuthClient({
  fetchOptions: {
    headers: { ...CLIENT_BUILD_HEADERS },
  },
  plugins: [organizationClient()],
});
