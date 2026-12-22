const $ = (id) => document.getElementById(id);
const inExtension = Boolean(globalThis.browser?.runtime?.id);
let rows = [],
  filter = "",
  running = false,
  stop = false;
const headers = [
  "website",
  "status",
  "key_exchange_group",
  "protocol",
  "details",
  "checked_at",
];
function count() {
  const n = entries().length;
  $("count").textContent = n + (n === 1 ? " entry" : " entries");
}
function entries() {
  return $("sites")
    .value.split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}
function note(msg) {
  $("message").textContent = msg;
}
function draw() {
  for (const status of ["green", "yellow", "unknown"])
    $("num-" + status).textContent = rows.filter(
      (r) => r.status === status,
    ).length;
  document
    .querySelectorAll("[data-filter]")
    .forEach((btn) =>
      btn.setAttribute("aria-pressed", String(filter === btn.dataset.filter)),
    );
  const visible = rows.filter((r) => !filter || r.status === filter);
  $("rows").replaceChildren();
  for (const r of visible) {
    const row = document.createElement("div");
    row.className = "entry";
    const site = document.createElement("div");
    const host = document.createElement("b");
    host.textContent = r.website;
    const details = document.createElement("small");
    details.textContent = r.details;
    site.append(host, details);
    const info = document.createElement("div");
    const badge = document.createElement("span");
    badge.className = "state " + r.status;
    badge.textContent = Keyglass.labels[r.status];
    const group = document.createElement("small");
    group.textContent = [r.protocol, r.key_exchange_group]
      .filter(Boolean)
      .join(" · ");
    info.append(badge, group);
    row.append(site, info);
    $("rows").append(row);
  }
  $("empty").hidden = visible.length > 0;
  $("empty").querySelector("h3").textContent =
    running && !rows.length
      ? "Checking connections…"
      : filter
        ? "No matching websites"
        : "No results yet";
  $("empty").querySelector("p").textContent = filter
    ? "Select the same filter again to show all results."
    : "Run a scan to see each website’s connection status.";
  $("reportcount").textContent =
    visible.length +
    (filter ? " of " + rows.length : "") +
    (rows.length === 1 ? " website" : " websites");
  $("export").disabled = !rows.length;
}
async function run() {
  if (running) {
    stop = true;
    $("run").disabled = true;
    $("run").querySelector("span").textContent = "Finishing current check…";
    return;
  }
  if (!inExtension) {
    note(
      "Load Keyglass as an extension to run a live scan. You can open an exported CSV here.",
    );
    return;
  }
  const lines = entries();
  if (!lines.length) {
    note("Add at least one website to scan.");
    $("sites").focus();
    return;
  }
  running = true;
  stop = false;
  rows = [];
  filter = "";
  draw();
  $("sites").disabled = $("import").disabled = $("open").disabled = true;
  $("run").querySelector("span").textContent = "Stop scan";
  try {
    for (const [index, line] of lines.entries()) {
      if (stop) break;
      let website, info;
      try {
        if (/^http:\/\//i.test(line)) {
          website = new URL(line).origin;
          info = Keyglass.unknown(
            "HTTP has no TLS key exchange. Enter an HTTPS URL to check that endpoint.",
          );
        } else {
          website = Keyglass.originOf(line);
          note(
            "Checking " +
              (index + 1) +
              " of " +
              lines.length +
              " · " +
              new URL(website).host,
          );
          info = await browser.runtime.sendMessage({
            type: "scan-one",
            origin: website,
          });
        }
        if (!info || !Object.hasOwn(Keyglass.labels, info.status))
          throw Error("Browser diagnostics are unavailable.");
      } catch (e) {
        website ||= "Invalid entry " + (index + 1);
        info = Keyglass.unknown(
          website.startsWith("Invalid entry")
            ? "Use a hostname or HTTPS URL without credentials."
            : e.message,
        );
      }
      rows.push({
        website,
        status: info.status,
        key_exchange_group: info.group || "",
        protocol: info.protocol || "",
        details: info.reason,
        checked_at: new Date().toISOString(),
      });
      draw();
    }
    note(
      stop
        ? "Scan stopped. Completed results are available."
        : "Scan complete. Export the CSV to keep your results.",
    );
  } finally {
    running = false;
    $("sites").disabled =
      $("import").disabled =
      $("open").disabled =
      $("run").disabled =
        false;
    $("run").querySelector("span").textContent = "Run scan";
    draw();
  }
}
if (inExtension) {
  browser.runtime.onMessage.addListener((m, sender) => {
    if (sender.id !== browser.runtime.id || m.type !== "probe-fetch" || !running)
      return;
    let url;
    try {
      url = Keyglass.originOf(m.url) + "/";
    } catch {
      return;
    }
    if (url !== m.url) return;
    fetch(url, {
      method: "HEAD",
      credentials: "omit",
      redirect: "manual",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(15000),
    }).catch((error) =>
      browser.runtime
        .sendMessage({
          type: "probe-failed",
          url,
          timedOut: error.name === "TimeoutError",
        })
        .catch(() => {}),
    );
  });
}
$("sites").addEventListener("input", count);
$("run").onclick = run;
$("import").onclick = () => $("listfile").click();
$("open").onclick = () => $("csvfile").click();
$("listfile").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 1024 * 1024)
      throw Error("Choose a text file smaller than 1 MB.");
    $("sites").value = await file.text();
    count();
    note("List imported. Ready to scan.");
  } catch (err) {
    note(err.message);
  }
  e.target.value = "";
};
function exportCell(value) {
  // Escape formulas as well as CSV punctuation for spreadsheet readers.
  let s = String(value ?? "");
  if (/^[\s]*[=+@-]|^[\t\r\n]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
$("export").onclick = () => {
  const csv = [headers, ...rows.map((r) => headers.map((h) => r[h]))]
    .map((row) => row.map(exportCell).join(","))
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download =
    "keyglass-results-" + new Date().toISOString().slice(0, 10) + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
function parseCsv(text) {
  const data = [];
  let row = [],
    cell = "",
    quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((c === "\r" || c === "\n") && !quoted) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      data.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (quoted) throw Error("The CSV has an unfinished quoted field.");
  if (row.length || cell.length) {
    row.push(cell);
    data.push(row);
  }
  if (JSON.stringify(data.shift()) !== JSON.stringify(headers))
    throw Error("Choose a CSV exported by Keyglass.");
  return data.map((values) => {
    if (
      values.length !== headers.length ||
      !Object.hasOwn(Keyglass.labels, values[1])
    )
      throw Error(
        "A row in this report has an invalid status or column count.",
      );
    return Object.fromEntries(headers.map((h, i) => [h, values[i]]));
  });
}
$("csvfile").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 8 * 1024 * 1024)
      throw Error("Choose a report smaller than 8 MB.");
    rows = parseCsv(await file.text());
    filter = "";
    draw();
    note("Opened saved results from " + file.name + ".");
  } catch (err) {
    note(err.message);
  }
  e.target.value = "";
};
document.querySelectorAll("[data-filter]").forEach(
  (btn) =>
    (btn.onclick = () => {
      filter = filter === btn.dataset.filter ? "" : btn.dataset.filter;
      draw();
    }),
);
function showDialog(name) {
  $("guideContent").hidden = name !== "guide";
  $("settingsContent").hidden = name !== "settings";
  $("dialog").setAttribute(
    "aria-label",
    name === "guide" ? "Badge guide" : "Password protection",
  );
  $("dialog").showModal();
}
$("guide").onclick = () => showDialog("guide");
$("settings").onclick = async () => {
  if (inExtension)
    $("strict").checked =
      (await browser.storage.local.get("strict")).strict === true;
  showDialog("settings");
};
$("strict").disabled = !inExtension;
$("strict").onchange = () =>
  browser.storage.local.set({ strict: $("strict").checked });
