/**
 * Chess Tiers — Popup Controller
 */
(() => {
  "use strict";

  const Dist = globalThis.ChessTiersDistributions;
  const ARS = globalThis.ChessTiersARS;

  const DEFAULT_SETTINGS = {
    enabled: true,
    calcMode: "ars",
    datasetId: Dist.DEFAULT_DATASET_ID,
    includeDaily: true,
    hideOriginalRating: true,
    promotionSound: true,
    promotionAnimation: true,
    replaceChatRatings: true,
    showHoverCard: true,
    showListTiers: true,
    replaceProfileRatings: true,
  };

  let state = { ...DEFAULT_SETTINGS };

  const elEnabled = document.getElementById("opt-enabled");
  const toggleIds = [
    "hideOriginalRating",
    "showHoverCard",
    "replaceChatRatings",
    "promotionAnimation",
    "promotionSound",
    "replaceProfileRatings",
    "showListTiers",
  ];
  const btnClearCache = document.getElementById("btn-clear-cache");
  const elStatusMsg = document.getElementById("status-msg");

  // Tabs
  const tabs = Array.from(document.querySelectorAll(".tab"));
  const panels = {
    settings: document.getElementById("panel-settings"),
    lookup: document.getElementById("panel-lookup"),
    table: document.getElementById("panel-table"),
  };

  tabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      tabs.forEach((b) => {
        const active = b.dataset.tab === target;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      Object.entries(panels).forEach(([k, p]) => {
        p.classList.toggle("active", k === target);
      });
      if (target === "table") renderTierTable();
    });
  });

  function saveSetting(patch) {
    state = { ...state, ...patch };
    chrome.storage.sync.set(patch);

  }

  function syncUiFromState() {
    elEnabled.checked = Boolean(state.enabled);
    toggleIds.forEach((key) => {
      const input = document.getElementById(`opt-${key}`);
      if (input) input.checked = Boolean(state[key]);
    });

    renderTierTable();
  }

  // Event bindings
  elEnabled.addEventListener("change", () => {
    saveSetting({ enabled: elEnabled.checked });
  });

  document.getElementById('btn-preview').addEventListener('click',()=>window.open('preview.html','_blank'));

  toggleIds.forEach((key) => {
    const input = document.getElementById(`opt-${key}`);
    if (!input) return;
    input.addEventListener("change", () => {
      saveSetting({ [key]: input.checked });
    });
  });

  btnClearCache.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "CLEAR_CACHE" }, (resp) => {
      if (chrome.runtime.lastError || !resp || !resp.ok) {
        elStatusMsg.textContent = "Failed to clear cache";
        return;
      }
      elStatusMsg.textContent = `Cleared ${resp.cleared} cached entries`;
      setTimeout(() => {
        elStatusMsg.textContent = "";
      }, 2500);
    });
  });

  // ---------- 18단계 기준표 렌더링 ----------
  function renderTierTable() {
    const ds = ARS.getDataset(state.datasetId);
    const metaEl = document.getElementById("table-meta");
    metaEl.textContent = `${ds.name} · ${ds.source} (${ds.asOf})`;

    const tbody = document.getElementById("tier-table-body");
    tbody.textContent = "";

    const thresholds = ARS.getTierThresholds(state.datasetId);
    for (const t of thresholds) {
      const tr = document.createElement("tr");

      const tdTier = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = "mini-tier";
      badge.dataset.sub = t.sub;
      badge.style.color = t.color;
      badge.textContent = t.label;
      if(globalThis.ChessTiersCrests) badge.insertAdjacentHTML("afterbegin",globalThis.ChessTiersCrests.svg(t,{mono:true}));
      tdTier.appendChild(badge);

      const tdMinPct = document.createElement("td");
      tdMinPct.className = "num";
      tdMinPct.textContent = `${t.minPercentile}%`;

      const tdTop = document.createElement("td");
      tdTop.className = "num";
      tdTop.textContent = `Top ${t.topPercent}%`;

      const tdRapid = document.createElement("td");
      tdRapid.className = "num";
      tdRapid.textContent =
        typeof t.minCtRatingDisplay === "number" ? `${t.minCtRatingDisplay}+` : t.minCtRatingDisplay;
      if (t.isPrdUnverifiedTail) {
        const mark = document.createElement("span");
        mark.className = "unverified-mark";
        mark.textContent = "(approx.)";
        tdRapid.appendChild(mark);
      }

      tr.append(tdTier, tdMinPct, tdTop, tdRapid);
      tbody.appendChild(tr);
    }
  }

  // ---------- 티어 조회 탭 ----------
  const lookupForm = document.getElementById("lookup-form");
  const lookupInput = document.getElementById("lookup-username");
  const lookupBtn = document.getElementById("btn-lookup");
  const lookupResult = document.getElementById("lookup-result");

  function renderLookupMessage(text) {
    lookupResult.textContent = "";
    const box = document.createElement("div");
    box.className = "empty-state";
    box.textContent = text;
    lookupResult.appendChild(box);
  }

  function renderLookupResult(username, evalRes, fromCache, stale = false) {
    lookupResult.textContent = "";

    const hero = document.createElement("div");
    hero.className = "lookup-hero";

    const badge = document.createElement("div");
    badge.className = "lookup-tier-badge";
    if (evalRes.tier) {
      badge.style.color = evalRes.tier.color;
      badge.textContent = (evalRes.status === "PROVISIONAL" || evalRes.isTierEstimated || stale ? "~" : "") + evalRes.tier.label;
      if(globalThis.ChessTiersCrests) badge.insertAdjacentHTML("afterbegin",globalThis.ChessTiersCrests.svg(evalRes.tier,{mono:true}));
    } else {
      badge.style.color = "#8A91A3";
      badge.textContent = evalRes.status === "PROVISIONAL" ? "PROV" : "UNR";
    }

    const info = document.createElement("div");
    info.className = "lookup-info";

    const ctLine = document.createElement("div");
    ctLine.className = "lookup-ct";
    ctLine.textContent =
      evalRes.tier
        ? `${evalRes.status === "PROVISIONAL" ? "Provisional CT" : "CT Rating"} ${evalRes.ctRatingDisplay}`
        : `${evalRes.status} (${username})`;

    const subLine = document.createElement("div");
    subLine.className = "lookup-sub";
    if (evalRes.tier) {
      const topPct = Math.max(0.01, 100 - evalRes.ctPercentile);
      subLine.textContent = evalRes.status === "PROVISIONAL" ? "Low confidence · provisional tier, not verified" : `Estimated top ${topPct < 1 ? topPct.toFixed(2) : topPct.toFixed(1)}% · Eligible modes: ${evalRes.eligibleCount}${fromCache ? " (cached)" : ""}`;
    } else {
      subLine.textContent = "No active modes meet the eligibility requirements (minimum games, RD ≤ 200, recent activity). Last ratings remain visible below.";
    }

    info.append(ctLine, subLine);
    const reasons = [...(evalRes.estimateReasons || []), ...(stale ? ['Cached data is stale'] : [])];
    if (reasons.length) {
      const reason = document.createElement('div');
      reason.className = 'lookup-sub';
      reason.textContent = reasons.join(' · ');
      info.appendChild(reason);
    }

    if (evalRes.status === "QUALIFIED" && !evalRes.isTierEstimated && !stale && evalRes.nextTier && evalRes.pointsToNextTier !== null) {
      const nextLine = document.createElement("div");
      nextLine.className = "lookup-next";
      nextLine.textContent = `Next tier ${evalRes.nextTier.label}: +${evalRes.pointsToNextTier} points`;
      info.appendChild(nextLine);
    }

    hero.append(badge, info);
    lookupResult.appendChild(hero);

    // 종목별 상세 카드
    const card = document.createElement("div");
    card.className = "card";

    const table = document.createElement("table");
    table.className = "mode-table";

    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    ["Mode", "Rating", "RD", "RER", "Status"].forEach((col, i) => {
      const th = document.createElement("th");
      th.textContent = col;
      if (i > 0) th.className = "num";
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const m of evalRes.modes) {
      const tr = document.createElement("tr");
      if (!m.eligible) tr.className = "ineligible";
      if (m.reducedConfidence) tr.classList.add("ct-row-reduced");

      const tdMode = document.createElement("td");
      tdMode.textContent = m.label + (m.isApproximate ? "*" : "");

      const tdRaw = document.createElement("td");
      tdRaw.className = "num";
      tdRaw.textContent = m.rawRating !== null ? String(m.rawRating) : "-";

      const tdRd = document.createElement("td");
      tdRd.className = "num";
      tdRd.textContent =
        m.rawRating !== null ? `${m.rd}${m.rdFallback ? "†" : ""}` : "-";

      const tdRer = document.createElement("td");
      tdRer.className = "num";
      tdRer.textContent = m.eligible ? String(Math.round(m.rer)) : "-";

      const tdStatus = document.createElement("td");
      tdStatus.className = "num";
      tdStatus.textContent = ARS.describeMode(m);
      tdStatus.className = "ct-mode-status";

      tr.append(tdMode, tdRaw, tdRd, tdRer, tdStatus);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    card.appendChild(table);

    const note = document.createElement("p");
    note.className = "hint";
    note.textContent = "Eligibility: Rapid 20 / Blitz and Bullet 30 / Daily 10 games, RD ≤100 standard, >100–200 reduced, >200 excluded. † fallback RD 100, * approximate distribution. Inactive ratings are historical only.";
    card.appendChild(note);

    lookupResult.appendChild(card);
  }

  lookupForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const username = lookupInput.value.trim();
    if (!username) {
      renderLookupMessage("Enter a Chess.com username.");
      return;
    }

    lookupBtn.disabled = true;
    renderLookupMessage(`Loading public stats for @${username}...`);

    chrome.runtime.sendMessage(
      { type: "FETCH_PLAYER_STATS", username, forceRefresh: false },
      (resp) => {
        lookupBtn.disabled = false;
        if (chrome.runtime.lastError || !resp) {
          renderLookupMessage("Background service did not respond correctly.");
          return;
        }
        if (!resp.ok) {
          renderLookupMessage(`Lookup failed: ${resp.error || "Account not found"}`);
          return;
        }
        const evalRes = ARS.evaluatePubApiStats(resp.stats, {
          datasetId: state.datasetId,
          includeDaily: state.includeDaily,
        });
        renderLookupResult(resp.username, evalRes, Boolean(resp.fromCache), Boolean(resp.stale));
      }
    );
  });

  // 초기 설정 로드
  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    state = { ...DEFAULT_SETTINGS, ...stored, calcMode: "ars", datasetId: Dist.DEFAULT_DATASET_ID, includeDaily: true };
    syncUiFromState();
  });
})();
