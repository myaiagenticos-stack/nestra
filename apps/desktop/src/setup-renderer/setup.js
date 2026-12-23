(() => {
  const bridge = window.rakazoSetup;
  document.documentElement.dataset.platform = bridge?.platform ?? "browser";
  const lang = bridge?.locale?.lang ?? "en";
  const messages = bridge?.locale?.messages ?? {};

  /** Core's `translate`, which this plain page cannot import: English-keyed, `{name}` placeholders. */
  function t(message, values) {
    const template = Object.hasOwn(messages, message) ? messages[message] : message;
    if (!values) return template;
    return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, key) =>
      Object.hasOwn(values, key) ? String(values[key]) : match,
    );
  }

  /** The page is written in English; it switches to the app's language before it first paints. */
  function translatePage() {
    document.documentElement.lang = lang;
    document.documentElement.dir = bridge?.locale?.dir ?? "ltr";
    document.title = t(document.title);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const text = node.nodeValue.trim();
      if (text !== "") node.nodeValue = node.nodeValue.replace(text, () => t(text));
    }
    for (const element of document.querySelectorAll("[title], [aria-label], [placeholder]")) {
      for (const name of ["title", "aria-label", "placeholder"]) {
        const value = element.getAttribute(name);
        if (value !== null) element.setAttribute(name, t(value));
      }
    }
  }
  translatePage();

  const form = document.getElementById("setup");
  const stackSection = document.getElementById("stack");
  const stackPhase = document.getElementById("stack-phase");
  const stackOutput = document.getElementById("stack-output");
  const stackDetail = document.getElementById("stack-detail");
  const stackDetails = document.getElementById("stack-details");
  const stackProgress = document.getElementById("stack-progress");
  const stackProgressFill = document.getElementById("stack-progress-fill");
  const stackHint = document.getElementById("stack-hint");
  const status = document.getElementById("status");
  const continueButton = document.getElementById("continue");
  const quitButton = document.getElementById("quit");

  const STACK_POLL_MS = 1000;
  /** How often setup looks for Docker again while it waits for the person to install or open it. */
  const DOCKER_RECHECK_MS = 3000;
  // Linux has Docker Engine and no single installer; macOS and Windows get Docker Desktop.
  const dockerDesktop = bridge?.platform !== "linux";
  const PHASE_LABELS = {
    "checking-docker": t("Getting ready…"),
    preparing: t("Getting ready…"),
    // The app image is built from bundled source on this computer, not downloaded.
    pulling: t("Building NESTRA on this computer (first run can take a while)…"),
    starting: t("Starting NESTRA…"),
    "waiting-healthy": t("Almost ready…"),
    ready: t("NESTRA is ready."),
  };
  const TERMINAL_PHASES = new Set([
    "idle",
    "docker-missing",
    "docker-not-running",
    "ready",
    "failed",
  ]);
  const PHASE_PROGRESS = {
    "checking-docker": 0.06,
    preparing: 0.12,
    pulling: 0.2,
    starting: 0.82,
    "waiting-healthy": 0.92,
    ready: 1,
  };
  const PULL_SPAN = 0.6;
  /** Docker reports bytes pulled but never a total, so its pulls approach the next phase without reaching it. */
  const PULL_SCALE_BYTES = 1.2e9;

  let defaultLocalUrl = "";
  let requestGeneration = 0;
  let stackPolling = false;
  let lastStack = null;
  let lastProgress = 0;
  let detailsOpen = false;
  /** Set when a failure opened the output; a retry closes it again, a person's own click does not. */
  let detailsOpenedByFailure = false;
  /** Resolves the poll wait early when the main process pushes a new state. */
  let wakePoll = null;
  let dockerRecheckTimer = null;
  /** True from a background look for Docker until it reports something other than its own check. */
  let dockerRechecking = false;
  let saved = false;

  function setStatus(message, tone) {
    status.textContent = message;
    if (tone === undefined) status.removeAttribute("data-tone");
    else status.setAttribute("data-tone", tone);
  }

  function setBusy(busy) {
    continueButton.disabled = busy;
  }

  function isDockerPhase(phase) {
    return phase === "docker-missing" || phase === "docker-not-running";
  }

  /** Downloads with a known size are measured against it; the rest count only while none has one. */
  function downloadProgress(stack) {
    const totals = stack.layerTotals ?? {};
    let done = 0;
    let unsized = 0;
    for (const [name, bytes] of Object.entries(stack.layerBytes ?? {})) {
      if (name in totals) done += bytes;
      else unsized += bytes;
    }
    const total = Object.values(totals).reduce((sum, size) => sum + size, 0);
    return { done, total, unsized };
  }

  const wholeSize = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
  const gigabytes = new Intl.NumberFormat(lang, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  function formatBytes(bytes) {
    if (bytes >= 1e9) return `${gigabytes.format(bytes / 1e9)} GB`;
    if (bytes >= 1e6) return `${wholeSize.format(bytes / 1e6)} MB`;
    if (bytes >= 1e3) return `${wholeSize.format(bytes / 1e3)} kB`;
    return `${wholeSize.format(bytes)} B`;
  }

  function progressFor(stack) {
    const base = PHASE_PROGRESS[stack.phase] ?? 0;
    if (stack.phase !== "pulling") return base;
    const { done, total, unsized } = downloadProgress(stack);
    if (total > 0) return base + PULL_SPAN * Math.min(1, done / total);
    return base + PULL_SPAN * (1 - Math.exp(-unsized / PULL_SCALE_BYTES));
  }

  function renderProgress(stack) {
    const running = stack.phase in PHASE_PROGRESS;
    stackProgress.hidden = !running;
    if (!running) {
      lastProgress = 0;
      stackProgressFill.style.width = "0%";
      return;
    }
    const exact =
      stack.phase === "checking-docker" ||
      (stack.phase === "pulling" && downloadProgress(stack).total > 0);
    lastProgress = exact ? progressFor(stack) : Math.max(lastProgress, progressFor(stack));
    const percent = (lastProgress * 100).toFixed(1);
    stackProgressFill.style.width = `${percent}%`;
    stackProgress.setAttribute("aria-valuenow", percent);
  }

  function downloadDetail(stack) {
    const { done, total, unsized } = downloadProgress(stack);
    if (total > 0)
      return t("{done} of {total}", { done: formatBytes(done), total: formatBytes(total) });
    return unsized > 0 ? t("{size} downloaded", { size: formatBytes(unsized) }) : "";
  }

  function renderDetails(stack) {
    stackDetail.textContent = stack.phase === "pulling" ? downloadDetail(stack) : "";

    if (stack.phase === "checking-docker" && detailsOpenedByFailure) {
      detailsOpen = false;
      detailsOpenedByFailure = false;
    }
    const hasOutput = stack.output.length > 0;
    if (stack.phase === "failed" && hasOutput && !detailsOpen) {
      detailsOpen = true;
      detailsOpenedByFailure = true;
    }
    stackDetails.hidden = !hasOutput;
    stackDetails.setAttribute("aria-expanded", String(detailsOpen && hasOutput));
    stackOutput.hidden = !(detailsOpen && hasOutput);
    if (!stackOutput.hidden) {
      stackOutput.textContent = stack.output.join("\n");
      stackOutput.scrollTop = stackOutput.scrollHeight;
    }
  }

  function renderStack(stack) {
    const { phase } = stack;
    if (phase === "checking-docker" && dockerRechecking) return;
    dockerRechecking = false;
    lastStack = stack;
    stackSection.hidden = phase === "idle";
    continueButton.hidden = phase === "docker-not-running";
    if (phase === "idle") {
      continueButton.textContent = t("Start NESTRA");
      return;
    }
    const waitingForDocker = isDockerPhase(phase);
    stackPhase.textContent =
      (waitingForDocker || phase === "failed" ? stack.message : PHASE_LABELS[phase]) ?? "";
    if (phase === "failed") stackPhase.setAttribute("data-tone", "error");
    else if (phase === "ready") stackPhase.setAttribute("data-tone", "ok");
    else stackPhase.removeAttribute("data-tone");

    renderProgress(stack);
    renderDetails(stack);
    renderDockerHelp(phase);

    if (phase === "docker-missing")
      continueButton.textContent = dockerDesktop
        ? t("Download Docker Desktop")
        : t("Install Docker");
    else if (phase === "failed") continueButton.textContent = t("Retry");
    else continueButton.textContent = t("Start NESTRA");
    setBusy(!TERMINAL_PHASES.has(phase));
    if (waitingForDocker) scheduleDockerRecheck();
  }

  function renderDockerHelp(phase) {
    stackHint.hidden = phase !== "docker-missing";
    stackHint.textContent = dockerDesktop
      ? t(
          "Docker Desktop is a free app that runs NESTRA in the background. Install it and open it once.",
        )
      : t("Install Docker Engine and start it.");
  }

  /** Looks for Docker again on a timer, so installing or opening it is all the person has to do. */
  function scheduleDockerRecheck() {
    if (dockerRecheckTimer !== null) return;
    dockerRecheckTimer = setTimeout(() => {
      dockerRecheckTimer = null;
      if (!isDockerPhase(lastStack?.phase)) return;
      dockerRechecking = true;
      bridge.stack
        .start()
        .then(() => followStack())
        .catch(() => undefined)
        .finally(() => {
          if (stackPolling || !isDockerPhase(lastStack?.phase)) return;
          dockerRechecking = false;
          scheduleDockerRecheck();
        });
    }, DOCKER_RECHECK_MS);
  }

  async function saveLocal() {
    if (saved) return;
    saved = true;
    setBusy(true);
    setStatus(t("Connecting…"));
    try {
      const result = await bridge.save({ mode: "new", serverUrl: defaultLocalUrl });
      if (!result.ok) {
        saved = false;
        setStatus(result.error ?? t("Could not save the local setup."), "error");
        setBusy(false);
      }
    } catch {
      saved = false;
      setStatus(t("Could not save the local setup. Try again."), "error");
      setBusy(false);
    }
  }

  /** Wakes on the next pushed state, and on the timer if a push is ever missed. */
  function waitForStackChange() {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (wakePoll === finish) wakePoll = null;
        resolve();
      };
      wakePoll = finish;
      setTimeout(finish, STACK_POLL_MS);
    });
  }

  /** Follows a start already in flight until it settles; ready saves the local setup. */
  async function followStack() {
    if (stackPolling) return;
    stackPolling = true;
    try {
      while (true) {
        const stack = await bridge.stack.state();
        if (stack === null) throw new Error("Setup is not active");
        renderStack(stack);
        if (TERMINAL_PHASES.has(stack.phase)) {
          if (stack.phase === "ready") {
            const current = await bridge.state();
            defaultLocalUrl = current.defaultLocalUrl;
            await saveLocal();
          }
          return;
        }
        await waitForStackChange();
      }
    } catch {
      setStatus(t("Could not follow the local stack. Try again."), "error");
      setBusy(false);
    } finally {
      stackPolling = false;
    }
  }

  async function runStack() {
    const generation = ++requestGeneration;
    setStatus("");
    setBusy(true);
    try {
      const started = await bridge.stack.start();
      if (generation !== requestGeneration) return;
      if (started !== null && started.phase !== "idle") renderStack(started);
    } catch {
      if (generation === requestGeneration) {
        setStatus(t("Could not start the local stack. Try again."), "error");
        setBusy(false);
      }
      return;
    }
    await followStack();
  }

  stackDetails.addEventListener("click", () => {
    detailsOpen = !detailsOpen;
    detailsOpenedByFailure = false;
    if (lastStack !== null) renderDetails(lastStack);
  });

  quitButton.addEventListener("click", () => {
    if (bridge === undefined) {
      window.close();
      return;
    }
    void bridge.quit();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    // Without Docker the main button is the download; setup keeps looking for Docker meanwhile.
    if (lastStack?.phase === "docker-missing") void bridge.openLink("docker-download");
    else void runStack();
  });

  /** Pushed state keeps progress moving even when the OS throttles this window's timers. */
  function watchStack() {
    bridge.stack.onChange(() => {
      wakePoll?.();
      if (!stackPolling) {
        if (!dockerRechecking) setBusy(true);
        void followStack();
      }
    });
  }

  async function init() {
    if (bridge === undefined) {
      setStatus(t("Setup bridge unavailable."), "error");
      setBusy(true);
      return;
    }
    if (bridge.thisComputer === false) {
      // A Snap's confinement keeps the app away from the host's Docker, and
      // NESTRA has no cloud fallback.
      setStatus(
        t("This build cannot reach Docker on this computer, so NESTRA cannot start here."),
        "error",
      );
      setBusy(true);
      return;
    }

    watchStack();
    setBusy(true);
    try {
      const state = await bridge.state();
      if (state === null) throw new Error("Setup is not active");
      defaultLocalUrl = state.defaultLocalUrl;
      if (state.error) setStatus(state.error, "error");
      // Local-only: setup auto-starts the managed stack; no mode to choose.
      const stack = await bridge.stack.state();
      if (stack !== null && stack.phase !== "idle") {
        renderStack(stack);
        if (!TERMINAL_PHASES.has(stack.phase)) void followStack();
        else if (stack.phase === "ready") await saveLocal();
        else setBusy(false);
      } else {
        void runStack();
      }
    } catch {
      setStatus(t("Setup could not start. Quit NESTRA and try again."), "error");
      setBusy(true);
    }
  }

  void init();
})();