$("dialog").querySelector(".close").onclick = () => $("dialog").close();
$("dialog").onclick = (e) => {
  if (e.target === $("dialog")) {
    const r = $("dialog").getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      $("dialog").close();
  }
};
function radar() {
  const canvas = $("radar"),
    r = canvas.getBoundingClientRect(),
    dpr = window.devicePixelRatio || 1;
  canvas.width = r.width * dpr;
  canvas.height = r.height * dpr;
  const c = canvas.getContext("2d");
  c.scale(dpr, dpr);
  const w = r.width,
    h = r.height,
    x = w * 0.64,
    y = h * 0.56,
    scale = h / 195;
  c.translate(x, y);
  c.scale(scale, scale);
  c.lineWidth = 0.7;
  c.strokeStyle = "#426251";
  for (let i = -500; i < 500; i += 20)
    for (let j = -150; j < 150; j += 20) {
      c.fillStyle = "#94b89649";
      c.fillRect(i, j, 1, 1);
    }
  const beam = c.createConicGradient(-Math.PI * 0.54, 0, 0);
  beam.addColorStop(0, "#b2f37652");
  beam.addColorStop(0.001, "#b2f37600");
  beam.addColorStop(0.85, "#b2f37600");
  beam.addColorStop(1, "#b2f37652");
  c.fillStyle = beam;
  c.beginPath();
  c.arc(0, 0, 126, 0, 2 * Math.PI);
  c.fill();
  for (const radius of [25, 51, 76, 100, 126, 151]) {
    c.beginPath();
    c.arc(0, 0, radius, 0, Math.PI * 2);
    c.stroke();
  }
  for (let i = 0; i < 72; i++) {
    const a = (i * Math.PI) / 36;
    c.beginPath();
    c.moveTo(126 * Math.cos(a), 126 * Math.sin(a));
    const end = i % 6 === 0 ? 134 : 129;
    c.lineTo(end * Math.cos(a), end * Math.sin(a));
    c.stroke();
  }
  c.strokeStyle = "#a5ca8850";
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4;
    c.beginPath();
    c.moveTo(-150 * Math.cos(a), -150 * Math.sin(a));
    c.lineTo(150 * Math.cos(a), 150 * Math.sin(a));
    c.stroke();
  }
  c.strokeStyle = "#cdf78e";
  c.lineWidth = 1.4;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(-16, -125);
  c.stroke();
  for (const [px, py, size] of [
    [-45, -27, 3],
    [54, 37, 3],
    [-88, 23, 2],
    [29, -70, 2],
    [0, 0, 3],
  ]) {
    c.strokeStyle = "#c5ed8999";
    c.beginPath();
    c.arc(px, py, size + 4, 0, 2 * Math.PI);
    c.stroke();
    c.fillStyle = "#d2f49d";
    c.beginPath();
    c.arc(px, py, size, 0, 2 * Math.PI);
    c.fill();
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const fade = c.createLinearGradient(0, 0, w * 0.4, 0);
  fade.addColorStop(0, "#112e27");
  fade.addColorStop(1, "#112e2700");
  c.fillStyle = fade;
  c.fillRect(0, 0, w, h);
}
new ResizeObserver(radar).observe($("radar"));
draw();
count();
