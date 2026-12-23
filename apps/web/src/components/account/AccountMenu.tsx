import { Trans, useLingui } from "@lingui/react/macro";
import { canDeleteOrganization } from "@rakazo/core";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@rakazo/ui-web";
import { CircleUserRound } from "lucide-react";
import { useState } from "react";
import { authClient } from "../../lib/auth/auth";
import { useQueryUserId } from "../../lib/query/query";
import { switchOrganization, useOrganizations } from "../../lib/spaces/organizations";
import {
  DeleteOrganizationDialog,
  removeOrganization,
} from "../../pages/settings/OrganizationSettingsPanel";

/**
 * Before the app opens (onboarding): switch organization or delete an unwanted
 * one, without reaching settings. NESTRA has one local owner, so there is no
 * log out or account deletion here.
 */
export function AccountMenu({ disabled }: { disabled?: boolean }) {
  const { t } = useLingui();
  const email = authClient.useSession().data?.user.email;
  const userId = useQueryUserId();
  const { organizations, activeOrganizationId } = useOrganizations();
  const [deletingOrganization, setDeletingOrganization] = useState(false);
  const active = organizations.find((organization) => organization.id === activeOrganizationId);
  const deletableOrganization =
    active && canDeleteOrganization(organizations, active) ? active : null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t`Account`}
          data-testid="account-menu"
          disabled={disabled}
          render={
            <Button
              variant="ghost"
              size="icon"
              className="app-no-drag fixed top-4 right-6 text-muted-foreground"
            />
          }
        >
          <CircleUserRound />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-48">
          {email ? (
            <>
              <DropdownMenuGroup>
                <DropdownMenuLabel>{email}</DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          ) : null}
          {organizations.length > 1 ? (
            <>
              <DropdownMenuRadioGroup
                value={activeOrganizationId}
                onValueChange={(id) => {
                  const organization = organizations.find((candidate) => candidate.id === id);
                  if (organization && id !== activeOrganizationId)
                    void switchOrganization(userId, organization);
                }}
              >
                {organizations.map((organization) => (
                  <DropdownMenuRadioItem key={organization.id} value={organization.id}>
                    <span className="min-w-0 truncate">{organization.name}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
            </>
          ) : null}
          {deletableOrganization ? (
            <DropdownMenuItem onClick={() => setDeletingOrganization(true)}>
              <Trans>Delete organization</Trans>
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {deletingOrganization && deletableOrganization ? (
        <DeleteOrganizationDialog
          organization={deletableOrganization}
          onCancel={() => setDeletingOrganization(false)}
          onConfirm={() => removeOrganization(deletableOrganization)}
        />
      ) : null}
    </>
  );
}
