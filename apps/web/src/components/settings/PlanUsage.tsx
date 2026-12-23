import { Trans, useLingui } from "@lingui/react/macro";
import type { PlanLimits, PlanLimitWindow } from "@rakazo/contracts";
import { planUsagePercent, planWindowRemainingPercent } from "@rakazo/contracts";
import { writeSaved } from "@rakazo/core/query";
import { formatResetWait } from "@rakazo/i18n/billing";
import { Button, Progress } from "@rakazo/ui-web";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useSave, useSpaceQueries } from "../../lib/query/query";
import { SettingsGroup } from "./SettingsRows";

const PLAN_LIMITS_INPUT = { includeUnavailable: true } as const;

/** Shared by the account menu and Settings > Usage; the server caches provider reads. */
export function usePlanUsage() {
  const queries = useSpaceQueries();
  const { data } = useQuery({
    ...queries.usage.limits.queryOptions({ input: PLAN_LIMITS_INPUT }),
    staleTime: 60_000,
  });
  return { plans: data ?? [] };
}

/** What the account menu shows beside Usage, or null when there is nothing to watch. */
export function useUsageHint(): string | null {
  const { t } = useLingui();
  const { plans } = usePlanUsage();
  const used = planUsagePercent(plans);
  if (used !== null) return t`${Math.round(Math.max(0, 100 - used))}% left`;
  return null;
}

function WindowUsage({ window }: { window: PlanLimitWindow }) {
  const { t } = useLingui();
  const label = { session: t`Session`, week: t`Weekly`, month: t`Monthly` }[window.period];
  const remaining = Math.round(planWindowRemainingPercent(window));
  const low = remaining <= 10;
  const reset = formatResetWait(window.resetsAt);
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-body-sm">
        <span className="truncate text-muted-foreground">{label}</span>
        <span className={low ? "tabular-nums text-warning" : "tabular-nums text-foreground"}>
          {t`${remaining}% left`}
        </span>
      </div>
      <Progress
        value={remaining}
        aria-label={label}
        className={
          low
            ? "mt-1.5 [&_[data-slot=progress-indicator]]:bg-warning"
            : "mt-1.5 [&_[data-slot=progress-indicator]]:bg-link"
        }
      />
      {reset ? (
        <p className="mt-1.5 truncate text-label text-muted-foreground">{t`Resets in ${reset}`}</p>
      ) : null}
    </div>
  );
}

function PlanLimitsCard({ plan }: { plan: PlanLimits }) {
  const { t } = useLingui();
  const queries = useSpaceQueries();
  const queryClient = useQueryClient();
  const refresh = useSave({
    failed: t`Could not refresh allowance`,
    save: async (_input: undefined, rpc) => {
      const next = await rpc.usage.limits({
        refresh: true,
        credentialId: plan.credentialId,
        ...PLAN_LIMITS_INPUT,
      });
      await writeSaved(
        queryClient,
        queries.usage.limits.queryKey({ input: PLAN_LIMITS_INPUT }),
        () => next,
      );
    },
  });
  return (
    <div data-testid="plan-limits" className="px-4 py-3">
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-body font-medium text-foreground">{plan.name}</span>
          {plan.label !== plan.name ? (
            <span className="min-w-0 truncate text-body-sm text-muted-foreground">
              {plan.label}
            </span>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-me-1.5 shrink-0 text-muted-foreground"
          aria-label={t`Refresh ${plan.name} allowance`}
          disabled={refresh.pending}
          onClick={() => refresh.run(undefined)}
        >
          <RefreshCw className={refresh.pending ? "animate-spin" : undefined} />
        </Button>
      </div>
      {plan.windows.length ? (
        <>
          <div className="grid grid-cols-2 gap-x-5 gap-y-3">
            {plan.windows.map((window) => (
              <WindowUsage key={window.period} window={window} />
            ))}
          </div>
          {plan.status === "stale" ? (
            <p className="mt-2.5 text-label text-muted-foreground" data-testid="plan-limits-stale">
              <Trans>Showing last reading</Trans>
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-body-sm text-muted-foreground" data-testid="plan-limits-unavailable">
          <Trans>Allowance unavailable right now.</Trans>
        </p>
      )}
    </div>
  );
}

/** Each connected provider subscription's allowances; the caller frames them. */
export function PlanUsageRows() {
  const { plans } = usePlanUsage();
  return (
    <div className="divide-y divide-border">
      {plans.map((plan) => (
        <PlanLimitsCard key={plan.credentialId} plan={plan} />
      ))}
    </div>
  );
}

/** Settings > Usage; renders nothing when no provider reports an allowance. */
export function PlanUsage() {
  const { plans } = usePlanUsage();
  if (!plans.length) return null;
  return (
    <SettingsGroup className="mb-3">
      <PlanUsageRows />
    </SettingsGroup>
  );
}
