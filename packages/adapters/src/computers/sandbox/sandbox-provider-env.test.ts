import { describe, expect, it } from "vitest";
import {
  isLocalSandboxKind,
  LOCAL_SANDBOX_KINDS,
  resolveSandboxProvider,
  sandboxProviderOptionsFromEnv,
} from "./sandbox-provider-env.js";

describe("resolveSandboxProvider", () => {
  it("defaults to docker", () => {
    expect(resolveSandboxProvider({})).toBe("docker");
  });

  it("keeps explicit none", () => {
    expect(resolveSandboxProvider({ SANDBOX_PROVIDER: "none" })).toBe("none");
    expect(resolveSandboxProvider({ SANDBOX_PROVIDER: "" })).toBe("none");
  });

  it("never selects a remote provider in NESTRA, degrading to docker instead", () => {
    // Even fully credentialed remote providers are not selectable: NESTRA is
    // local-only, so they degrade to the local docker fallback.
    const remoteEnvs: NodeJS.ProcessEnv[] = [
      { SANDBOX_PROVIDER: "e2b", E2B_API_KEY: "test-e2b-key" },
      { SANDBOX_PROVIDER: "novita", NOVITA_API_KEY: "test-novita-key" },
      { SANDBOX_PROVIDER: "daytona", DAYTONA_API_KEY: "test-daytona-key" },
      { SANDBOX_PROVIDER: "createos", CREATEOS_SANDBOX_API_KEY: "test-createos-key" },
      { SANDBOX_PROVIDER: "boat", BOAT_API_KEY: "test-boat-key" },
      {
        SANDBOX_PROVIDER: "wuying",
        WUYING_ACCESS_KEY_ID: "test-id",
        WUYING_ACCESS_KEY_SECRET: "test-secret",
        WUYING_DESKTOP_ID: "ecd-test",
        WUYING_END_USER_ID: "test-user",
        WUYING_MCP_URL: "https://gateway.example.com/mcp",
        WUYING_MCP_TOKEN: "test-token",
      },
      {
        SANDBOX_PROVIDER: "railway",
        RAILWAY_API_TOKEN: "test",
        RAILWAY_ENVIRONMENT_ID: "environment",
      },
      { SANDBOX_PROVIDER: "boxd", BOXD_API_KEY: "test-boxd-key", BOXD_ORG: "team" },
      { SANDBOX_PROVIDER: "instabox", INSTABOX_API_KEY: "test-instabox-key" },
      { SANDBOX_PROVIDER: "exe", EXE_SANDBOX_KEY: "exe1.test-key" },
      { SANDBOX_PROVIDER: "kubernetes" },
      { SANDBOX_PROVIDER: "digitalocean", DIGITALOCEAN_API_TOKEN: "test-token" },
    ];
    for (const env of remoteEnvs) expect(resolveSandboxProvider(env), env.SANDBOX_PROVIDER).toBe("docker");
  });

  it("degrades a remote provider to none when docker itself is not selectable", () => {
    // Production docker needs a supervisor token; without one the local
    // fallback is none, never the requested remote provider.
    expect(
      resolveSandboxProvider({ NODE_ENV: "production", SANDBOX_PROVIDER: "e2b", E2B_API_KEY: "k" }),
    ).toBe("none");
    expect(
      resolveSandboxProvider({ NODE_ENV: "production", SANDBOX_PROVIDER: "kubernetes" }),
    ).toBe("none");
    expect(
      resolveSandboxProvider({
        NODE_ENV: "production",
        SANDBOX_PROVIDER: "kubernetes",
        SANDBOX_SUPERVISOR_TOKEN: "test-token",
      }),
    ).toBe("docker");
  });

  it("still loads remote provider options from env for the retained registry", () => {
    const novita = {
      SANDBOX_PROVIDER: "novita",
      NOVITA_API_KEY: "test-novita-key",
      SANDBOX_TEMPLATE: " custom-desktop ",
    };
    expect(sandboxProviderOptionsFromEnv(novita)).toMatchObject({
      novitaApiKey: "test-novita-key",
      sandboxTemplate: "custom-desktop",
    });
    const railway = {
      SANDBOX_PROVIDER: "railway",
      RAILWAY_API_TOKEN: "test",
      RAILWAY_ENVIRONMENT_ID: "environment",
      RAILWAY_MAX_WORKSPACE_FILE_BYTES: "1024",
    };
    expect(sandboxProviderOptionsFromEnv(railway)).toMatchObject({
      railwayApiToken: "test",
      railwayEnvironmentId: "environment",
      railwayMaxWorkspaceFileBytes: "1024",
    });
    expect(
      sandboxProviderOptionsFromEnv({ BOXD_API_KEY: "test-boxd-key", BOXD_ORG: "team" }),
    ).toMatchObject({ boxdApiKey: "test-boxd-key", boxdOrg: "team" });
    expect(
      sandboxProviderOptionsFromEnv({ INSTABOX_API_KEY: "test-instabox-key" }),
    ).toMatchObject({ instaboxApiKey: "test-instabox-key" });
  });

  it("passes an unknown kind through so the factory can refuse it by name", () => {
    expect(resolveSandboxProvider({ SANDBOX_PROVIDER: "not-a-provider" })).toBe("not-a-provider");
  });

  it("keeps Incus only when its address and client certificate are set", () => {
    const configured = {
      SANDBOX_PROVIDER: "incus",
      INCUS_SANDBOX_URL: "https://incus.example.test:8443",
      INCUS_SANDBOX_CLIENT_CERT: "test-cert",
      INCUS_SANDBOX_CLIENT_KEY: "test-key",
    };
    expect(resolveSandboxProvider(configured)).toBe("incus");
    for (const key of [
      "INCUS_SANDBOX_URL",
      "INCUS_SANDBOX_CLIENT_CERT",
      "INCUS_SANDBOX_CLIENT_KEY",
    ])
      expect(resolveSandboxProvider({ ...configured, [key]: " " })).toBe("none");
  });

  it("falls back to none in production when Docker has no supervisor token", () => {
    expect(
      resolveSandboxProvider({
        NODE_ENV: "production",
        SANDBOX_PROVIDER: "docker",
      }),
    ).toBe("none");
  });

  it("keeps docker in production when a supervisor token is set", () => {
    expect(
      resolveSandboxProvider({
        NODE_ENV: "production",
        SANDBOX_PROVIDER: "docker",
        SANDBOX_SUPERVISOR_TOKEN: "test-token",
      }),
    ).toBe("docker");
  });

  it("classifies only local kinds as local", () => {
    for (const kind of LOCAL_SANDBOX_KINDS) expect(isLocalSandboxKind(kind)).toBe(true);
    for (const kind of ["e2b", "kubernetes", "railway", "", null, undefined])
      expect(isLocalSandboxKind(kind)).toBe(false);
  });
});

