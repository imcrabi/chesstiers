/**
 * Chess Tiers — MV3 Background Service Worker
 *
 * Chess.com PubAPI(https://api.chess.com/pub) 순차 요청, 캐싱, 백오프 처리.
 * PRD 2.2 및 14장 원칙:
 * - 순차 요청(동시성 1)으로 레이트 리밋 준수
 * - 캐시 활용으로 중복 호출 방지 (정상 1시간, 404/봇 15분)
 * - API 오류 시 기존 캐시 데이터를 유지하고 0으로 덮어쓰지 않음
 */
"use strict";

const PUBAPI_BASE = "https://api.chess.com/pub";
const CACHE_PREFIX = "ct_stats_v1:";
const CACHE_TTL_MS = 60 * 60 * 1000; // 1시간
const NEGATIVE_TTL_MS = 15 * 60 * 1000; // 15분 (봇 계정·404 등)
const MIN_REQUEST_GAP_MS = 180; // 순차 요청 간 최소 간격

const memoryCache = new Map();
const inflightMap = new Map();
const requestQueue = [];
let queueRunning = false;
let lastRequestAt = 0;

function normalizeUsername(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim().toLowerCase();
  // Chess.com username 규칙: 영문, 숫자, 밑줄, 하이픈 (2~40자)
  if (!/^[a-z0-9_-]{2,40}$/.test(cleaned)) return "";
  return cleaned;
}

async function readStorageCache(username) {
  const key = CACHE_PREFIX + username;
  try {
    const res = await chrome.storage.local.get(key);
    return res[key] || null;
  } catch (_) {
    return null;
  }
}

async function writeStorageCache(username, entry) {
  const key = CACHE_PREFIX + username;
  try {
    await chrome.storage.local.set({ [key]: entry });
  } catch (_) {
    // 스토리지 용량 초과 시 오래된 항목 정리 시도
    try {
      const all = await chrome.storage.local.get(null);
      const cacheKeys = Object.keys(all)
        .filter((k) => k.startsWith(CACHE_PREFIX))
        .sort((a, b) => (all[a].fetchedAt || 0) - (all[b].fetchedAt || 0));
      if (cacheKeys.length > 50) {
        await chrome.storage.local.remove(cacheKeys.slice(0, Math.floor(cacheKeys.length / 2)));
        await chrome.storage.local.set({ [key]: entry });
      }
    } catch (_) {
      // 메모리 캐시만 유지
    }
  }
}

function isCacheFresh(entry) {
  if (!entry || typeof entry.fetchedAt !== "number") return false;
  const ttl = entry.notFound ? NEGATIVE_TTL_MS : CACHE_TTL_MS;
  return Date.now() - entry.fetchedAt < ttl;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchStatsFromPubApi(username) {
  const url = `${PUBAPI_BASE}/player/${encodeURIComponent(username)}/stats`;
  let attempt = 0;
  let backoff = 600;

  while (attempt < 3) {
    attempt++;
    const elapsed = Date.now() - lastRequestAt;
    if (elapsed < MIN_REQUEST_GAP_MS) {
      await sleep(MIN_REQUEST_GAP_MS - elapsed);
    }
    lastRequestAt = Date.now();

    try {
      const resp = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        cache: "no-store",
      });

      if (resp.status === 404 || resp.status === 410) {
        return {
          ok: false,
          notFound: true,
          status: resp.status,
          error: "Account not found",
        };
      }

      if (resp.status === 429 || resp.status >= 500) {
        if (attempt < 3) {
          await sleep(backoff);
          backoff *= 2;
          continue;
        }
        return {
          ok: false,
          rateLimited: resp.status === 429,
          status: resp.status,
          error: resp.status === 429 ? "API rate limit (429)" : `API server error (${resp.status})`,
        };
      }

      if (!resp.ok) {
        return {
          ok: false,
          status: resp.status,
          error: `HTTP ${resp.status}`,
        };
      }

      const data = await resp.json();
      // 필요한 4개 종목 필드만 최소 추출 (PRD 13.3 최소 수집 원칙)
      const slimStats = {
        chess_rapid: data.chess_rapid || null,
        chess_blitz: data.chess_blitz || null,
        chess_bullet: data.chess_bullet || null,
        chess_daily: data.chess_daily || null,
      };
      return {
        ok: true,
        stats: slimStats,
      };
    } catch (err) {
      if (attempt < 3) {
        await sleep(backoff);
        backoff *= 2;
        continue;
      }
      return {
        ok: false,
        networkError: true,
        error: err && err.message ? err.message : "Network error",
      };
    }
  }

  return { ok: false, error: "Request failed" };
}

