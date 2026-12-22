(() => {
  let result = { status: "unknown", reason: "Checking the connection…" },
    strict = true,
    ready = false;
  let active,
    panel,
    revision = 0,
    settingsVersion = 0,
    actionButton;
  let allowed = false,
    dismissed = false;
  const ownedLocks = new Set();
  function passwordFrom(event) {
    return event
      .composedPath()
      .find((el) => el instanceof HTMLInputElement && el.type === "password");
  }
  function effectiveStatus() {
    // The badge measures the top document. An embedded login may use a different connection.
    if (window !== window.top && result.status === "green") return "unknown";
    return result.status;
  }
  function needsProtection() {
    return !ready || (strict && effectiveStatus() !== "green");
  }
  function locked(field = active) {
    return (
      field?.type === "password" &&
      field.isConnected &&
      needsProtection() &&
      !(field === active && allowed)
    );
  }
  function syncField(field) {
    if (!field) return;
    if (locked(field)) {
      if (!field.readOnly) {
        ownedLocks.add(field);
        field.readOnly = true;
      }
    } else if (ownedLocks.delete(field)) {
      field.readOnly = false;
    }
  }
  function syncDocument() {
    for (const field of ownedLocks) syncField(field);
    if (needsProtection())
      document.querySelectorAll('input[type="password" i]').forEach(syncField);
    refresh();
  }
  const observer = new MutationObserver((records) => {
    for (const change of records) {
      if (change.type === "attributes") {
        syncField(change.target);
        if (change.target === active) refresh();
      } else if (needsProtection()) {
        for (const node of change.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node instanceof HTMLInputElement) syncField(node);
          node.querySelectorAll('input[type="password" i]').forEach(syncField);
        }
      }
    }
    for (const field of ownedLocks) if (!field.isConnected) syncField(field);
    if (active && !active.isConnected) refresh();
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["type"],
  });
  function leaveField() {
    const previous = active;
    active = null;
    allowed = false;
    dismissed = false;
    syncField(previous);
    removePanel();
  }
  function removePanel() {
    panel?.remove();
    panel = null;
    actionButton = null;
  }
  function refresh() {
    if (!active?.isConnected || active.type !== "password") {
      leaveField();
      return;
    }
    const lock = locked();
    syncField(active);
    removePanel();
    const status = effectiveStatus();
    if (allowed || (dismissed && !lock) || status === "green") return;
    const root = document.documentElement;
    if (!root) return;
    panel = document.createElement("div");
    panel.style.cssText =
      "all:initial!important;position:fixed!important;bottom:16px!important;right:16px!important;z-index:2147483647!important;display:block!important;max-width:calc(100vw - 32px)!important;";
    const shadow = panel.attachShadow({ mode: "closed" });
    const css = document.createElement("style");
    css.textContent =
      "*{box-sizing:border-box}section{background:#fff9df;color:#242a20;border:1px solid #a48a32;border-radius:12px;padding:16px 18px;box-shadow:0 5px 24px #0003;max-width:350px;font:14px/1.45 system-ui,sans-serif}strong{display:block;font-size:15px}small{font:700 11px system-ui;color:#645721;letter-spacing:.08em}p{margin:5px 0}button{appearance:none;border:0;border-radius:6px;background:#26392f;color:#fff;padding:8px 12px;font:600 13px system-ui;cursor:pointer;margin-top:8px}button:focus-visible{outline:3px solid #4486b8}";
    const box = document.createElement("section");
    box.setAttribute("role", "alert");
    const brand = document.createElement("small");
    brand.textContent = "KEYGLASS";
    const title = document.createElement("strong");
    title.textContent = !ready
      ? "Checking password protection…"
      : status === "yellow"
        ? "Classical connection"
        : location.protocol === "http:"
          ? "Unencrypted page"
          : "Unverified connection";
    const message = document.createElement("p");
    message.textContent = !ready
      ? "Please wait before entering a password."
      : status === "yellow"
        ? "This page’s connection lacks post-quantum key exchange. " +
          (lock
            ? "Strict mode locked this password field."
            : "Check the site before entering your password.")
        : location.protocol === "http:"
          ? "This page uses HTTP. A password could travel without encryption."
          : "The key exchange for this password field could not be verified.";
    box.append(brand, title, message);
    if (ready) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = lock ? "Allow once" : "Dismiss";
      button.addEventListener("click", (e) => {
        if (!e.isTrusted || !active) return;
        const field = active;
        if (lock) allowed = true;
        else dismissed = true;
        syncField(field);
        removePanel();
        field.focus({ preventScroll: true });
      });
      box.append(button);
      actionButton = button;
    }
    shadow.append(css, box);
    root.append(panel);
  }
  function activate(field) {
    if (active === field) return;
    leaveField();
    active = field;
    refresh();
  }
  document.addEventListener(
    "focusin",
    (e) => {
      const field = passwordFrom(e);
      if (field) activate(field);
      else if (e.target !== panel) {
        leaveField();
      }
    },
    true,
  );
  document.addEventListener(
    "focusout",
    (e) => {
      if (e.target !== active && e.target !== panel) return;
      setTimeout(() => {
        if (
          active &&
          !active.matches(":focus") &&
          document.activeElement !== panel
        ) {
          leaveField();
        }
      }, 0);
    },
    true,
  );
  for (const type of [
    "keydown",
    "beforeinput",
    "paste",
    "drop",
    "compositionstart",
  ]) {
    document.addEventListener(
      type,
      (e) => {
        const field = passwordFrom(e);
        if (!field) return;
        activate(field);
        if (!locked()) return;
        if (type === "keydown" && e.key === "Tab") {
          if (!e.shiftKey && actionButton) {
            e.preventDefault();
            actionButton.focus();
          }
          return;
        }
        if (
          type === "keydown" &&
          ["Shift", "Control", "Alt", "Meta", "Escape"].includes(e.key)
        )
          return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );
  }
  async function update() {
    const id = ++revision;
    const answer = await browser.runtime
      .sendMessage({ type: "page-status" })
      .catch(() => null);
    if (id !== revision) return;
    result = answer?.result || { status: "unknown" };
    syncDocument();
  }
  browser.runtime.onMessage.addListener((m) => {
    if (m.type === "status") void update();
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.strict) {
      settingsVersion++;
      strict = changes.strict.newValue === true;
      syncDocument();
    }
  });
  const version = settingsVersion;
  Promise.all([
    browser.storage.local.get("strict").then((s) => {
      if (settingsVersion === version) strict = s.strict === true;
    }),
    update(),
  ]).finally(() => {
    ready = true;
    syncDocument();
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) void update();
  });
})();