describe("sandboxProviderOptionsFromEnv", () => {
  it("loads CreateOS settings from the shared env contract", () => {
    expect(
      sandboxProviderOptionsFromEnv({
        CREATEOS_SANDBOX_API_KEY: "test-createos-key",
        CREATEOS_SANDBOX_BASE_URL: "https://api.example.test",
        CREATEOS_SANDBOX_SHAPE: "s-4vcpu-8gb",
        CREATEOS_SANDBOX_ROOTFS: "desktop:2",
      }),
    ).toMatchObject({
      createosApiKey: "test-createos-key",
      createosBaseUrl: "https://api.example.test",
      createosShape: "s-4vcpu-8gb",
      createosRootfs: "desktop:2",
    });
  });

  it("loads the Railway sandbox region", () => {
    expect(
      sandboxProviderOptionsFromEnv({ RAILWAY_SANDBOX_REGION: "asia-southeast1-eqsg3a" }),
    ).toMatchObject({ railwaySandboxRegion: "asia-southeast1-eqsg3a" });
  });

  it.each(["", "  "])("leaves a blank Railway sandbox region unset: %j", (region) => {
    expect(
      sandboxProviderOptionsFromEnv({ RAILWAY_SANDBOX_REGION: region }).railwaySandboxRegion,
    ).toBeUndefined();
  });

  it("loads Kubernetes settings and parses labels, annotations and the ready timeout", () => {
    expect(
      sandboxProviderOptionsFromEnv({
        KUBERNETES_SANDBOX_NAMESPACE: " rakazo-computers ",
        KUBERNETES_SANDBOX_RUNTIME_CLASS_NAME: "kata",
        KUBERNETES_SANDBOX_COMPUTER_IMAGE: "ghcr.io/elie222/rakazo/computer@sha256:abc",
        KUBERNETES_SANDBOX_CPU_LIMIT: "2",
        KUBERNETES_SANDBOX_MEMORY_LIMIT: "4Gi",
        KUBERNETES_SANDBOX_EPHEMERAL_STORAGE_LIMIT: "8Gi",
        KUBERNETES_SANDBOX_POD_LABELS: '{"team":"bots"}',
        KUBERNETES_SANDBOX_POD_ANNOTATIONS: '{"example.test/owner":"rakazo"}',
        KUBERNETES_SANDBOX_READY_TIMEOUT_MS: "90000",
      }),
    ).toMatchObject({
      kubernetesNamespace: "rakazo-computers",
      kubernetesRuntimeClassName: "kata",
      kubernetesComputerImage: "ghcr.io/elie222/rakazo/computer@sha256:abc",
      kubernetesCpuLimit: "2",
      kubernetesMemoryLimit: "4Gi",
      kubernetesEphemeralStorageLimit: "8Gi",
      kubernetesPodLabels: { team: "bots" },
      kubernetesPodAnnotations: { "example.test/owner": "rakazo" },
      kubernetesReadyTimeoutMs: 90_000,
    });
    expect(sandboxProviderOptionsFromEnv({}).kubernetesNamespace).toBeUndefined();
  });

  it("loads Incus settings and accepts certificates with escaped newlines", () => {
    expect(
      sandboxProviderOptionsFromEnv({
        INCUS_SANDBOX_URL: " https://incus.example.test:8443 ",
        INCUS_SANDBOX_CLIENT_CERT: "client-cert-line-1\\nclient-cert-line-2",
        INCUS_SANDBOX_CLIENT_KEY: "client-key-line-1\nclient-key-line-2",
        INCUS_SANDBOX_SERVER_CERT: "server-cert-line-1\\nserver-cert-line-2",
        INCUS_SANDBOX_PROJECT: "rakazo",
        INCUS_SANDBOX_COMPUTER_IMAGE: "ghcr.io/elie222/rakazo/computer:v1.2.3",
        INCUS_SANDBOX_CPU_LIMIT: "1",
        INCUS_SANDBOX_MEMORY_LIMIT: "1536MiB",
        INCUS_SANDBOX_PROCESS_LIMIT: "1024",
      }),
    ).toMatchObject({
      incusUrl: "https://incus.example.test:8443",
      incusClientCert: "client-cert-line-1\nclient-cert-line-2",
      incusClientKey: "client-key-line-1\nclient-key-line-2",
      incusServerCert: "server-cert-line-1\nserver-cert-line-2",
      incusProject: "rakazo",
      incusComputerImage: "ghcr.io/elie222/rakazo/computer:v1.2.3",
      incusCpuLimit: "1",
      incusMemoryLimit: "1536MiB",
      incusProcessLimit: "1024",
    });
    expect(sandboxProviderOptionsFromEnv({}).incusServerCert).toBeUndefined();
  });

  it("loads exe.dev settings", () => {
    expect(
      sandboxProviderOptionsFromEnv({
        EXE_SANDBOX_KEY: "exe1.test-key",
        EXE_SANDBOX_TAG: "rakazo-computers",
        EXE_SANDBOX_COMPUTER_IMAGE: "ghcr.io/elie222/rakazo/computer:v1.2.3",
        EXE_SANDBOX_CPUS: "4",
        EXE_SANDBOX_MEMORY: "8GB",
      }),
    ).toMatchObject({
      exeKey: "exe1.test-key",
      exeTag: "rakazo-computers",
      exeComputerImage: "ghcr.io/elie222/rakazo/computer:v1.2.3",
      exeCpus: 4,
      exeMemory: "8GB",
    });
  });

  it("loads the Kubernetes home claim and its pod-affinity target", () => {
    expect(
      sandboxProviderOptionsFromEnv({
        KUBERNETES_SANDBOX_HOME_CLAIM: "rakazo-data",
        KUBERNETES_SANDBOX_HOME_COLOCATE_NAMESPACE: "rakazo",
        KUBERNETES_SANDBOX_HOME_COLOCATE_LABELS: '{"app":"rakazo-api"}',
      }),
    ).toMatchObject({
      kubernetesHomeClaim: "rakazo-data",
      kubernetesHomeColocateNamespace: "rakazo",
      kubernetesHomeColocateLabels: { app: "rakazo-api" },
    });
    expect(() =>
      sandboxProviderOptionsFromEnv({ KUBERNETES_SANDBOX_HOME_COLOCATE_LABELS: "rakazo-api" }),
    ).toThrow("KUBERNETES_SANDBOX_HOME_COLOCATE_LABELS must be a JSON object of string values");
  });

  it("rejects malformed Kubernetes label maps and timeouts", () => {
    expect(() =>
      sandboxProviderOptionsFromEnv({ KUBERNETES_SANDBOX_POD_LABELS: '["bots"]' }),
    ).toThrow("KUBERNETES_SANDBOX_POD_LABELS must be a JSON object of string values");
    expect(() =>
      sandboxProviderOptionsFromEnv({ KUBERNETES_SANDBOX_POD_ANNOTATIONS: "{" }),
    ).toThrow("KUBERNETES_SANDBOX_POD_ANNOTATIONS must be a JSON object of string values");
    expect(() =>
      sandboxProviderOptionsFromEnv({ KUBERNETES_SANDBOX_READY_TIMEOUT_MS: "0" }),
    ).toThrow("KUBERNETES_SANDBOX_READY_TIMEOUT_MS must be a positive integer");
  });
  it("keeps object-backed Kubernetes homes on the copy path", () => {
    expect(
      sandboxProviderOptionsFromEnv({
        OBJECT_STORAGE_BUCKET: "test-homes",
        KUBERNETES_SANDBOX_HOME_CLAIM: "data",
        KUBERNETES_SANDBOX_HOME_COLOCATE_NAMESPACE: "test",
        KUBERNETES_SANDBOX_HOME_COLOCATE_LABELS: '{"app":"api"}',
      }).kubernetesHomeClaim,
    ).toBeUndefined();
  });
});
