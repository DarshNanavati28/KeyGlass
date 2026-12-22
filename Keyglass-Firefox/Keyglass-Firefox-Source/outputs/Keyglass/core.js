const Keyglass = (() => {
  const labels = {
    green: "Post-quantum",
    yellow: "Classical",
    unknown: "Unverified",
  };
  const pq = new Set([
    "x25519mlkem768",
    // Firefox/NSS spells the same negotiated group in reverse order.
    "mlkem768x25519",
    "secp256r1mlkem768",
    "secp384r1mlkem1024",
  ]);
  const classic = new Set([
    "x25519",
    "x448",
    "p256",
    "p384",
    "p521",
    "prime256v1",
    "secp256r1",
    "secp384r1",
    "secp521r1",
    "ffdhe2048",
    "ffdhe3072",
    "ffdhe4096",
    "ffdhe6144",
    "ffdhe8192",
  ]);
  function unknown(
    reason = "The browser did not report a verified key exchange.",
  ) {
    return { status: "unknown", group: "", protocol: "", reason };
  }
  function classify(group, protocol) {
    const key = (group || "").toLowerCase().replace(/[-_ ]/g, "");
    const status = pq.has(key)
      ? "green"
      : classic.has(key)
        ? "yellow"
        : "unknown";
    const reasons = {
      green:
        "This connection negotiated a recognized hybrid post-quantum group.",
      yellow: "This connection negotiated a classical key-exchange group.",
      unknown: "The group is missing or is outside the recognized list.",
    };
    return {
      status,
      group: group || "",
      protocol: protocol || "",
      reason: reasons[status],
    };
  }
  function fromResponse(r) {
    if (
      !r.url.startsWith("https://") ||
      r.securityState !== "secure" ||
      r.fromDiskCache ||
      r.fromServiceWorker ||
      r.fromPrefetchCache
    )
      return unknown(
        "No verified network handshake was available for this response.",
      );
    return classify(
      r.securityDetails?.keyExchangeGroup,
      r.securityDetails?.protocol,
    );
  }
  function originOf(input) {
    const raw = input.trim();
    if (!raw || /[\s\\]/.test(raw))
      throw Error("Enter a hostname or HTTPS URL.");
    const url = new URL(raw.includes("://") ? raw : "https://" + raw);
    if (url.protocol !== "https:" || url.username || url.password)
      throw Error("Use an HTTPS origin without credentials.");
    return url.origin;
  }
  return { labels, unknown, classify, fromResponse, originOf };
})();
