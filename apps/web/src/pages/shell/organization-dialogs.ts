import { lazyOverlay } from "../../components/ErrorBoundary";

export const CreateOrganizationDialog = lazyOverlay(() =>
  import("../../components/spaces/CreateOrganizationDialog").then(
    (m) => m.CreateOrganizationDialog,
  ),
);