function enqueuePubApiFetch(username, staleEntry) {
  return new Promise((resolve) => {
    requestQueue.push({ username, staleEntry, resolve });
    processQueue();
  });
}

async function processQueue() {
  if (queueRunning) return;
  queueRunning = true;
  try {
    while (requestQueue.length > 0) {
      const task = requestQueue.shift();
      const result = await fetchStatsFromPubApi(task.username);

      if (result.ok) {
        const entry = {
          ok: true,
          username: task.username,
          stats: result.stats,
          fetchedAt: Date.now(),
          notFound: false,
        };
        memoryCache.set(task.username, entry);
        await writeStorageCache(task.username, entry);
        task.resolve({ ...entry, fromCache: false });
      } else if (result.notFound) {
        const entry = {
          ok: false,
          username: task.username,
          notFound: true,
          error: result.error,
          fetchedAt: Date.now(),
        };
        memoryCache.set(task.username, entry);
        await writeStorageCache(task.username, entry);
        task.resolve({ ...entry, fromCache: false });
      } else {
        // API 장애 시 기존 유효 캐시가 있으면 보존해 반환 (PRD 2.2)
        if (task.staleEntry && task.staleEntry.ok) {
          task.resolve({
            ...task.staleEntry,
            fromCache: true,
            stale: true,
            warning: result.error,
          });
        } else {
          task.resolve({
            ok: false,
            username: task.username,
            error: result.error,
            rateLimited: Boolean(result.rateLimited),
          });
        }
      }
    }
  } finally {
    queueRunning = false;
  }
}

async function handleFetchPlayerStats(rawUsername, forceRefresh) {
  const username = normalizeUsername(rawUsername);
  if (!username) {
    return { ok: false, error: "Invalid username" };
  }

  let cached = memoryCache.get(username) || null;
  if (!cached) {
    cached = await readStorageCache(username);
    if (cached) memoryCache.set(username, cached);
  }

  if (!forceRefresh && isCacheFresh(cached)) {
    return { ...cached, fromCache: true };
  }

  if (inflightMap.has(username)) {
    return inflightMap.get(username);
  }

  const promise = enqueuePubApiFetch(username, cached).finally(() => {
    inflightMap.delete(username);
  });
  inflightMap.set(username, promise);
  return promise;
}

async function handleClearCache() {
  memoryCache.clear();
  try {
    const all = await chrome.storage.local.get(null);
    const keys = Object.keys(all).filter((k) => k.startsWith(CACHE_PREFIX));
    if (keys.length > 0) {
      await chrome.storage.local.remove(keys);
    }
    return { ok: true, cleared: keys.length };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : "Failed to clear cache" };
  }
}

// 기본 설정 초기화
chrome.runtime.onInstalled.addListener(() => {
  const defaults = {
    enabled: true,
    calcMode: "ars",                 // "ars" (PRD ARS 2.0 통합) | "single" (현재 종목 즉시 환산)
    datasetId: "prd_v0_5", // "chessratinghq_2026_07" | "prd_v0_4_approx"
    includeDaily: true,
    hideOriginalRating: true,        // 툴팁에서도 원본 숫자 레이팅 숨김 여부
    promotionSound: true,
    promotionAnimation: true,       // PubAPI 미인정 계정에 현재 화면 레이팅 추정치(~티어) 표시 여부
    replaceChatRatings: true,        // 채팅 시작/종료 메시지의 레이팅 치환/숨김
    showHoverCard: true,             // 배지 호버 시 ARS 2.0 상세 툴팁 카드 표시
    showListTiers: true,
    replaceProfileRatings: true,     // 프로필 페이지(/member/*) 레이팅에도 티어 배지 표시
  };
  chrome.storage.sync.get(Object.keys(defaults), (existing) => {
    const toSet = {};
    for (const [k, v] of Object.entries(defaults)) {
      if (existing[k] === undefined || ["calcMode","datasetId","includeDaily"].includes(k)) toSet[k] = v;
    }
    if (Object.keys(toSet).length > 0) {
      chrome.storage.sync.set(toSet);
    }
  });
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg.type !== "string") return false;

  if (msg.type === "FETCH_PLAYER_STATS") {
    handleFetchPlayerStats(msg.username, Boolean(msg.forceRefresh)).then(sendResponse);
    return true;
  }

  if (msg.type === "CLEAR_CACHE") {
    handleClearCache().then(sendResponse);
    return true;
  }

  return false;
});
