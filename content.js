// Shows the numbers found by inject.js in a small card to the right of the
// job title. The card lives on <body> (never inside Upwork's own page
// structure) and is positioned over the empty space next to the title; the
// title block gets right padding so long titles wrap before the card.
(() => {
  const TAG = "[Upwork Proposal Count]";
  const CARD_W = 128;
  const GAP = 16;

  const byJob = new Map(); // jobId -> activity
  let latest = null;       // most recent activity, used when the job id is unknown
  let lastUrl = location.href;
  let pageStart = Date.now();
  let closed = false;      // user clicked × on this job
  let padded = null;       // title block we added padding to: { el, pr, mh }

  function safeDecode(s) {
    try { return decodeURIComponent(s); } catch (_) { return s; }
  }
  const urlJobId = () => {
    const m = safeDecode(safeDecode(location.href)).match(/~0?([0-9a-z]{10,})/i);
    return m ? m[1].toLowerCase() : null;
  };
  const onJobPage = () => /\/jobs\/|\/details\/|job-details|~0[0-9a-z]{10,}/i.test(location.href);

  function current() {
    const id = urlJobId();
    if (id && byJob.has(id)) return byJob.get(id);
    return latest && latest.at >= pageStart ? latest.activity : null;
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.type !== "UPC_DATA") return;
    const { activity, jobId, at } = e.data;
    if (jobId) byJob.set(jobId, activity);
    latest = { activity, at };
    safeRender();
  });

  function ago(iso) {
    const t = Date.parse(iso);
    if (isNaN(t)) return null;
    const min = Math.round((Date.now() - t) / 60000);
    if (min < 1) return "now";
    if (min < 60) return `${min}m ago`;
    const h = Math.round(min / 60);
    if (h < 48) return `${h}h ago`;
    return `${Math.round(h / 24)}d ago`;
  }

  function card() {
    let p = document.getElementById("upc-panel");
    if (!p) {
      p = document.createElement("div");
      p.id = "upc-panel";
      p.innerHTML = `<div class="upc-head"><span>Proposals</span><button class="upc-x" title="Hide">&times;</button></div><div class="upc-body"></div>`;
      p.querySelector(".upc-x").onclick = () => { closed = true; removeCard(); };
    }
    if (!p.isConnected) document.body.appendChild(p);
    return p;
  }

  function removeCard() {
    const p = document.getElementById("upc-panel");
    if (p) p.remove();
    unpad();
  }

  function unpad() {
    if (!padded) return;
    try {
      padded.el.style.paddingRight = padded.pr;
      padded.el.style.minHeight = padded.mh;
    } catch (_) {}
    padded = null;
  }

  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
  };

  // The job title: the biggest visible heading, searched first inside an open
  // job-details panel/dialog, otherwise in the whole page.
  function findTitle() {
    const roots = [
      ...document.querySelectorAll('[role="dialog"], .air3-slider, .air3-slider-content, [class*="job-details"]'),
    ].filter(visible);
    roots.push(document);
    for (const root of roots) {
      let best = null, bestSize = 0;
      root.querySelectorAll("h1, h2, h3, h4").forEach((h) => {
        if (h.closest("#upc-panel")) return;
        const text = (h.textContent || "").trim();
        if (text.length < 8 || /^(summary|about the client|activity on this job|skills and expertise|skills and experience)$/i.test(text)) return;
        if (!visible(h)) return;
        const size = parseFloat(getComputedStyle(h).fontSize) || 0;
        if (size > bestSize) { best = h; bestSize = size; }
      });
      if (best) return best;
    }
    return null;
  }

  // Block to pad: the title's parent (title + "Posted … ago"), unless that
  // parent is huge (then just the title itself).
  function titleBlock(title) {
    const parent = title.parentElement;
    if (parent && parent !== document.body && parent.getBoundingClientRect().height < 300) return parent;
    return title;
  }

  // Top edge of the area the title scrolls in (so the card hides under the
  // panel's top bar instead of floating over it).
  function scrollTop(el) {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const oy = getComputedStyle(a).overflowY;
      if ((oy === "auto" || oy === "scroll") && a.scrollHeight > a.clientHeight) return a.getBoundingClientRect().top;
    }
    return 0;
  }

  function floating(p) {
    unpad();
    p.classList.add("upc-floating");
    p.classList.remove("upc-docked");
    p.style.left = p.style.top = "";
    p.style.display = "";
  }

  function position() {
    const p = document.getElementById("upc-panel");
    if (!p || !p.isConnected) return;
    const title = findTitle();
    if (!title) return floating(p);
    const block = titleBlock(title);
    const br = block.getBoundingClientRect();
    if (br.width < CARD_W + 200) return floating(p); // too narrow: don't squash the title

    if (!padded || padded.el !== block) {
      unpad();
      padded = { el: block, pr: block.style.paddingRight, mh: block.style.minHeight };
      const basePad = parseFloat(getComputedStyle(block).paddingRight) || 0;
      block.style.paddingRight = basePad + CARD_W + GAP + "px";
    }
    p.classList.add("upc-docked");
    p.classList.remove("upc-floating");

    const tr = title.getBoundingClientRect();
    const r = block.getBoundingClientRect();
    // Keep the next section (e.g. "Summary") below the card.
    const need = Math.ceil(tr.top - r.top + p.offsetHeight + 8);
    if (r.height < need) block.style.minHeight = need + "px";

    const top = tr.top;
    p.style.left = Math.round(r.right - CARD_W) + "px";
    p.style.top = Math.round(top) + "px";
    p.style.display = top < scrollTop(block) - 4 || top > window.innerHeight ? "none" : "";
  }

  function row(label, value) {
    if (value === undefined || value === null || value === "") return "";
    return `<div class="upc-row"><span>${label}</span><b>${value}</b></div>`;
  }

  function render() {
    if (closed || !onJobPage()) return removeCard();
    const a = current();
    const p = card();
    const body = p.querySelector(".upc-body");
    let html;
    if (a) {
      html =
        `<div class="upc-big">${a.totalApplicants}</div>` +
        row("Interviewing", a.totalInvitedToInterview) +
        row("Invites", a.invitationsSent) +
        row("Unanswered", a.unansweredInvites) +
        row("Hired", a.totalHired) +
        row("To hire", a.numberOfPositionsToHire) +
        row("Active", a.lastBuyerActivity ? ago(a.lastBuyerActivity) : null);
      addInline(a.totalApplicants);
    } else {
      html = Date.now() - pageStart < 8000
        ? `<div class="upc-msg">Loading…</div>`
        : `<div class="upc-msg">Not found. Reload (F5).</div>`;
    }
    if (body.innerHTML !== html) body.innerHTML = html;
    position();
  }

  function safeRender() {
    try {
      render();
    } catch (err) {
      console.warn(TAG, "display error", err);
      try { const p = card(); floating(p); } catch (_) {}
    }
  }

  // Put "(exact: N)" next to Upwork's "Proposals:" line.
  function addInline(n) {
    try {
      document.querySelectorAll(".upc-inline").forEach((el) => {
        if (el.dataset.n !== String(n)) el.remove();
      });
      if (document.querySelector(".upc-inline")) return;
      for (const el of document.querySelectorAll("li, span, div, p, strong")) {
        if (el.closest("#upc-panel") || el.children.length > 3) continue;
        const t = (el.textContent || "").trim();
        if (/^Proposals:?\s*/i.test(t) && t.length < 40) {
          const s = document.createElement("span");
          s.className = "upc-inline";
          s.dataset.n = String(n);
          s.textContent = ` (exact: ${n})`;
          el.appendChild(s);
          break;
        }
      }
    } catch (_) {}
  }

  // Follow the title while the page or the job panel scrolls.
  let raf = 0;
  const onMove = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      try { position(); } catch (_) {}
    });
  };
  window.addEventListener("scroll", onMove, true);
  window.addEventListener("resize", onMove);

  // Upwork changes pages without reloading: watch the URL.
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      pageStart = Date.now();
      closed = false;
      unpad();
      document.querySelectorAll(".upc-inline").forEach((el) => el.remove());
      window.postMessage({ type: "UPC_RESCAN" }, "*");
    }
    safeRender();
  }, 1000);

  safeRender();
  console.log(TAG, "display ready");
})();
