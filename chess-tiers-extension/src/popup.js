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
    provisionalFallback: true,
    replaceChatRatings: true,
    showHoverCard: true,
    showListTiers: true,
    replaceProfileRatings: true,
  };

  let state = { ...DEFAULT_SETTINGS };

  const elEnabled = document.getElementById("opt-enabled");
  const elDataset = document.getElementById("opt-dataset");
  const elDatasetHint = document.getElementById("dataset-hint");
  const elCalcHint = document.getElementById("calc-mode-hint");
  const segBtns = Array.from(document.querySelectorAll("#calc-mode-group .seg-btn"));
  const toggleIds = [
    "hideOriginalRating",
    "showHoverCard",
    "replaceChatRatings",
    "provisionalFallback",
    "includeDaily",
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
    updateHints();
  }

  function updateHints() {
    elCalcHint.textContent =
      state.calcMode === "ars"
        ? "Uses the Chess.com public API to calculate an RD-weighted CT Rating from eligible Rapid, Blitz, Bullet, and Daily ratings."
        : "Converts the current game mode rating to a Rapid-equivalent rating without an API request.";

    const ds = ARS.getDataset(state.datasetId);
    elDatasetHint.textContent = `${ds.source} (as of ${ds.asOf})`;
  }

  function syncUiFromState() {
    elEnabled.checked = Boolean(state.enabled);
    elDataset.value = state.datasetId;
    segBtns.forEach((b) => {
      b.classList.toggle("active", b.dataset.value === state.calcMode);
    });
    toggleIds.forEach((key) => {
      const input = document.getElementById(`opt-${key}`);
      if (input) input.checked = Boolean(state[key]);
    });
    updateHints();
    renderTierTable();
  }

  // Event bindings
  elEnabled.addEventListener("change", () => {
    saveSetting({ enabled: elEnabled.checked });
  });

  segBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.dataset.value;
      segBtns.forEach((b) => b.classList.toggle("active", b.dataset.value === val));
      saveSetting({ calcMode: val });
    });
  });

  elDataset.addEventListener("change", () => {
    saveSetting({ datasetId: elDataset.value });
    renderTierTable();
  });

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

  function renderLookupResult(username, evalRes, fromCache) {
    lookupResult.textContent = "";

    const hero = document.createElement("div");
    hero.className = "lookup-hero";

    const badge = document.createElement("div");
    badge.className = "lookup-tier-badge";
    if (evalRes.status === "QUALIFIED" && evalRes.tier) {
      badge.style.color = evalRes.tier.color;
      badge.textContent = evalRes.tier.label;
    } else {
      badge.style.color = "#8A91A3";
      badge.textContent = evalRes.status === "PROVISIONAL" ? "PROV" : "UNR";
    }

    const info = document.createElement("div");
    info.className = "lookup-info";

    const ctLine = document.createElement("div");
    ctLine.className = "lookup-ct";
    ctLine.textContent =
      evalRes.status === "QUALIFIED"
        ? `CT Rating ${evalRes.ctRatingDisplay}`
        : `${evalRes.status} (${username})`;

    const subLine = document.createElement("div");
    subLine.className = "lookup-sub";
    if (evalRes.status === "QUALIFIED") {
      const topPct = Math.max(0.01, 100 - evalRes.ctPercentile);
      subLine.textContent = `Top ${topPct < 1 ? topPct.toFixed(2) : topPct.toFixed(1)}% · Eligible modes: ${evalRes.eligibleCount}${fromCache ? " (cached)" : ""}`;
    } else {
      subLine.textContent = "No modes meet the eligibility requirements (minimum games, RD ≤ 100, recent activity)";
    }

    info.append(ctLine, subLine);

    if (evalRes.status === "QUALIFIED" && evalRes.nextTier && evalRes.pointsToNextTier !== null) {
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
      tdStatus.textContent = m.eligible
        ? `${Math.round(m.weightShare * 100)}%`
        : m.reasonCode === "NOT_PLAYED"
          ? "Not played"
          : m.reasonCode === "INSUFFICIENT_GAMES"
            ? `${m.games} games`
            : m.reasonCode === "HIGH_RD"
              ? "High RD"
              : m.reasonCode === "INACTIVE"
                ? "Inactive"
                : "Excluded";

      tr.append(tdMode, tdRaw, tdRd, tdRer, tdStatus);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    card.appendChild(table);

    const note = document.createElement("p");
    note.className = "hint";
    note.textContent = "Eligibility: Rapid 20 / Blitz and Bullet 30 / Daily 10 games, RD ≤ 100 († fallback RD 100, * approximate distribution)";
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
        renderLookupResult(resp.username, evalRes, Boolean(resp.fromCache));
      }
    );
  });

  // 초기 설정 로드
  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    state = { ...DEFAULT_SETTINGS, ...stored };
    syncUiFromState();
  });
})();
