importScripts("core.js");
const sessions = new Map();
const navigations = new Map();
const cancelled = new Set();
const probes = new Map();
const unknown = Keyglass.unknown;
const action = chrome.action;
function quiet(promise) {
  promise.catch(() => {});
}
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function defaultBadge() {
  quiet(action.setBadgeText({ text: "?" }));
  quiet(action.setBadgeBackgroundColor({ color: "#657279" }));
}
chrome.runtime.onInstalled.addListener(defaultBadge);
chrome.runtime.onStartup.addListener(defaultBadge);
async function badge(tabId, result) {
  const colors = { green: "#24865a", yellow: "#edbe43", unknown: "#657279" };
  const text = { green: "PQ", yellow: "TLS", unknown: "?" };
  await Promise.all([
    action.setBadgeText({ tabId, text: text[result.status] }),
    action.setBadgeBackgroundColor({ tabId, color: colors[result.status] }),
    action.setTitle({
      tabId,
      title:
        "Keyglass · " +
        Keyglass.labels[result.status] +
        (result.group ? " · " + result.group : ""),
    }),
  ]);
}
function attach(tabId) {
  if (sessions.has(tabId)) return sessions.get(tabId).ready;
  const s = { documents: new Map(), cached: new Set(), attached: false };
  sessions.set(tabId, s);
  s.ready = (async () => {
    try {
      await chrome.debugger.attach({ tabId }, "1.3");
      s.attached = true;
      // Downloads, cancelled navigations and stalled handshakes may never commit.
      s.expiry = setTimeout(() => quiet(detach(tabId, s)), 20000);
      await chrome.debugger.sendCommand({ tabId }, "Network.enable", {
        maxPostDataSize: 0,
        maxTotalBufferSize: 1,
        maxResourceBufferSize: 1,
      });
      return s;
    } catch (e) {
      clearTimeout(s.expiry);
      if (s.attached) await chrome.debugger.detach({ tabId }).catch(() => {});
      if (sessions.get(tabId) === s) sessions.delete(tabId);
      throw e;
    }
  })();
  return s.ready;
}
async function detach(tabId, s) {
  if (sessions.get(tabId) !== s) return;
  clearTimeout(s.expiry);
  sessions.delete(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => {});
}
chrome.debugger.onDetach.addListener(({ tabId }, reason) => {
  clearTimeout(sessions.get(tabId)?.expiry);
  sessions.delete(tabId);
  if (reason === "canceled_by_user") cancelled.add(tabId);
  probes
    .get(tabId)
    ?.finish(unknown("The diagnostic session was disconnected."));
});
chrome.debugger.onEvent.addListener(({ tabId }, name, event) => {
  const s = sessions.get(tabId);
  if (name === "Network.requestServedFromCache") {
    s?.cached.add(event.requestId);
    return;
  }
  if (name !== "Network.responseReceived") return;
  const measured = () =>
    s?.cached.has(event.requestId)
      ? unknown("The browser served this response from cache.")
      : Keyglass.fromResponse(event.response);
  const probe = probes.get(tabId);
  if (probe && event.type === "Fetch" && event.response.url === probe.url) {
    probe.finish(measured());
    return;
  }
  if (event.type !== "Document") return;
  if (!s) return;
  if (s.documents.size > 40) s.documents.clear();
  s.documents.set(event.loaderId, {
    origin: new URL(event.response.url).origin,
    result: measured(),
  });
});
async function current(tabId) {
  return chrome.webNavigation.getFrame({ tabId, frameId: 0 }).catch(() => null);
}
async function record(tabId, doc, result) {
  if ((await current(tabId))?.documentId !== doc) return;
  await chrome.storage.session.set({ ["tab" + tabId]: { doc, result } });
  if ((await current(tabId))?.documentId !== doc) return;
  await badge(tabId, result);
  quiet(chrome.tabs.sendMessage(tabId, { type: "status", doc, result }));
}
chrome.webNavigation.onBeforeNavigate.addListener((d) => {
  if (d.frameId !== 0) return;
  navigations.set(d.tabId, (navigations.get(d.tabId) || 0) + 1);
  quiet(badge(d.tabId, unknown()));
  if (d.url.startsWith("https://") && !cancelled.has(d.tabId))
    quiet(attach(d.tabId));
});
async function inspect(d) {
  const id = d.tabId,
    gen = navigations.get(id);
  let result = unknown(
    d.url.startsWith("http:")
      ? "HTTP has no encrypted TLS connection."
      : "The browser did not expose this page’s handshake. Reload and check to try again.",
  );
  const s = sessions.get(id);
  if (s && d.url.startsWith("https://")) {
    try {
      await s.ready;
      // The loader ID binds the observation to this document, including after redirects.
      for (const ms of [0, 60, 180]) {
        if (ms) await delay(ms);
        if (navigations.get(id) !== gen) return;
        const tree = await chrome.debugger.sendCommand(
          { tabId: id },
          "Page.getFrameTree",
        );
        const frame = tree.frameTree.frame,
          evidence = s.documents.get(frame.loaderId);
        if (
          evidence &&
          evidence.origin === new URL(d.url).origin &&
          !frame.unreachableUrl
        ) {
          result = evidence.result;
          break;
        }
      }
    } catch {
      result = unknown("Browser diagnostics were unavailable.");
    }
  }
  if (navigations.get(id) !== gen) return;
  if (s) await detach(id, s);
  await record(id, d.documentId, result);
}
chrome.webNavigation.onCommitted.addListener((d) => {
  if (d.frameId === 0 && /^https?:/.test(d.url)) quiet(inspect(d));
});
chrome.webNavigation.onErrorOccurred.addListener((d) => {
  if (d.frameId !== 0 || d.error === "net::ERR_ABORTED") return;
  const s = sessions.get(d.tabId);
  if (s) quiet(detach(d.tabId, s));
  quiet(chrome.storage.session.remove("tab" + d.tabId));
  quiet(badge(d.tabId, unknown()));
});
chrome.tabs.onRemoved.addListener((id) => {
  sessions.delete(id);
  navigations.delete(id);
  cancelled.delete(id);
  probes.get(id)?.finish(unknown("Scanner closed."));
  quiet(chrome.storage.session.remove("tab" + id));
});
async function pageStatus(id) {
  const frame = await current(id);
  const stored = (await chrome.storage.session.get("tab" + id))["tab" + id];
  return {
    doc: frame?.documentId || "",
    result:
      stored && stored.doc === frame?.documentId
        ? stored.result
        : unknown("No verified handshake is available for this page."),
  };
}
function scannerMessage(m, sender) {
  return (
    sender.url === chrome.runtime.getURL("scanner.html") &&
    Number.isInteger(sender.tab?.id)
  );
}
async function probe(tabId, origin) {
  const url = Keyglass.originOf(origin) + "/";
  if (probes.has(tabId)) return unknown("Another check is in progress.");
  let session, timer;
  const response = new Promise((resolve) =>
    probes.set(tabId, { url, finish: resolve }),
  );
  try {
    session = await attach(tabId);
    timer = setTimeout(
      () =>
        probes
          .get(tabId)
          ?.finish(
            unknown("The site timed out or did not expose TLS details."),
          ),
      18000,
    );
    quiet(
      chrome.tabs
        .sendMessage(tabId, { type: "probe-fetch", url })
        .catch(() => {}),
    );
    return await response;
  } catch {
    return unknown(
      "Browser diagnostics are unavailable. Close DevTools on the scanner and retry.",
    );
  } finally {
    clearTimeout(timer);
    probes.delete(tabId);
    if (session) await detach(tabId, session);
  }
}
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  let job;
  if (m.type === "page-status" && sender.tab) job = pageStatus(sender.tab.id);
  else if (
    m.type === "popup-status" &&
    sender.url === chrome.runtime.getURL("popup.html")
  )
    job = pageStatus(m.tabId);
  else if (
    m.type === "reload" &&
    sender.url === chrome.runtime.getURL("popup.html")
  ) {
    cancelled.delete(m.tabId);
    job = attach(m.tabId)
      .then(() => chrome.tabs.reload(m.tabId, { bypassCache: true }))
      .then(() => ({ ok: true }))
      .catch(() => ({ ok: false }));
  } else if (m.type === "scan-one" && scannerMessage(m, sender))
    job = probe(sender.tab.id, m.origin);
  else if (m.type === "probe-failed" && scannerMessage(m, sender)) {
    const p = probes.get(sender.tab.id);
    if (p?.url === m.url)
      p.finish(
        unknown(
          m.timedOut
            ? "The site did not respond within 15 seconds."
            : "The connection failed or the browser blocked the request.",
        ),
      );
    return;
  } else return;
  job.then(reply, () =>
    reply({
      result: unknown(),
      status: "unknown",
      reason: "Browser diagnostics were unavailable.",
    }),
  );
  return true;
});
