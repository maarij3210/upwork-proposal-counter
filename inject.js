// Runs inside the Upwork page itself (MAIN world) so it can see the data
// Upwork loads. It never sends anything anywhere: it only reads what the
// page already received and passes it to content.js via window.postMessage.
(() => {
  if (window.__UPC_INSTALLED__) return;
  window.__UPC_INSTALLED__ = true;

  const TAG = "[Upwork Proposal Count]";
  const KEY = "totalApplicants";
  const FIELDS = [
    "totalApplicants",
    "totalHired",
    "totalInvitedToInterview",
    "invitationsSent",
    "unansweredInvites",
    "numberOfPositionsToHire",
    "lastBuyerActivity",
  ];

  const found = []; // everything we found, for debugging: window.__UPC_DEBUG()
  window.__UPC_DEBUG = () => {
    console.log(TAG, "found so far:", found);
    return found;
  };

  function report(activity, jobId, source) {
    if (!activity || typeof activity[KEY] !== "number") return;
    const entry = { activity, jobId: normId(jobId), source, at: Date.now() };
    found.push(entry);
    console.log(TAG, `${activity[KEY]} proposals`, entry);
    window.postMessage({ type: "UPC_DATA", ...entry }, "*");
  }

  function normId(id) {
    if (typeof id !== "string") return null;
    const m = id.match(/~?0?([0-9a-z]{10,})/i);
    return m ? m[1].toLowerCase() : null;
  }

  function pick(obj) {
    const out = {};
    for (const f of FIELDS) if (obj[f] !== undefined) out[f] = obj[f];
    return out;
  }

  // Walk any normal JSON object and report every object holding totalApplicants.
  // Remembers the closest job id (ciphertext) above it, so we know which job it belongs to.
  function walk(node, jobId, source, depth = 0, seen = new Set()) {
    if (!node || typeof node !== "object" || depth > 40 || seen.has(node)) return;
    seen.add(node);
    if (!Array.isArray(node)) {
      const id = node.ciphertext || node.cipherText || node.jobCiphertext || node.jobId;
      if (typeof id === "string" && normId(id)) jobId = id;
      if (typeof node[KEY] === "number") report(pick(node), jobId, source);
    }
    for (const k in node) {
      const v = node[k];
      if (v && typeof v === "object") walk(v, jobId, source, depth + 1, seen);
    }
  }

  // Nuxt 3 stores page data in <script id="__NUXT_DATA__"> as a flat array where
  // object values are indexes into that array. Resolve the fields we need.
  function scanDevalue(arr, source) {
    if (!Array.isArray(arr)) return;
    const val = (i) => (typeof i === "number" ? arr[i] : undefined);
    let jobId = null;
    for (const el of arr) {
      if (!el || typeof el !== "object" || Array.isArray(el)) continue;
      if ("ciphertext" in el && typeof val(el.ciphertext) === "string") jobId = val(el.ciphertext);
    }
    for (const el of arr) {
      if (!el || typeof el !== "object" || Array.isArray(el) || !(KEY in el)) continue;
      const activity = {};
      for (const f of FIELDS) {
        if (!(f in el)) continue;
        let v = val(el[f]);
        if (Array.isArray(v) && typeof v[1] === "string") v = v[1]; // e.g. ["Date","2026-..."]
        activity[f] = v;
      }
      report(activity, jobId, source);
    }
  }

  function handleText(text, source) {
    if (typeof text !== "string" || !text.includes(KEY)) return;
    let parsed = null;
    try { parsed = JSON.parse(text); } catch (_) {}
    if (parsed) {
      if (Array.isArray(parsed) && source.includes("NUXT_DATA")) scanDevalue(parsed, source);
      else walk(parsed, null, source);
      return;
    }
    // Not plain JSON: fall back to a simple text search.
    const re = /"totalApplicants"\s*:\s*(\d+)/g;
    let m;
    while ((m = re.exec(text))) report({ totalApplicants: +m[1] }, null, source + " (text)");
  }

  // 1) Intercept fetch() responses (Upwork's GraphQL/API calls).
  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = async function (...args) {
      const res = await origFetch.apply(this, args);
      try {
        const url = (args[0] && (args[0].url || args[0].toString())) || "";
        const ct = res.headers.get("content-type") || "";
        if (ct.includes("json") || url.includes("graphql") || url.includes("/api/")) {
          res.clone().text().then((t) => handleText(t, "fetch " + url.slice(0, 120))).catch(() => {});
        }
      } catch (_) {}
      return res;
    };
  }

  // 2) Intercept XMLHttpRequest responses.
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__upcUrl = String(url || "");
    this.addEventListener("load", function () {
      try {
        if (this.responseType === "" || this.responseType === "text") {
          handleText(this.responseText, "xhr " + this.__upcUrl.slice(0, 120));
        } else if (this.responseType === "json" && this.response) {
          walk(this.response, null, "xhr " + this.__upcUrl.slice(0, 120));
        }
      } catch (_) {}
    });
    return origOpen.call(this, method, url, ...rest);
  };

  // 3) Read data embedded in the page on first load.
  function scanEmbedded() {
    try {
      const nd = document.getElementById("__NUXT_DATA__");
      if (nd) handleText(nd.textContent, "__NUXT_DATA__");
    } catch (_) {}
    try {
      if (window.__NUXT__) walk(window.__NUXT__, null, "window.__NUXT__");
    } catch (_) {}
    try {
      document.querySelectorAll("script:not([src])").forEach((s) => {
        if (s.id === "__NUXT_DATA__") return;
        const t = s.textContent;
        if (t && t.includes(KEY)) handleText(t, "inline script");
      });
    } catch (_) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scanEmbedded);
  } else {
    scanEmbedded();
  }
  window.addEventListener("load", () => setTimeout(scanEmbedded, 500));

  // content.js asks for a rescan when the URL changes inside the app.
  window.addEventListener("message", (e) => {
    if (e.source === window && e.data && e.data.type === "UPC_RESCAN") scanEmbedded();
  });

  console.log(TAG, "active. Type __UPC_DEBUG() in the console to see what was found.");
})();
