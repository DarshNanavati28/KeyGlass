const requests = new Map();
const scans = new Map();
const web = { urls: ["http://*/*", "https://*/*"], types: ["main_frame"] };
const scannerUrl = browser.runtime.getURL("scanner.html");
const popupUrl = browser.runtime.getURL("popup.html");
const extensionOrigin = browser.runtime.getURL("");
const unknown = Keyglass.unknown;
async function badge(tabId, result) {
  const colors = { green: "#24865a", yellow: "#edbe43", unknown: "#657279" };
  await Promise.all([
    browser.action.setBadgeText({
      tabId,
      text: { green: "PQ", yellow: "TLS", unknown: "?" }[result.status],
    }),
    browser.action.setBadgeBackgroundColor({
      tabId,
      color: colors[result.status],
    }),
    browser.action.setTitle({
      tabId,
      title: "Keyglass · " + Keyglass.labels[result.status],
    }),
  ]).catch(() => {});
}
browser.webRequest.onBeforeRequest.addListener((d) => {
  requests.set(d.tabId, { id: d.requestId });
  void badge(d.tabId, unknown());
}, web);
browser.webRequest.onHeadersReceived.addListener(
  async (d) => {
    const entry = requests.get(d.tabId);
    const isPage = d.type === "main_frame" && entry?.id === d.requestId;
    const mine = (d.originUrl || d.documentUrl || "").startsWith(
      extensionOrigin,
    );
    const scan =
      d.type === "xmlhttprequest" &&
      d.method === "HEAD" &&
      mine &&
      scans.get(d.url);
    if (!isPage && !scan) return;
    let result = unknown();
    try {
      const info = await browser.webRequest.getSecurityInfo(d.requestId, {});
      if (
        !d.fromCache &&
        info.state === "secure" &&
        !info.isUntrusted &&
        !info.isDomainMismatch &&
        !info.isNotValidAtThisTime
      )
        result = Keyglass.classify(info.keaGroupName, info.protocolVersion);
    } catch {}
    if (isPage) {
      entry.url = d.url.split("#")[0];
      entry.result = result;
    }
    if (scan) scan.result = result;
  },
  { urls: ["https://*/*"], types: ["main_frame", "xmlhttprequest"] },
  ["blocking"],
);
browser.webNavigation.onCommitted.addListener(async (d) => {
  if (d.frameId !== 0) return;
  const entry = requests.get(d.tabId);
  requests.delete(d.tabId);
  const result =
    entry?.url === d.url.split("#")[0]
      ? entry.result
      : unknown(
          d.url.startsWith("http:")
            ? "HTTP has no encrypted TLS connection."
            : "No verified handshake was captured for this document.",
        );
  if (!d.documentId) return;
  await browser.storage.session.set({
    ["tab" + d.tabId]: { doc: d.documentId, result },
  });
  const current = await browser.webNavigation
    .getFrame({ tabId: d.tabId, frameId: 0 })
    .catch(() => null);
  if (current?.documentId !== d.documentId) return;
  await badge(d.tabId, result);
  browser.tabs.sendMessage(d.tabId, { type: "status" }).catch(() => {});
});
browser.webRequest.onErrorOccurred.addListener((d) => {
  if (requests.get(d.tabId)?.id === d.requestId) requests.delete(d.tabId);
}, web);
browser.tabs.onRemoved.addListener((id) => {
  requests.delete(id);
  browser.storage.session.remove("tab" + id);
});
async function pageStatus(id) {
  const frame = await browser.webNavigation
    .getFrame({ tabId: id, frameId: 0 })
    .catch(() => null);
  const saved = (await browser.storage.session.get("tab" + id))["tab" + id];
  return saved?.doc && saved.doc === frame?.documentId
    ? saved
    : { result: unknown() };
}
async function scan(origin) {
  const url = Keyglass.originOf(origin) + "/";
  const existing = scans.get(url);
  if (existing) return existing.done;
  const job = { result: unknown() };
  scans.set(url, job);
  job.done = (async () => {
    try {
      await fetch(url, {
        method: "HEAD",
        credentials: "omit",
        redirect: "manual",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(15000),
      });
      return job.result;
    } catch {
      return unknown("The connection failed or timed out.");
    } finally {
      scans.delete(url);
    }
  })();
  return job.done;
}
browser.runtime.onMessage.addListener((m, sender) => {
  if (m.type === "page-status" && sender.tab) return pageStatus(sender.tab.id);
  if (m.type === "popup-status" && sender.url === popupUrl)
    return pageStatus(m.tabId);
  if (m.type === "reload" && sender.url === popupUrl)
    return browser.tabs.reload(m.tabId, { bypassCache: true }).then(
      () => ({ ok: true }),
      () => ({ ok: false }),
    );
  if (m.type === "scan-one" && sender.url === scannerUrl) return scan(m.origin);
});
