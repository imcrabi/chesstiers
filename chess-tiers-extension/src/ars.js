/**
 * Chess Tiers — ARS 2.1 적응형 레이팅 환산 및 18단계 티어 판정 엔진
 *
 * Chess_Tiers_PRD.md v0.5 섹션 2, 3, 4 구현:
 * - 유효 종목 필터링: Rapid(20판), Blitz(30판), Bullet(30판), Daily(10판)
 * - 최근 활동 기준: 실시간 90일, Daily 180일
 * - RD <= 100 (누락 시 보수적 대체 RD = 100, 0으로 간주 금지)
 * - p_i = F_i(R_i), RER_i = inverse_F_rapid(p_i), w_i = 1 / (RD_i^2 + 2500)
 * - CT Rating = sum(RER_i * w_i) / sum(w_i)
 * - 판단은 반올림 전 값, 화면 표시는 정수
 */
(function (root, factory) {
  const dist =
    root.ChessTiersDistributions ||
    (typeof require !== "undefined" ? require("./distributions.js") : null);
  const api = factory(dist);
  root.ChessTiersARS = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : self, function (Dist) {
  "use strict";

  const MODE_RULES = Object.freeze({
    rapid:  Object.freeze({ apiKey: "chess_rapid",  label: "Rapid",  minGames: 20, maxRd: 100, activeDays: 90 }),
    blitz:  Object.freeze({ apiKey: "chess_blitz",  label: "Blitz",  minGames: 30, maxRd: 100, activeDays: 90 }),
    bullet: Object.freeze({ apiKey: "chess_bullet", label: "Bullet", minGames: 30, maxRd: 100, activeDays: 90 }),
    daily:  Object.freeze({ apiKey: "chess_daily",  label: "Daily",  minGames: 10, maxRd: 100, activeDays: 180 }),
  });

  const SUPPORTED_MODES = Object.freeze(["rapid", "blitz", "bullet", "daily"]);
  const FALLBACK_RD = 100;
  const RD_WEIGHT_CONSTANT = 2500; // w_i = 1 / (RD_i^2 + 2500)

  function getDataset(datasetId) {
    return Dist.DATASETS[Dist.DEFAULT_DATASET_ID];
  }

  /**
   * 분포 포인트 단조성 검증 (PRD 3.4)
   * x(레이팅)는 엄격 증가, y(백분위)는 비감소여야 한다.
   */
  function validateMonotonicity(points) {
    if (!Array.isArray(points) || points.length < 2) return false;
    for (let i = 1; i < points.length; i++) {
      if (points[i][0] <= points[i - 1][0]) return false;
      if (points[i][1] < points[i - 1][1]) return false;
    }
    return true;
  }

  /**
   * 누적 분포 함수 F_i(rating) -> 0~100 백분위
   * 지원 범위 밖 데이터는 임의 외삽하지 않고 경계값으로 클램핑 + outOfRange 플래그 반환.
   */
  function evaluateCdf(points, rating) {
    const first = points[0];
    const last = points[points.length - 1];
    if (rating <= first[0]) {
      return { percentile: first[1], outOfRange: rating < first[0] ? "below" : null };
    }
    if (rating >= last[0]) {
      return { percentile: last[1], outOfRange: rating > last[0] ? "above" : null };
    }
    let lo = 0;
    let hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid][0] <= rating) lo = mid;
      else hi = mid;
    }
    const [x0, y0] = points[lo];
    const [x1, y1] = points[hi];
    if (x1 === x0) return { percentile: y0, outOfRange: null };
    const ratio = (rating - x0) / (x1 - x0);
    return { percentile: y0 + ratio * (y1 - y0), outOfRange: null };
  }

  /**
   * 역 누적 분포 함수 inverse_F(percentile) -> rating
   * 동점·평탄 구간에서는 해당 백분위에 도달하는 가장 왼쪽(최소) 레이팅을 반환한다 (PRD 3.4).
   */
  function evaluateInverseCdf(points, percentile) {
    const first = points[0];
    const last = points[points.length - 1];
    if (percentile <= first[1]) return first[0];
    if (percentile > last[1]) return last[0];

    // 좌측 경계 탐색 (평탄 구간에서 최소 x 선택)
    let lo = 0;
    let hi = points.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (points[mid][1] < percentile) lo = mid + 1;
      else hi = mid;
    }
    if (lo === 0) return points[0][0];
    const [x0, y0] = points[lo - 1];
    const [x1, y1] = points[lo];
    if (y1 === y0) return x0;
    const ratio = (percentile - y0) / (y1 - y0);
    return x0 + ratio * (x1 - x0);
  }

  /**
   * 현재 데이터셋 기준 18단계 티어별 최소 Rapid 환산 레이팅 경계표 계산
   */
  function getTierThresholds(datasetId) {
    const dataset = getDataset(datasetId);
    const rapidPoints = dataset.modes.rapid.points;
    return Dist.TIERS.map((tier) => {
      if (tier.minPercentile <= 0) {
        return Object.freeze({
          ...tier,
          minCtRating: null,
          minCtRatingDisplay: "No minimum",
          isPrdUnverifiedTail:
            dataset.id === "prd_v0_4_approx" && tier.prdApproxRapid === null && tier.minPercentile > 0,
        });
      }
      const exactRating = evaluateInverseCdf(rapidPoints, tier.minPercentile);
      return Object.freeze({
        ...tier,
        minCtRating: exactRating,
        minCtRatingDisplay: Math.ceil(exactRating),
        isPrdUnverifiedTail:
          dataset.id === "prd_v0_4_approx" && tier.prdApproxRapid === null,
      });
    });
  }

  /**
   * CT Rating(반올림 전)으로 18단계 티어 결정 (PRD 4.2)
   * 경계값 이상의 CT Rating을 가진 가장 높은 티어(rankIndex가 가장 작은 티어)를 반환한다.
   */
  function getTierForRating(ctRating, datasetId) {
    const thresholds = getTierThresholds(datasetId);
    if (typeof ctRating !== "number" || !Number.isFinite(ctRating)) {
      return null;
    }
    for (let i = 0; i < thresholds.length; i++) {
      const t = thresholds[i];
      if (t.minCtRating === null || ctRating >= t.minCtRating - 1e-9) {
        return t;
      }
    }
    return thresholds[thresholds.length - 1];
  }

  /**
   * 백분위(0~100)로 18단계 티어 직접 결정
   */
  function getTierForPercentile(percentile, datasetId) {
    const thresholds = getTierThresholds(datasetId);
    if (typeof percentile !== "number" || !Number.isFinite(percentile)) {
      return null;
    }
    for (let i = 0; i < thresholds.length; i++) {
      if (percentile >= thresholds[i].minPercentile - 1e-9) {
        return thresholds[i];
      }
    }
    return thresholds[thresholds.length - 1];
  }

  /**
   * 단일 종목 레이팅 -> Rapid 공통 척도 환산(RER) 및 18단계 티어 계산
   * Rapid 자체는 동일 분포 버전에서 원본 레이팅과 일치한다 (PRD 3.2).
   */
  function evaluateSingleMode(mode, rating, datasetId) {
    const normalizedMode = SUPPORTED_MODES.includes(mode) ? mode : "rapid";
    const dataset = getDataset(datasetId);
    const modeDist = dataset.modes[normalizedMode];
    const rapidDist = dataset.modes.rapid;

    if (typeof rating !== "number" || !Number.isFinite(rating) || rating <= 0) {
      return {
        status: "UNRANKED",
        mode: normalizedMode,
        rawRating: null,
        percentile: null,
        rer: null,
        ctRating: null,
        ctRatingDisplay: null,
        tier: null,
        datasetId: dataset.id,
      };
    }

    const { percentile, outOfRange } = evaluateCdf(modeDist.points, rating);
    // Rapid 자체의 환산값은 원본 레이팅과 일치 (PRD 3.2)
    const rer = normalizedMode === "rapid" ? rating : evaluateInverseCdf(rapidDist.points, percentile);
    const tier = getTierForRating(rer, dataset.id);

    return {
      status: "QUALIFIED",
      source: "single_mode",
      mode: normalizedMode,
      rawRating: rating,
      percentile,
      rer,
      ctRating: rer,
      ctRatingDisplay: Math.round(rer),
      ctPercentile: percentile,
      tier,
      outOfRange,
      isApproximate: Boolean(modeDist.isApproximate),
      datasetId: dataset.id,
      datasetName: dataset.shortName,
    };
  }

  /**
   * Chess.com PubAPI `/player/{username}/stats` JSON을 기반으로 ARS 2.1 통합 CT Rating 및 티어 계산
   *
   * options:
   * - datasetId: 분포 데이터셋 ID
   * - includeDaily: Daily 종목 포함 여부 (기본 true)
   * - nowMs: 기준 시각 (테스트용 주입 가능, 기본 Date.now())
   * - ignoreActivityWindow: 활동 기간 조건 완화 여부 (기본 false, PRD 엄격 준수)
   */
  function evaluatePubApiStats(statsJson, options) {
    const opts = options || {};
    const dataset = getDataset(opts.datasetId);
    const includeDaily = true;
    const nowMs = typeof opts.nowMs === "number" ? opts.nowMs : Date.now();
    const rapidPoints = dataset.modes.rapid.points;

    const modeBreakdown = [];
    const eligibleModes = [];
    let hasAnyPlayedGame = false;

    for (const mode of SUPPORTED_MODES) {
      const rule = MODE_RULES[mode];
      const block = statsJson && statsJson[rule.apiKey];

      if (!includeDaily && mode === "daily") {
        modeBreakdown.push({
          mode,
          label: rule.label,
          eligible: false,
          reasonCode: "DAILY_DISABLED",
          reasonText: "Daily disabled in settings",
          rawRating: block && block.last ? block.last.rating : null,
          games: 0,
        });
        continue;
      }

      if (!block || !block.last || !Number.isFinite(block.last.rating) || block.last.rating <= 0) {
        modeBreakdown.push({
          mode,
          label: rule.label,
          eligible: false,
          reasonCode: "NOT_PLAYED",
          reasonText: "Not played",
          rawRating: null,
          games: 0,
        });
        continue;
      }

      const rawRating = block.last.rating;
      const rec = block.record || {};
      const games = (rec.win || 0) + (rec.loss || 0) + (rec.draw || 0);
      if (games > 0) hasAnyPlayedGame = true;

      // RD 처리: 누락 시 0으로 간주하지 않고 보수적 대체 RD 100 적용 (PRD 2.2)
      const hasActualRd = typeof block.last.rd === "number" && Number.isFinite(block.last.rd) && block.last.rd > 0;
      const rd = hasActualRd ? block.last.rd : FALLBACK_RD;
      const rdFallback = !hasActualRd;

      // 최근 활동일 확인 (last.date는 Unix 초)
      const lastDateSec = typeof block.last.date === "number" ? block.last.date : null;
      const daysSinceLastGame =
        lastDateSec !== null ? (nowMs - lastDateSec * 1000) / (1000 * 60 * 60 * 24) : null;

      let reasonCode = "ELIGIBLE";
      let reasonText = "Eligible";

      if (games < rule.minGames) {
        reasonCode = "INSUFFICIENT_GAMES";
        reasonText = `Too few games (${games}/${rule.minGames})`;
      } else if (hasActualRd && rd > rule.maxRd) {
        reasonCode = "HIGH_RD";
        reasonText = `RD too high (${rd} > ${rule.maxRd})`;
      } else if (daysSinceLastGame === null || !Number.isFinite(daysSinceLastGame) || daysSinceLastGame < -0.01) {
        reasonCode = "UNKNOWN_ACTIVITY";
        reasonText = "Activity date unavailable";
      } else if (daysSinceLastGame > rule.activeDays) {
        reasonCode = "INACTIVE";
        reasonText = `Inactive for ${rule.activeDays} days (last played ${Math.floor(daysSinceLastGame)} days ago)`;
      }

      const modeDist = dataset.modes[mode];
      const { percentile, outOfRange } = evaluateCdf(modeDist.points, rawRating);
      const rer = mode === "rapid" ? rawRating : evaluateInverseCdf(rapidPoints, percentile);
      const weight = 1 / (rd * rd + RD_WEIGHT_CONSTANT);

      const entry = {
        mode,
        label: rule.label,
        eligible: reasonCode === "ELIGIBLE",
        reasonCode,
        reasonText,
        rawRating,
        rd,
        rdFallback,
        games,
        lastDateSec,
        daysSinceLastGame: daysSinceLastGame !== null ? Math.round(daysSinceLastGame) : null,
        percentile,
        rer,
        weight,
        weightShare: 0,
        outOfRange,
        isApproximate: Boolean(modeDist.isApproximate),
      };

      modeBreakdown.push(entry);
      if (entry.eligible) {
        eligibleModes.push(entry);
      }
    }

    if (eligibleModes.length === 0) {
      return {
        status: hasAnyPlayedGame ? "PROVISIONAL" : "UNRANKED",
        source: "ars_pubapi",
        ctRating: null,
        ctRatingDisplay: null,
        ctPercentile: null,
        tier: null,
        eligibleCount: 0,
        modes: modeBreakdown,
        datasetId: dataset.id,
        datasetName: dataset.shortName,
        computedAt: nowMs,
      };
    }

    let weightedSum = 0;
    let totalWeight = 0;
    for (const m of eligibleModes) {
      weightedSum += m.rer * m.weight;
      totalWeight += m.weight;
    }
    const ctRating = eligibleModes.length === 1 ? eligibleModes[0].rer : weightedSum / totalWeight;
    for (const m of eligibleModes) {
      m.weightShare = m.weight / totalWeight;
    }

    const { percentile: ctPercentile } = evaluateCdf(rapidPoints, ctRating);
    const tier = getTierForRating(ctRating, dataset.id);

    // 다음 티어까지 남은 CT Rating 및 방어선 경고(현재 티어 최소 기준 - 50점, PRD 8.1) 계산
    const thresholds = getTierThresholds(dataset.id);
    const nextTier = tier.rankIndex > 0 ? thresholds[tier.rankIndex - 1] : null;
    const pointsToNextTier =
      nextTier && nextTier.minCtRating !== null
        ? Math.max(0, Math.ceil(nextTier.minCtRating - ctRating))
        : null;

    return {
      status: "QUALIFIED",
      source: "ars_pubapi",
      ctRating,
      ctRatingDisplay: Math.round(ctRating),
      ctPercentile,
      tier,
      nextTier,
      pointsToNextTier,
      eligibleCount: eligibleModes.length,
      hasApproximateMode: eligibleModes.some((m) => m.isApproximate),
      isEstimated: eligibleModes.some(m => m.isApproximate || m.rdFallback || m.outOfRange),
      rulesetVersion: "0.5",
      datasetVersion: "crhq-2026-07-candidate",
      hasRdFallback: eligibleModes.some((m) => m.rdFallback),
      modes: modeBreakdown,
      datasetId: dataset.id,
      datasetName: dataset.shortName,
      computedAt: nowMs,
    };
  }

  /**
   * 게임 종료 후 레이팅 변동 비교 -> 승급 / 강등 / 유지 판정
   */
  // Only compare independently observed, game-matched full snapshots.
  function compareGameSnapshots(beforeStats, afterStats, mode, oldRating, newRating, nowMs = Date.now()) {
    if (!SUPPORTED_MODES.includes(mode) || !beforeStats || !afterStats) return null;
    const b = beforeStats[MODE_RULES[mode].apiKey], a = afterStats[MODE_RULES[mode].apiKey];
    const count = x => (x?.record?.win || 0) + (x?.record?.loss || 0) + (x?.record?.draw || 0);
    if (b?.last?.rating !== oldRating || a?.last?.rating !== newRating || count(a) !== count(b)+1 || !(a.last.date >= b.last.date)) return null;
    for (const m of SUPPORTED_MODES) {
      if (m === mode) continue;
      const x=beforeStats[MODE_RULES[m].apiKey], y=afterStats[MODE_RULES[m].apiKey];
      if (count(x)!==count(y) || x?.last?.rating!==y?.last?.rating || x?.last?.rd!==y?.last?.rd || x?.last?.date!==y?.last?.date) return null;
    }
    const before=evaluatePubApiStats(beforeStats,{nowMs}), after=evaluatePubApiStats(afterStats,{nowMs});
    if (!before.tier || !after.tier || before.isEstimated || after.isEstimated) return null;
    if (before.modes.filter(m=>m.eligible).map(m=>m.mode).join()!==after.modes.filter(m=>m.eligible).map(m=>m.mode).join()) return null;
    if (!before.modes.find(m=>m.mode===mode)?.eligible) return null;
    const direction=after.tier.rankIndex<before.tier.rankIndex?"PROMOTED":after.tier.rankIndex>before.tier.rankIndex?"DEMOTED":"SAME";
    return {direction,before:before.tier,after:after.tier,beforeCT:before.ctRating,afterCT:after.ctRating};
  }

  return Object.freeze({
    MODE_RULES,
    SUPPORTED_MODES,
    FALLBACK_RD,
    RD_WEIGHT_CONSTANT,
    getDataset,
    validateMonotonicity,
    evaluateCdf,
    evaluateInverseCdf,
    getTierThresholds,
    getTierForRating,
    getTierForPercentile,
    evaluateSingleMode,
    evaluatePubApiStats,
    compareGameSnapshots,
  });
});
