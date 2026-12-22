(async () => {
  const el = (id) => document.getElementById(id);
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  let supported = false;
  try {
    const url = new URL(tab.url);
    supported = ["http:", "https:"].includes(url.protocol);
    el("host").textContent = supported ? url.host : "Browser page";
  } catch {
    el("host").textContent = "Current page";
  }
  const read = async () => {
    const answer = await browser.runtime
      .sendMessage({ type: "popup-status", tabId: tab.id })
      .catch(() => null);
    const r = answer?.result || Keyglass.unknown();
    el("badge").className = "state " + r.status;
    el("badge").textContent = { green: "PQ", yellow: "TLS", unknown: "?" }[
      r.status
    ];
    el("label").textContent = Keyglass.labels[r.status];
    el("group").textContent = [r.protocol, r.group].filter(Boolean).join(" · ");
    el("reason").textContent = supported
      ? r.reason
      : "Open an HTTP or HTTPS website to check its connection.";
  };
  await read();
  el("retry").disabled = !supported;
  el("retry").onclick = async () => {
    el("retry").disabled = true;
    const r = await browser.runtime.sendMessage({
      type: "reload",
      tabId: tab.id,
    });
    if (r?.ok) window.close();
    else {
      el("retry").disabled = false;
      el("reason").textContent =
        "Diagnostics are busy or blocked. Close DevTools for this tab and try again.";
    }
  };
  browser.storage.onChanged.addListener((_, area) => {
    if (area === "session") void read();
  });
  el("strict").checked =
    (await browser.storage.local.get("strict")).strict === true;
  el("strict").onchange = () =>
    browser.storage.local.set({ strict: el("strict").checked });
  el("scanner").onclick = () =>
    browser.tabs.create({ url: browser.runtime.getURL("scanner.html") });
})();
