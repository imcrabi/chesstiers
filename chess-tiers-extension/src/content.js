/**
 * Chess Tiers — Chess.com Content Script
 *
 * 2026년 최신 Chess.com DOM 구조와 레거시 구조를 모두 지원하며,
 * 레이팅 숫자 대신 Chess Tiers PRD v0.4의 18단계 티어(0+ ~ 5-) 및 ARS 2.0 배지를 표시한다.
 */
(() => {
  "use strict";

  const Dist = globalThis.ChessTiersDistributions;
  const ARS = globalThis.ChessTiersARS;
  if (!Dist || !ARS) return;

  const DEFAULT_SETTINGS = {
    enabled: true,
    calcMode: "ars",
    datasetId: Dist.DEFAULT_DATASET_ID,
    includeDaily: true,
    hideOriginalRating: true,
    provisionalFallback: true,
    replaceChatRatings: true,
    showHoverCard: true,
    replaceProfileRatings: true,
    showListTiers: true,
  };

  let settings = { ...DEFAULT_SETTINGS };

  // username(lowercase) -> { fetchedAt, ok, stats, notFound, error }
  const playerStatsCache = new Map();
  const pendingFetches = new Set();
  const MAX_PENDING = 5;
  const socialAnchors = new Map();

  // 배지 DOM -> 툴팁 렌더링용 데이터 매핑 (WeakMap으로 메모리 누수 방지)
  const badgePayloadMap = new WeakMap();

  const RATING_SELECTORS = [
    '[data-test-element="user-tagline-rating"]',
    '[data-cy="user-tagline-rating"]',
    ".cc-user-rating-default",
    ".cc-user-rating-white",
    ".cc-user-rating-black",
    "span.user-tagline-rating",
    "span.user-rating",
  ].join(", ");

  const PLAYER_CONTAINER_SELECTOR = [
    ".player-component",
    ".player-tagline",
    ".user-tagline-component",
    ".cc-user-block-component",
    ".user-block-component",
    ".board-player-userTagline",
    ".player-game-over-component",
  ].join(", ");

  const USERNAME_SELECTORS = [
    '[data-test-element="user-tagline-username"]',
    ".user-tagline-compact-username",
    ".cc-user-username-component",
    ".user-username-component",
    'a[href*="/member/"]',
  ].join(", ");

  // ---------- 아이콘 SVG (세부 티어 시각 구분용, PRD 15.2 접근성) ----------
  function createTierGlyph(tier) {
    const span = document.createElement("span");
    span.className = "ct-badge-icon";
    span.setAttribute("aria-hidden", "true");

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 12 12");
    svg.setAttribute("width", "10");
    svg.setAttribute("height", "10");
    svg.setAttribute("fill", "currentColor");

    const path = document.createElementNS(svgNS, "path");
    if (!tier) {
      // Unranked / Provisional: 속 빈 원
      path.setAttribute("d", "M6 1.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zm0 1.6a2.9 2.9 0 1 1 0 5.8 2.9 2.9 0 0 1 0-5.8z");
    } else if (tier.mainTier === 0) {
      // Tier 0: 왕관 마크
      path.setAttribute("d", "M1.2 9.5L2.2 3.6L4.6 6.1L6 2.2L7.4 6.1L9.8 3.6L10.8 9.5H1.2Z");
    } else if (tier.sub === "+") {
      // + 세부 티어: 상향 다이아몬드/화살촉
      path.setAttribute("d", "M6 1.2L10.5 6L6 10.8L1.5 6L6 1.2Z");
    } else if (tier.sub === "-") {
      // - 세부 티어: 작은 원형 도트
      path.setAttribute("d", "M6 3.1a2.9 2.9 0 1 0 0 5.8 2.9 2.9 0 0 0 0-5.8z");
    } else {
      // 중앙 세부 티어: 육각/방패 마크
      path.setAttribute("d", "M6 1.2L10.2 3.6V8.4L6 10.8L1.8 8.4V3.6L6 1.2Z");
    }
    svg.appendChild(path);
    span.appendChild(svg);
    return span;
  }

  // ---------- 현재 종목(Time Control) 감지 ----------
  function detectTimeControl(contextNode) {
    const path = location.pathname.toLowerCase();
    if (path.includes("/daily") || path.includes("/game/daily")) {
      return "daily";
    }

    // 1. 페이지 내 타임 컨트롤 아이콘/글리프 확인
    const iconSelectors = [
      "span.time-selector-icon",
      "span.tabs-icon",
      ".time-selector-button-button [data-glyph]",
      ".game-over-stat-card-rating [data-glyph]",
      ".live-game-start-component [data-glyph]",
      ".game-controls-controller-component [data-glyph]",
      ".time-selector-component [data-glyph]",
    ];

    const scopes = contextNode ? [contextNode, document] : [document];
    for (const scope of scopes) {
      for (const sel of iconSelectors) {
        const el = scope.querySelector(sel);
        if (!el) continue;
        const hint = `${el.className || ""} ${el.getAttribute("data-glyph") || ""} ${el.getAttribute("aria-label") || ""}`.toLowerCase();
        if (hint.includes("bullet")) return "bullet";
        if (hint.includes("blitz")) return "blitz";
        if (hint.includes("rapid")) return "rapid";
        if (hint.includes("daily")) return "daily";
      }
    }

    // 2. 시계 텍스트 기반 보조 판정 (예: 10:00 -> rapid, 3:00 -> blitz, 1:00 -> bullet)
    const clockEl = document.querySelector(".clock-time-monospace, .clock-component");
    if (clockEl && clockEl.textContent) {
      const m = clockEl.textContent.trim().match(/^(\d{1,2}):(\d{2})/);
      if (m) {
        const mins = parseInt(m[1], 10);
        if (mins >= 10) return "rapid";
        if (mins >= 3) return "blitz";
        if (mins >= 1) return "bullet";
      }
    }

    // 3. 기본값은 Rapid (PRD 공통 기준 척도)
    return "rapid";
  }

  // ---------- 플레이어 닉네임 추출 ----------
  function extractUsernameFromContext(ratingEl) {
    const container = ratingEl.closest(PLAYER_CONTAINER_SELECTOR) || ratingEl.parentElement;
    if (!container) return null;

    const userEl = container.querySelector(USERNAME_SELECTORS);
    if (!userEl) return null;

    if (userEl.tagName === "A" && userEl.getAttribute("href")) {
      const m = userEl.getAttribute("href").match(/\/member\/([^/?#]+)/i);
      if (m && m[1]) return cleanUsername(m[1]);
    }
    return cleanUsername(userEl.textContent || "");
  }

  function getLoggedInUsername() {
    const link = document.querySelector('a[data-user-activity-key="profile"]');
    if (link && link.getAttribute("href")) {
      const m = link.getAttribute("href").match(/\/member\/([^/?#]+)/i);
      if (m && m[1]) return cleanUsername(m[1]);
    }
    const navUser = document.querySelector(".nav-user-header-username, .home-username-link");
    if (navUser) return cleanUsername(navUser.textContent || "");
    return null;
  }

  function cleanUsername(raw) {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim().toLowerCase();
    // 게스트 계정, 봇/컴퓨터 이름 등 공백 포함은 제외
    if (!/^[a-z0-9_-]{2,40}$/.test(trimmed)) return null;
    if (/^guest\d+$/i.test(trimmed)) return null;
    return trimmed;
  }

  function parseRatingNumber(text) {
    if (typeof text !== "string") return null;
    // "(1523)" 또는 "1523" 형태만 안전하게 파싱 (날짜/시간 10:00 등 오탐 방지)
    const trimmed = text.trim();
    if (!/^\(?(\d{3,4})\)?$/.test(trimmed)) {
      const m = trimmed.match(/\((\d{3,4})\)/);
      if (!m) return null;
      const val = parseInt(m[1], 10);
      return val >= 100 && val <= 4000 ? val : null;
    }
    const digits = trimmed.replace(/\D/g, "");
    const val = parseInt(digits, 10);
    return val >= 100 && val <= 4000 ? val : null;
  }

  function parseRatingDelta(text) {
    if (typeof text !== "string") return null;
    const m = text.trim().match(/([+-]?\d{1,4})/);
    if (!m) return null;
    return parseInt(m[1], 10);
  }

  // ---------- PubAPI 비동기 요청 ----------
  function getCachedStats(username) {
    const entry = playerStatsCache.get(username);
    if (!entry) return null;
    const ttl = entry.ok ? 3600000 : entry.notFound ? 900000 : 60000;
    if (Date.now() - entry.receivedAt >= ttl) {
      playerStatsCache.delete(username);
      return null;
    }
    return entry;
  }

  function requestPlayerStats(username) {
    if (!username || getCachedStats(username) || pendingFetches.has(username) || pendingFetches.size >= MAX_PENDING) return;
    pendingFetches.add(username);
    const finish = (resp) => {
      pendingFetches.delete(username);
      playerStatsCache.set(username, { ...(resp || { ok: false }), receivedAt: Date.now() });
      if (playerStatsCache.size > 500) playerStatsCache.delete(playerStatsCache.keys().next().value);
      scheduleRun();
    };
    try {
      chrome.runtime.sendMessage({ type: "FETCH_PLAYER_STATS", username }, (resp) => {
        finish(chrome.runtime.lastError ? null : resp);
      });
    } catch (_) {
      finish(null);
    }
  }

  // ---------- 티어 계산 결과 조합 ----------
  function resolveBadgeModel({ username, rawRating, mode }) {
    const singleEval = ARS.evaluateSingleMode(mode, rawRating, settings.datasetId);

    if (settings.calcMode === "ars" && username) {
      const cached = getCachedStats(username);
      if (!cached) {
        requestPlayerStats(username);
        // API 응답 대기 중에는 현재 종목 환산값을 임시 표시
        return {
          displayLabel: singleEval.tier ? singleEval.tier.label : "UNRANKED",
          tier: singleEval.tier,
          isApprox: true,
          isPendingArs: true,
          isUnranked: !singleEval.tier,
          username,
          mode,
          singleEval,
          arsEval: null,
        };
      }

      if (cached.ok && cached.stats) {
        const arsEval = ARS.evaluatePubApiStats(cached.stats, {
          datasetId: settings.datasetId,
          includeDaily: settings.includeDaily,
        });

        if (arsEval.status === "QUALIFIED" && arsEval.tier) {
          return {
            displayLabel: arsEval.tier.label,
            tier: arsEval.tier,
            isApprox: false,
            isPendingArs: false,
            isUnranked: false,
            username,
            mode,
            singleEval,
            arsEval,
          };
        }

        // PubAPI 유효 조건 미달(UNRANKED / PROVISIONAL)
        if (settings.provisionalFallback && singleEval.tier) {
          return {
            displayLabel: `~${singleEval.tier.label}`,
            tier: singleEval.tier,
            isApprox: true,
            isPendingArs: false,
            isUnranked: false,
            provisionalStatus: arsEval.status,
            username,
            mode,
            singleEval,
            arsEval,
          };
        }

        return {
          displayLabel: arsEval.status === "PROVISIONAL" ? "PROV" : "UNRANKED",
          tier: null,
          isApprox: false,
          isPendingArs: false,
          isUnranked: true,
          provisionalStatus: arsEval.status,
          username,
          mode,
          singleEval,
          arsEval,
        };
      }
    }

    // 단일 종목 환산 모드 또는 PubAPI 불가 시
    return {
      displayLabel: singleEval.tier ? singleEval.tier.label : "UNRANKED",
      tier: singleEval.tier,
      isApprox: settings.calcMode === "ars",
      isPendingArs: false,
      isUnranked: !singleEval.tier,
      username,
      mode,
      singleEval,
      arsEval: null,
    };
  }

  // ---------- 배지 DOM 생성/업데이트 ----------
  function buildBadgeElement(model, isLarge) {
    const badge = document.createElement("span");
    badge.className = "ct-badge" + (isLarge ? " ct-badge-large" : "") + (model.isUnranked ? " ct-badge-unranked" : "");
    badge.setAttribute("data-ct-badge", "1");

    if (model.tier) {
      badge.setAttribute("data-tier", model.tier.label);
      badge.setAttribute("data-main-tier", String(model.tier.mainTier));
      badge.setAttribute("data-sub", model.tier.sub);
    }

    badge.appendChild(createTierGlyph(model.tier));

    const labelSpan = document.createElement("span");
    labelSpan.textContent = model.displayLabel;
    badge.appendChild(labelSpan);

    if (model.arsEval && model.arsEval.status === "QUALIFIED") {
      const tag = document.createElement("span");
      tag.className = "ct-badge-tag";
      tag.textContent = "CT";
      badge.appendChild(tag);
    }

    badgePayloadMap.set(badge, model);
    badge.addEventListener("mouseenter", onBadgeMouseEnter);
    badge.addEventListener("mousemove", onBadgeMouseMove);
    badge.addEventListener("mouseleave", onBadgeMouseLeave);

    return badge;
  }

  function applyBadgeToRatingNode(ratingNode, { username, mode, isLarge }) {
    if (!ratingNode || !ratingNode.parentNode) return;
    if (ratingNode.closest(".archive-tab-player")) return;

    const rawText = ratingNode.textContent || "";
    const rawRating = parseRatingNumber(rawText);
    if (rawRating === null) return;

    const model = resolveBadgeModel({ username, rawRating, mode });
    const signature = [
      settings.calcMode,
      settings.datasetId,
      settings.includeDaily ? 1 : 0,
      settings.provisionalFallback ? 1 : 0,
      settings.hideOriginalRating ? 1 : 0,
      mode,
      rawRating,
      username || "",
      model.displayLabel,
      model.arsEval ? model.arsEval.status : "none",
      model.arsEval ? model.arsEval.ctRatingDisplay : "",
    ].join("|");

    const nextEl = ratingNode.nextElementSibling;
    const existingBadge = nextEl && nextEl.getAttribute("data-ct-badge") === "1" ? nextEl : null;

    if (existingBadge && existingBadge.dataset.ctSig === signature) {
      ratingNode.classList.add("ct-orig-hidden");
      return;
    }

    if (existingBadge) {
      existingBadge.remove();
    }

    const badge = buildBadgeElement(model, Boolean(isLarge));
    badge.dataset.ctSig = signature;
    ratingNode.classList.add("ct-orig-hidden");
    ratingNode.dataset.ctManaged = "1";
    ratingNode.insertAdjacentElement("afterend", badge);
  }

  // ---------- 게임 종료 화면 처리 ----------
  function processGameOverBlocks() {
    const mode = detectTimeControl();
    const selfUsername = getLoggedInUsername();

    // 1. 최신 .player-game-over-component
    document.querySelectorAll(".player-game-over-component").forEach((block) => {
      const ratingEl = block.querySelector(".rating-score-rating");
      if (!ratingEl) return;

      const isSelf = block.closest(".player-bottom") !== null;
      const username = extractUsernameFromContext(block) || (isSelf ? selfUsername : null);
      applyBadgeToRatingNode(ratingEl, { username, mode, isLarge: false });

      const changeEl = block.querySelector(".rating-score-change");
      if (changeEl) {
        handleRatingChangeNode(ratingEl, changeEl, mode);
      }
    });

    // 2. 최신 게임 오버 모달 카드 (.game-over-stat-card-rating)
    document
      .querySelectorAll(".game-over-stat-card-component.game-over-stat-card-rating")
      .forEach((card) => {
        const valueEl = card.querySelector(".game-over-stat-card-value");
        if (!valueEl) return;
        const cardMode = detectTimeControl(card) || mode;
        applyBadgeToRatingNode(valueEl, { username: selfUsername, mode: cardMode, isLarge: true });

        const deltaEl = card.querySelector(".game-over-stat-card-delta");
        if (deltaEl) {
          handleRatingChangeNode(valueEl, deltaEl, cardMode);
        }
      });

    // 3. 레거시 게임 종료 화면 (div.rating-value-value)
    document.querySelectorAll("div.rating-value-value").forEach((box) => {
      const ratingEl = box.querySelector("span.new-rating-component");
      if (!ratingEl) return;
      applyBadgeToRatingNode(ratingEl, { username: selfUsername, mode, isLarge: true });

      const changeEl = box.querySelector("div.rating-change-right");
      if (changeEl) {
        handleRatingChangeNode(ratingEl, changeEl, mode);
      }
    });
  }

  function handleRatingChangeNode(ratingEl, changeEl, mode) {
    const newRating = parseRatingNumber(ratingEl.textContent || "");
    const delta = parseRatingDelta(changeEl.textContent || "");

    changeEl.classList.add("ct-orig-hidden");
    changeEl.dataset.ctManaged = "1";

    const nextEl = changeEl.nextElementSibling;
    const existingPill = nextEl && nextEl.getAttribute("data-ct-change") === "1" ? nextEl : null;

    if (newRating === null || delta === null) {
      if (existingPill) existingPill.remove();
      return;
    }

    const diff = ARS.compareTierChange(mode, newRating - delta, newRating, settings.datasetId);
    if (!diff) return;

    const sig = `${mode}|${newRating}|${delta}|${settings.datasetId}|${diff.direction}`;
    if (existingPill && existingPill.dataset.ctSig === sig) return;
    if (existingPill) existingPill.remove();

    const pill = document.createElement("span");
    pill.setAttribute("data-ct-change", "1");
    pill.dataset.ctSig = sig;

    if (diff.direction === "PROMOTED") {
      pill.className = "ct-change-pill ct-promoted";
      pill.textContent = `Promoted ${diff.before.label} → ${diff.after.label}`;
    } else if (diff.direction === "DEMOTED") {
      pill.className = "ct-change-pill ct-demoted";
      pill.textContent = `Demoted ${diff.before.label} → ${diff.after.label}`;
    } else {
      pill.className = "ct-change-pill ct-same";
      pill.textContent = "Tier unchanged";
    }

    changeEl.insertAdjacentElement("afterend", pill);
  }

  // ---------- 채팅창 시작/종료 메시지 처리 ----------
  function processChatMessages() {
    const nodes = document.querySelectorAll(
      "div.live-game-start-component, div.live-game-over-component"
    );
    nodes.forEach((node) => {
      if (settings.replaceChatRatings) {
        node.classList.add("ct-chat-hidden");
        node.dataset.ctChatManaged = "1";
      } else if (node.dataset.ctChatManaged === "1") {
        node.classList.remove("ct-chat-hidden");
        delete node.dataset.ctChatManaged;
      }
    });
  }

  // ---------- 프로필, 미리보기, 사용자 목록 ----------
  const MEMBER_LINKS = 'a[href*="/member/"]';
  const PROFILE_NAMES = [
    '.profile-card-name', '.profile-header-name', '[class*="profile"][class*="user-name"]', '[class*="profile"][class*="name"]',
    '.profile-card-username', '.profile-header-username', '.profile-username',
    '.profile-header-user-name', '.profile-card-user-name', '[data-test-element="profile-username"]',
    '[data-cy="profile-username"]', '[class*="profile"][class*="username"]', 'h1', 'h2'
  ].join(',');
  const PREVIEW_SCOPES = [
    '.user-popover-component', '.user-card-component', '.user-preview-component',
    '.user-profile-popover', '.user-tooltip-component', '.user-hover-card', '.profile-preview',
    '.user-card', '.user-popover', '.profile-popover', '[class*="user-popover"]',
    '[class*="user-hover-card"]', '[class*="user-preview"]', '[class*="user-card"]',
    '[class*="profile-preview"]', '[class*="profile-popover"]', '[class*="user-tooltip"]',
    '[role="dialog"]', '[role="tooltip"]'
  ].join(',');
  const NAME_CANDIDATES = [MEMBER_LINKS, USERNAME_SELECTORS,
    '[data-username]', '[data-user-name]', '[data-test-element*="username"]',
    '[data-cy*="username"]', '[class*="username"]', '[class*="user-name"]',
    '[class*="player-name"]', '[class*="playerName"]', '[class*="userName"]'
  ].join(',');
  const LIST_SCOPES = [
    '[class*="leaderboard"]', '[class*="friends-list"]', '[class*="friend-list"]',
    '[class*="friends-component"]', '[class*="friends-"]', '[class*="friend-row"]', '[class*="league-"]', '[class*="league-standings"]', '[class*="league-table"]',
    '[class*="league-leaderboard"]', '[class*="leagues-component"]', '[class*="division-standings"]',
    '[data-test-element*="leaderboard"]', '[data-test-element*="friends-list"]',
    '[data-test-element*="league"]'
  ].join(',');
  const SITE_NAV = 'nav, [role="navigation"], aside.navigation, .sidebar-nav, .nav-component, .nav-menu, #ct-hover-tooltip';
  const MODES = ['rapid', 'blitz', 'bullet', 'daily'];

  function usernameFromLink(el) {
    if (!el || !el.matches(MEMBER_LINKS)) return null;
    try {
      const url = new URL(el.getAttribute('href'), location.href);
      if (url.origin !== location.origin && !['www.chess.com', 'chess.com'].includes(url.hostname)) return null;
      const match = url.pathname.match(/^(?:\/[a-z]{2,3}(?:[-_][a-z]{2,4})?)?\/member\/([^/]+)\/?$/i);
      return match ? cleanUsername(decodeURIComponent(match[1])) : null;
    } catch (_) { return null; }
  }

  // 배지는 닉네임 텍스트의 형제 노드로 배치: 아바타/버튼/링크의 동작을 바꾸지 않는다.
  function ownText(el) {
    return Array.from(el.childNodes).map(n => n.nodeType === 3 ? n.textContent :
      n.nodeType === 1 && !n.matches('[data-ct-badge], [data-ct-social], [data-ct-change]') ? ownText(n) : '').join('').trim();
  }
  function usernameFromName(el) {
    const text = ownText(el);
    const name = cleanUsername(text) || cleanUsername(text.replace(/^(?:GM|IM|FM|CM|WGM|WIM|WFM|WCM|NM|WNM)\s+/i, ''));
    const linked = usernameFromLink(el.closest(MEMBER_LINKS));
    const attr = cleanUsername(el.getAttribute('data-username') || el.getAttribute('data-user-name') || '');
    // 아바타 링크나 '친구 추가' 등의 버튼은 닉네임으로 취급하지 않는다.
    if (linked) return name === linked ? linked : null;
    if (attr) return name === attr ? attr : null;
    if (el.matches('a, button, input, textarea, select')) return null;
    return name;
  }
  function isVisible(el, nearViewport = false) {
    if (!el.isConnected || !el.getClientRects().length) return false;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') return false;
    return !nearViewport || (r.bottom >= -300 && r.top <= innerHeight + 300 && r.right >= 0 && r.left <= innerWidth);
  }
  function resolveSocialModel(username, mode) {
    const cached = getCachedStats(username);
    const base = { username, mode, singleEval: null, arsEval: null, tier: null, isUnranked: true, isApprox: false, isPendingArs: false };
    if (!cached) {
      requestPlayerStats(username);
      return { ...base, displayLabel: '…', isPendingArs: true, provisionalStatus: 'Loading' };
    }
    if (!cached.ok || !cached.stats) return { ...base, displayLabel: cached.notFound ? 'N/A' : '—', provisionalStatus: cached.notFound ? 'Account not found' : 'API request failed' };
    // 단일 종목 설정은 해당 종목만 사용한다. 종목이 명시되지 않은 화면은 Rapid 기준.
    const rawRating = cached.stats['chess_' + mode]?.last?.rating;
    if (settings.calcMode === 'single') {
      const singleEval = ARS.evaluateSingleMode(mode, rawRating, settings.datasetId);
      return { ...base, singleEval, tier: singleEval.tier, isUnranked: !singleEval.tier, displayLabel: singleEval.tier?.label || 'UNRANKED' };
    }
    const arsEval = ARS.evaluatePubApiStats(cached.stats, { datasetId: settings.datasetId, includeDaily: settings.includeDaily });
    if (arsEval.status === 'QUALIFIED' && arsEval.tier) return { ...base, arsEval, tier: arsEval.tier, isUnranked: false, displayLabel: arsEval.tier.label };
    // 공식 ARS가 없으면 미인정 상태를 우선. 설정에 따른 추정치는 실제 공개 레이팅이 있는 경우에만.
    const singleEval = ARS.evaluateSingleMode(mode, rawRating, settings.datasetId);
    if (settings.provisionalFallback && arsEval.status === 'PROVISIONAL' && singleEval.tier) {
      return { ...base, arsEval, singleEval, tier: singleEval.tier, isUnranked: false, isApprox: true,
        displayLabel: '~' + singleEval.tier.label, provisionalStatus: arsEval.status };
    }
    return { ...base, arsEval, displayLabel: arsEval.status === 'PROVISIONAL' ? 'PROV' : 'UNRANKED', provisionalStatus: arsEval.status };
  }
  function socialMode() {
    const path = location.pathname.toLowerCase();
    const query = new URLSearchParams(location.search);
    const explicit = path.split('/').find(x => MODES.includes(x)) || query.get('type') || query.get('gameType') || query.get('timeControl');
    if (MODES.includes(explicit)) return explicit;
    // 활성 탭에서만 종목을 추론한다. 리그 점수 등은 레이팅으로 간주하지 않는다.
    const active = document.querySelector('[role="tab"][aria-selected="true"], .leaderboard-tab.active, .leaderboard-tab.is-active');
    const hint = active ? (ownText(active) + ' ' + (active.getAttribute('data-glyph') || '')).toLowerCase() : '';
    return MODES.find(m => new RegExp('\\b' + m + '\\b').test(hint)) || 'rapid';
  }
  function socialSignature(model, kind) {
    return JSON.stringify([kind, settings.calcMode, settings.datasetId, settings.includeDaily,
      settings.provisionalFallback, settings.hideOriginalRating, model.username, model.mode,
      model.displayLabel, model.provisionalStatus, model.arsEval, model.singleEval && model.singleEval.rawRating,
      model.isPendingArs, model.isApprox], (key, val) => key === 'computedAt' ? undefined : val);
  }
  function putSocialBadge(anchor, username, kind, mode, seen, fallback = false) {
    if (!anchor.parentElement) return;
    seen.add(anchor);
    let existing = socialAnchors.get(anchor);
    if (existing && (!existing.isConnected || (fallback ? existing.parentElement !== anchor : existing.previousElementSibling !== anchor))) {
      existing.remove(); socialAnchors.delete(anchor); existing = null;
    }
    const model = resolveSocialModel(username, mode);
    const sig = socialSignature(model, kind);
    if (existing && existing.dataset.ctSig === sig) return;
    if (existing) existing.remove();
    const badge = buildBadgeElement(model, kind !== 'list');
    badge.classList.add('ct-social-badge', 'ct-social-' + kind);
    badge.dataset.ctSig = sig;
    badge.dataset.ctSocial = kind;
    badge.setAttribute('aria-label', username + ' Chess Tiers ' + model.displayLabel + (settings.calcMode === 'single' ? ' (' + mode + ')' : ''));
    if (model.isPendingArs) badge.setAttribute('aria-busy', 'true');
    if (kind === 'profile') {
      badge.classList.add('ct-profile-hero');
      const caption = document.createElement('span'); caption.className = 'ct-profile-caption';
      caption.textContent = settings.calcMode === 'ars' ? 'CHESS TIERS · ARS 2.0' : 'CHESS TIERS · ' + mode.toUpperCase();
      const detail = document.createElement('span'); detail.className = 'ct-profile-detail';
      detail.textContent = model.isPendingArs ? 'Loading public stats' : model.isApprox ? 'Estimated tier' : model.provisionalStatus === 'UNRANKED' ? 'Insufficient eligible games' : model.provisionalStatus === 'PROVISIONAL' ? 'Provisional tier' : model.provisionalStatus ||
        (model.arsEval?.status === 'QUALIFIED' ? 'Top ' + Math.max(0.01, 100 - model.arsEval.ctPercentile).toFixed(2) + '% · ' + model.arsEval.eligibleCount + ' eligible modes' : model.singleEval?.tier ? mode.toUpperCase() + ' mode' : '');
      const rank = document.createElement('span'); rank.className = 'ct-profile-rank';
      while (badge.firstChild) rank.appendChild(badge.firstChild);
      badge.append(caption, rank, detail);
    }
    if (fallback) { badge.classList.add('ct-profile-fallback'); anchor.prepend(badge); }
    else anchor.insertAdjacentElement('afterend', badge);
    socialAnchors.set(anchor, badge);
  }
  // Locale prefixes and profile tabs share the same account identity.
  function profileUsernameFromPath() {
    const match = location.pathname.match(/^(?:\/[a-z]{2,3}(?:[-_][a-z]{2,4})?)?\/member\/([^/?#]+)(?:\/(?:overview|games|stats|friends|awards|clubs|blogs|posts|activity))?\/?$/i);
    try { return match ? cleanUsername(decodeURIComponent(match[1])) : null; } catch (_) { return null; }
  }
  // A profile header may itself be called a user-card; only exclude actual overlays.
  const PROFILE_EXCLUDE = SITE_NAV + ', [role="dialog"], [role="tooltip"], [class*="popover"], [class*="preview"], [class*="hover-card"], [class*="user-tooltip"], [data-ct-badge]';
  function findProfileName(username) {
    const candidates = new Set([...document.querySelectorAll(PROFILE_NAMES), ...document.querySelectorAll(NAME_CANDIDATES)]);
    // Match actual visible nickname text even when Chess.com changes its class names.
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (cleanUsername(node.nodeValue) === username && node.parentElement) candidates.add(node.parentElement);
    }
    const ranked = [];
    for (const el of candidates) {
      if (el.closest(PROFILE_EXCLUDE) || !isVisible(el) || el.matches('button, input, textarea, select, script, style')) continue;
      const exactText = [...el.childNodes].some(n => n.nodeType === 3 && cleanUsername(n.nodeValue) === username);
      if (!exactText && usernameFromName(el) !== username) continue;
      const r = el.getBoundingClientRect();
      const font = parseFloat(getComputedStyle(el).fontSize) || 0;
      const known = el.matches(PROFILE_NAMES) ? 80 : 0;
      const profileContext = el.closest('[class*="profile-header"], [class*="profile-card"], [class*="member-header"]') ? 60 : 0;
      const top = Math.max(0, r.top + scrollY);
      ranked.push({el, score: known + profileContext + font * 5 + (exactText ? 20 : 0) - Math.min(top / 5, 500)});
    }
    ranked.sort((a,b) => b.score - a.score);
    return ranked[0]?.el || null;
  }
  function profileFallbackAnchor() {
    // Last resort: mount visibly at the top of the profile content, not in site navigation.
    return [...document.querySelectorAll('main, [role="main"], #content, #main-content, [class*="profile-page"], [class*="profile-header"], [class*="profile-card"]')]
      .find(el => !el.closest(PROFILE_EXCLUDE) && isVisible(el) && el.getBoundingClientRect().width > 240) || document.body;
  }
  function processSocialBadges() {
    const seen = new Set();
    const mode = socialMode();
    const username = profileUsernameFromPath();
    let profileFallbackAnchorForScan = null;
    if (settings.replaceProfileRatings && username) {
      const anchor = findProfileName(username);
      if (anchor) putSocialBadge(anchor, username, 'profile', mode, seen);
      else { profileFallbackAnchorForScan = profileFallbackAnchor(); putSocialBadge(profileFallbackAnchorForScan, username, 'profile', mode, seen, true); }
    }
    const listRoute = /(?:^|\/)(?:leaderboards?|friends?|leagues?|standings|division|divisions)(?:\/|$)/i.test(location.pathname);
    // 닉네임 링크를 우선 사용하고 링크 없는 명시적 username 요소도 지원한다.
    const candidates = [...document.querySelectorAll(MEMBER_LINKS), ...document.querySelectorAll(NAME_CANDIDATES)];
    for (const el of candidates) {
      if (seen.has(el) || el.closest(SITE_NAV) || el.closest('[data-ct-badge]')) continue;
      const list = el.closest(LIST_SCOPES);
      const candidatePreview = el.closest('[role="dialog"], [role="tooltip"], [class*="popover"], [class*="preview"], [class*="hover-card"], [class*="user-tooltip"]') || el.closest(PREVIEW_SCOPES);
      const preview = candidatePreview && (!(listRoute || list) || candidatePreview.matches('[role="dialog"], [role="tooltip"], [class*="popover"], [class*="preview"], [class*="hover-card"], [class*="tooltip"]') || ['fixed', 'absolute'].includes(getComputedStyle(candidatePreview).position));
      const kind = preview && settings.replaceProfileRatings ? 'preview' : !preview && settings.showListTiers && (listRoute || list) ? 'list' : null;
      if (!kind || !isVisible(el, !socialAnchors.has(el))) continue;
      const username = usernameFromName(el);
      if (!username) continue;
      // 중첩된 username wrapper/anchor는 하나만 선택. 프로필 헤더와도 중복 금지.
      if ([...seen].some(a => a !== profileFallbackAnchorForScan && (a.contains(el) || el.contains(a)))) continue;
      // 닉네임이 아닌 광범위한 클래스의 단어 오탐 방지: 링크/데이터 또는 이름 전용 요소.
      if (!el.closest(MEMBER_LINKS) && !el.hasAttribute('data-username') && !el.hasAttribute('data-user-name') &&
          !el.matches('[class*="username"], [class*="user-name"], [class*="player-name"], [class*="playerName"], [class*="userName"], [data-test-element*="username"], [data-cy*="username"]')) continue;
      // 사용자 목록에서는 스크롤 근처의 새 이름만 API 요청. 이미 표시한 배지는 유지.
      putSocialBadge(el, username, kind, mode, seen);
    }
    for (const [anchor, badge] of socialAnchors) {
      if (!seen.has(anchor)) { badge.remove(); socialAnchors.delete(anchor); }
    }
  }

  // ---------- 프로필 종목별 레이팅 ----------
  function processProfilePage() {
    const profileUsername = profileUsernameFromPath();
    if (!settings.replaceProfileRatings || !profileUsername) {
      document.querySelectorAll('[data-ct-profile-stat="1"]').forEach(b => {
        const orig = b.previousElementSibling;
        if (orig) { orig.classList.remove('ct-orig-hidden'); delete orig.dataset.ctManaged; }
        b.remove();
      });
      return;
    }
    // 2. 프로필 사이드바 종목별 레이팅 (Rapid, Blitz, Bullet, Daily — Puzzle 제외)
    const statLinks = document.querySelectorAll('a[href*="/stats/live/"], a[href*="/stats/daily/"]');
    statLinks.forEach((link) => {
      const href = (link.getAttribute("href") || "").toLowerCase();
      let mode = null;
      if (href.includes("/stats/live/rapid/")) mode = "rapid";
      else if (href.includes("/stats/live/blitz/")) mode = "blitz";
      else if (href.includes("/stats/live/bullet/")) mode = "bullet";
      else if (href.includes("/stats/daily/chess/")) mode = "daily";
      if (!mode) return;

      const valueNode =
        link.querySelector(".stat-section-user-rating, [class*='rating-value'], [class*='user-rating']") ||
        Array.from(link.querySelectorAll("span, div")).find((el) => {
          return !el.closest("[data-ct-badge]") && el.children.length === 0 && parseRatingNumber(el.textContent || "") !== null;
        });

      if (!valueNode) return;
      const rawRating = parseRatingNumber(valueNode.textContent || "");
      if (rawRating === null) return;

      const singleEval = ARS.evaluateSingleMode(mode, rawRating, settings.datasetId);
      const model = {
        displayLabel: singleEval.tier ? singleEval.tier.label : "UNRANKED",
        tier: singleEval.tier,
        isUnranked: !singleEval.tier,
        username: profileUsername,
        mode,
        singleEval,
        arsEval: null,
      };
      const sig = `prof|${mode}|${rawRating}|${settings.datasetId}|${settings.hideOriginalRating}`;
      const nextEl = valueNode.nextElementSibling;
      const existing = nextEl && nextEl.getAttribute("data-ct-badge") === "1" ? nextEl : null;
      if (existing && existing.dataset.ctSig === sig) {
        valueNode.classList.add("ct-orig-hidden");
        return;
      }
      if (existing) existing.remove();

      const badge = buildBadgeElement(model, false);
      badge.dataset.ctSig = sig;
      badge.dataset.ctProfileStat = "1";
      valueNode.classList.add("ct-orig-hidden");
      valueNode.dataset.ctManaged = "1";
      valueNode.insertAdjacentElement("afterend", badge);
    });
  }

  // ---------- 호버 툴팁 카드 ----------
  let tooltipEl = null;

  function ensureTooltip() {
    if (tooltipEl && document.body.contains(tooltipEl)) return tooltipEl;
    tooltipEl = document.createElement("div");
    tooltipEl.id = "ct-hover-tooltip";
    document.body.appendChild(tooltipEl);
    return tooltipEl;
  }

  function renderTooltipContent(el, model) {
    el.textContent = "";

    const header = document.createElement("div");
    header.className = "ct-tt-header";

    const title = document.createElement("span");
    title.className = "ct-tt-title";
    title.textContent = model.arsEval || (settings.calcMode === "ars" && model.isPendingArs) ? "Chess Tiers · ARS 2.0" : "Chess Tiers · Single Mode";

    const sub = document.createElement("span");
    sub.className = "ct-tt-sub";
    sub.textContent = model.username ? `@${model.username}` : model.mode.toUpperCase();

    header.append(title, sub);
    el.appendChild(header);

    const summary = document.createElement("div");
    summary.className = "ct-tt-summary";

    const tierBig = document.createElement("div");
    tierBig.className = "ct-tt-tier-big";
    tierBig.textContent = model.displayLabel;
    tierBig.style.color = model.tier ? model.tier.color : "#8A91A3";

    const metrics = document.createElement("div");
    metrics.className = "ct-tt-metrics";

    const hideNums = settings.hideOriginalRating;

    if (model.arsEval && model.arsEval.status === "QUALIFIED") {
      const topPct = Math.max(0.01, 100 - model.arsEval.ctPercentile);
      const line1 = document.createElement("div");
      const strong1 = document.createElement("strong");
      strong1.textContent = hideNums ? "Rating hidden" : `CT ${model.arsEval.ctRatingDisplay}`;
      line1.appendChild(strong1);

      const line2 = document.createElement("div");
      line2.textContent = `Top ${topPct < 1 ? topPct.toFixed(2) : topPct.toFixed(1)}% · Eligible modes: ${model.arsEval.eligibleCount}`;
      metrics.append(line1, line2);
    } else if (model.singleEval && model.singleEval.tier) {
      const topPct = Math.max(0.01, 100 - model.singleEval.percentile);
      const line1 = document.createElement("div");
      const strong1 = document.createElement("strong");
      strong1.textContent = hideNums
        ? `${model.mode.toUpperCase()} mode`
        : `${model.mode.toUpperCase()} equivalent ${model.singleEval.ctRatingDisplay}`;
      line1.appendChild(strong1);

      const line2 = document.createElement("div");
      line2.textContent = model.provisionalStatus
        ? `Status: ${model.provisionalStatus} · Estimated top ${topPct.toFixed(1)}%`
        : `Top ${topPct < 1 ? topPct.toFixed(2) : topPct.toFixed(1)}%`;
      metrics.append(line1, line2);
    } else {
      const line1 = document.createElement("div");
      line1.textContent = model.provisionalStatus || "UNRANKED";
      const line2 = document.createElement("div");
      line2.textContent = "No eligible game modes";
      metrics.append(line1, line2);
    }

    summary.append(tierBig, metrics);
    el.appendChild(summary);

    // ARS 2.0 종목별 분해 테이블
    if (model.arsEval && Array.isArray(model.arsEval.modes)) {
      const table = document.createElement("table");
      table.className = "ct-tt-table";

      const thead = document.createElement("thead");
      const hr = document.createElement("tr");
      const cols = hideNums
        ? ["Mode", "Status", "Weight"]
        : ["Mode", "Rating", "RER", "Status"];
      cols.forEach((c, idx) => {
        const th = document.createElement("th");
        th.textContent = c;
        if (idx > 0) th.className = "ct-tt-num";
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      table.appendChild(thead);

      const tbody = document.createElement("tbody");
      for (const m of model.arsEval.modes) {
        const tr = document.createElement("tr");
        if (!m.eligible) tr.className = "ct-row-ineligible";

        const tdMode = document.createElement("td");
        tdMode.textContent = m.label + (m.isApproximate ? "*" : "");
        tr.appendChild(tdMode);

        if (hideNums) {
          const tdStatus = document.createElement("td");
          tdStatus.className = "ct-tt-num";
          tdStatus.textContent = m.eligible ? "Eligible" : m.reasonText;
          const tdShare = document.createElement("td");
          tdShare.className = "ct-tt-num";
          tdShare.textContent = m.eligible ? `${Math.round(m.weightShare * 100)}%` : "-";
          tr.append(tdStatus, tdShare);
        } else {
          const tdRaw = document.createElement("td");
          tdRaw.className = "ct-tt-num";
          tdRaw.textContent = m.rawRating !== null ? String(m.rawRating) : "-";

          const tdRer = document.createElement("td");
          tdRer.className = "ct-tt-num";
          tdRer.textContent = m.eligible ? String(Math.round(m.rer)) : "-";

          const tdStatus = document.createElement("td");
          tdStatus.className = "ct-tt-num";
          tdStatus.textContent = m.eligible
            ? `${Math.round(m.weightShare * 100)}%`
            : m.reasonCode === "NOT_PLAYED"
              ? "Not played"
              : "Excluded";

          tr.append(tdRaw, tdRer, tdStatus);
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      el.appendChild(table);
    }

    const footer = document.createElement("div");
    footer.className = "ct-tt-footer";
    const ds = ARS.getDataset(settings.datasetId);
    const left = document.createElement("span");
    left.textContent = `Dataset: ${ds.shortName}`;
    const right = document.createElement("span");
    right.textContent = model.isPendingArs ? "Loading PubAPI data..." : model.arsEval?.hasApproximateMode ? "* Includes approximate distributions" : "0+ to 5- (18 tiers)";
    footer.append(left, right);
    el.appendChild(footer);
  }

  function positionTooltip(e) {
    if (!tooltipEl) return;
    const pad = 12;
    const w = tooltipEl.offsetWidth || 276;
    const h = tooltipEl.offsetHeight || 160;
    let x = e.clientX + 14;
    let y = e.clientY + 14;
    if (x + w + pad > window.innerWidth) x = Math.max(pad, e.clientX - w - 14);
    if (y + h + pad > window.innerHeight) y = Math.max(pad, e.clientY - h - 14);
    tooltipEl.style.left = `${x}px`;
    tooltipEl.style.top = `${y}px`;
  }

  function onBadgeMouseEnter(e) {
    if (!settings.showHoverCard) return;
    const model = badgePayloadMap.get(e.currentTarget);
    if (!model) return;
    const el = ensureTooltip();
    renderTooltipContent(el, model);
    positionTooltip(e);
    el.classList.add("ct-visible");
  }

  function onBadgeMouseMove(e) {
    if (!settings.showHoverCard || !tooltipEl) return;
    positionTooltip(e);
  }

  function onBadgeMouseLeave() {
    if (tooltipEl) tooltipEl.classList.remove("ct-visible");
  }

  // ---------- 전체 복구 (비활성화 시) ----------
  function restoreAllOriginalElements() {
    document.querySelectorAll('[data-ct-badge="1"], [data-ct-change="1"], [data-ct-profile-ars="1"]').forEach((el) => {
      el.remove();
    });
    document.querySelectorAll('[data-ct-managed="1"]').forEach((el) => {
      el.classList.remove("ct-orig-hidden");
      delete el.dataset.ctManaged;
    });
    document.querySelectorAll('[data-ct-chat-managed="1"]').forEach((el) => {
      el.classList.remove("ct-chat-hidden");
      delete el.dataset.ctChatManaged;
    });
    socialAnchors.clear();
    if (tooltipEl) tooltipEl.classList.remove("ct-visible");
  }

  // ---------- 메인 스캔 ----------
  function run() {
    if (!settings.enabled) {
      restoreAllOriginalElements();
      return;
    }

    const mode = detectTimeControl();
    const ratingNodes = document.querySelectorAll(RATING_SELECTORS);

    ratingNodes.forEach((node) => {
      // 내부에 또 다른 매칭 노드가 있으면 바깥 래퍼는 건너뜀
      if (node.querySelector(RATING_SELECTORS)) return;
      const username = extractUsernameFromContext(node);
      applyBadgeToRatingNode(node, { username, mode, isLarge: false });
    });

    processGameOverBlocks();
    processChatMessages();
    processSocialBadges();
    processProfilePage();
  }

  let rafId = null;
  function scheduleRun() {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      run();
    });
  }

  function startObserver() {
    const target = document.body || document.documentElement;
    if (!target) return;
    const observer = new MutationObserver((mutations) => {
      const ownNode = n => n.nodeType === 1 && (n.matches('[data-ct-badge], [data-ct-change], #ct-hover-tooltip') || n.closest('[data-ct-badge], [data-ct-change], #ct-hover-tooltip'));
      if (mutations.some(m => {
        const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        if (el && ownNode(el)) return false;
        if (m.type === 'childList') {
          const nodes = [...m.addedNodes, ...m.removedNodes];
          if (nodes.length && nodes.every(ownNode)) return false;
        }
        return true;
      })) scheduleRun();
    });
    observer.observe(target, { childList: true, characterData: true, subtree: true, attributes: true,
      attributeFilter: ['href', 'data-username', 'data-user-name', 'aria-selected', 'aria-hidden', 'hidden'] });
    window.addEventListener('scroll', scheduleRun, { passive: true, capture: true });
    window.addEventListener('resize', scheduleRun, { passive: true });
    // class/style 변경만으로 열리는 미리보기 및 캐시 만료 시 재시도.
    setInterval(() => { if (!document.hidden) scheduleRun(); }, 2000);

    // Vue Router SPA 경로 변경 감지
    let lastHref = location.href;
    window.addEventListener("popstate", () => {
      lastHref = location.href;
      scheduleRun();
    });
    setInterval(() => {
      if (location.href !== lastHref) {
        lastHref = location.href;
        scheduleRun();
      }
    }, 600);
  }

  // 설정 변경 실시간 반영 (새로고침 불필요)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    let changed = false;
    for (const [k, { newValue }] of Object.entries(changes)) {
      if (k in DEFAULT_SETTINGS && newValue !== undefined) {
        settings[k] = newValue;
        changed = true;
      }
    }
    if (changed) {
      if (!settings.enabled) {
        restoreAllOriginalElements();
      } else {
        scheduleRun();
      }
    }
  });

  // 초기 설정 로드 후 시작
  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    settings = { ...DEFAULT_SETTINGS, ...stored };
    if (document.body) {
      run();
      startObserver();
    } else {
      document.addEventListener("DOMContentLoaded", () => {
        run();
        startObserver();
      });
    }
  });
})();
