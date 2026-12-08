import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Dist = require("../src/distributions.js");
const ARS = require("../src/ars.js");

const NOW = Date.UTC(2026, 11, 7, 12, 0, 0);
const DAY_SEC = 86400;
const recentSec = Math.floor(NOW / 1000) - 5 * DAY_SEC;
const staleRealtimeSec = Math.floor(NOW / 1000) - 95 * DAY_SEC;
const activeDailySec = Math.floor(NOW / 1000) - 150 * DAY_SEC;
const staleDailySec = Math.floor(NOW / 1000) - 185 * DAY_SEC;

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test("1. 모든 데이터셋 4종목 CDF 단조성 검증", () => {
  for (const ds of Object.values(Dist.DATASETS)) {
    for (const mode of ARS.SUPPORTED_MODES) {
      assert.equal(
        ARS.validateMonotonicity(ds.modes[mode].points),
        true,
        `${ds.id}.${mode} 단조성 위반`
      );
    }
  }
});

test("2. PRD v0.5 fixed thresholds, all 18 boundaries", () => {
  const expected=[2366,2151,2067,1915,1810,1649,1505,1428,1259,1141,972,833,714,599,496,392,273,"No minimum"];
  const actual=ARS.getTierThresholds("prd_v0_4_approx");
  assert.deepEqual(actual.map(t=>t.minCtRatingDisplay),expected);
  for (const t of actual.slice(0,-1)) {
    assert.equal(ARS.getTierForRating(t.minCtRatingDisplay).label,t.label);
    assert.notEqual(ARS.getTierForRating(t.minCtRatingDisplay-1).label,t.label);
  }
});

test("3. Rapid 자체 환산값(RER)은 원본 레이팅과 일치 (PRD 3.2)", () => {
  for (const dsId of Object.keys(Dist.DATASETS)) {
    for (const rating of [500, 1000, 1450, 2100]) {
      const res = ARS.evaluateSingleMode("rapid", rating, dsId);
      assert.equal(res.rer, rating);
      assert.equal(res.ctRating, rating);
    }
  }
});

test("4. Rapid만 / Daily만 / Rapid+Daily / 4종목 전체 환산 검증", () => {
  // Rapid only
  const rapidOnly = ARS.evaluatePubApiStats(
    {
      chess_rapid: { last: { rating: 1200, rd: 50, date: recentSec }, record: { win: 15, loss: 10, draw: 0 } },
    },
    { datasetId: "prd_v0_4_approx", nowMs: NOW }
  );
  assert.equal(rapidOnly.status, "QUALIFIED");
  assert.equal(rapidOnly.ctRating, 1200);
  assert.equal(rapidOnly.tier.label, "3+");
  assert.equal(rapidOnly.eligibleCount, 1);

  // Daily only (150일 전 활동 -> Daily 180일 기준 충족)
  const dailyOnly = ARS.evaluatePubApiStats(
    {
      chess_daily: { last: { rating: 1520, rd: 60, date: activeDailySec }, record: { win: 8, loss: 3, draw: 1 } },
    },
    { datasetId: "chessratinghq_2026_07", nowMs: NOW }
  );
  assert.equal(dailyOnly.status, "QUALIFIED");
  assert.equal(dailyOnly.eligibleCount, 1);
  assert.ok(dailyOnly.tier !== null);
  assert.equal(dailyOnly.isEstimated,true);

  // 4종목 + 변형 체스/퍼즐 무시
  const allFour = ARS.evaluatePubApiStats(
    {
      chess_rapid: { last: { rating: 1500, rd: 40, date: recentSec }, record: { win: 20, loss: 10, draw: 2 } },
      chess_blitz: { last: { rating: 1450, rd: 45, date: recentSec }, record: { win: 20, loss: 15, draw: 5 } },
      chess_bullet: { last: { rating: 1400, rd: 50, date: recentSec }, record: { win: 20, loss: 20, draw: 0 } },
      chess_daily: { last: { rating: 1550, rd: 70, date: recentSec }, record: { win: 10, loss: 2, draw: 0 } },
      chess960_daily: { last: { rating: 2500, rd: 30, date: recentSec }, record: { win: 50, loss: 0, draw: 0 } },
      tactics: { highest: { rating: 3200 } },
    },
    { datasetId: "chessratinghq_2026_07", nowMs: NOW }
  );
  assert.equal(allFour.status, "QUALIFIED");
  assert.equal(allFour.eligibleCount, 4);
  assert.equal(allFour.modes.length, 4); // puzzle, chess960 제외
});

test("5. RD 누락 시 0으로 간주 금지, 보수적 대체 RD=100 적용 및 가중치 수식 검증", () => {
  const res = ARS.evaluatePubApiStats(
    {
      chess_rapid: { last: { rating: 1000, rd: 50, date: recentSec }, record: { win: 20, loss: 5, draw: 0 } },
      chess_blitz: { last: { rating: 1400, date: recentSec }, record: { win: 20, loss: 15, draw: 0 } }, // rd 누락
    },
    { datasetId: "chessratinghq_2026_07", nowMs: NOW }
  );
  assert.equal(res.status, "QUALIFIED");
  assert.equal(res.hasRdFallback, true);
  const rapidEntry = res.modes.find((m) => m.mode === "rapid");
  const blitzEntry = res.modes.find((m) => m.mode === "blitz");
  assert.equal(blitzEntry.rd, 100);
  assert.equal(blitzEntry.rdFallback, true);

  // w_rapid = 1 / (50^2 + 2500) = 1 / 5000 = 0.0002
  // w_blitz = 1 / (100^2 + 2500) = 1 / 12500 = 0.00008
  const expectedCt = (rapidEntry.rer * (1 / 5000) + blitzEntry.rer * (1 / 12500)) / (1 / 5000 + 1 / 12500);
  assert.ok(Math.abs(res.ctRating - expectedCt) < 1e-9);
});

test("6. 최소 경기 수 미달, RD 초과, 비활성 종목 제외 및 UNRANKED/PROVISIONAL 구분", () => {
  // 전혀 미플레이 -> UNRANKED
  const unranked = ARS.evaluatePubApiStats({}, { nowMs: NOW });
  assert.equal(unranked.status, "UNRANKED");
  assert.equal(unranked.tier, null);

  // 경기 수는 있으나 조건 미달 -> PROVISIONAL
  const provisional = ARS.evaluatePubApiStats(
    {
      chess_rapid: { last: { rating: 1500, rd: 50, date: recentSec }, record: { win: 10, loss: 9, draw: 0 } }, // 19판 (<20)
      chess_blitz: { last: { rating: 1500, rd: 120, date: recentSec }, record: { win: 20, loss: 20, draw: 0 } }, // RD 120 (>100)
      chess_bullet: { last: { rating: 1500, rd: 50, date: staleRealtimeSec }, record: { win: 20, loss: 20, draw: 0 } }, // 95일 전 (>90)
      chess_daily: { last: { rating: 1500, rd: 50, date: staleDailySec }, record: { win: 10, loss: 5, draw: 0 } }, // 185일 전 (>180)
    },
    { nowMs: NOW }
  );
  assert.equal(provisional.status, "PROVISIONAL");
  assert.equal(provisional.tier, null);
  assert.equal(provisional.modes.find((m) => m.mode === "rapid").reasonCode, "INSUFFICIENT_GAMES");
  assert.equal(provisional.modes.find((m) => m.mode === "blitz").reasonCode, "HIGH_RD");
  assert.equal(provisional.modes.find((m) => m.mode === "bullet").reasonCode, "INACTIVE");
  assert.equal(provisional.modes.find((m) => m.mode === "daily").reasonCode, "INACTIVE");
});

test("7. Raw CT compared before rounding; old options cannot change rules", () => {
  assert.equal(ARS.getTierForRating(495.1,"prd_v0_4_approx").label,"5+");
  assert.equal(ARS.getTierForRating(496).label,"4-");
  const data={chess_daily:{last:{rating:1500,rd:50,date:recentSec},record:{win:20}}};
  assert.equal(ARS.evaluatePubApiStats(data,{includeDaily:false,nowMs:NOW}).eligibleCount,1);
  assert.equal(ARS.getDataset("prd_v0_4_approx").id,"prd_v0_5");
});

test("8. ARS promotion requires matched full snapshots", () => {
  const snap=(r,w,rd=50)=>({chess_rapid:{last:{rating:r,rd,date:recentSec},record:{win:w,loss:20}}});
  const b=snap(490,20),a=snap(500,21);
  assert.equal(ARS.compareGameSnapshots(b,a,"rapid",490,500,NOW).direction,"PROMOTED");
  assert.equal(ARS.compareGameSnapshots(b,snap(500,22),"rapid",490,500,NOW),null);
  assert.equal(ARS.compareGameSnapshots(b,snap(500,21,undefined),"rapid",491,500,NOW),null);
  const b2={...b,chess_blitz:{last:{rating:1400,rd:50,date:recentSec},record:{win:40}}};
  const a2={...a,chess_blitz:b2.chess_blitz};
  assert.equal(ARS.compareGameSnapshots(b2,a2,"rapid",490,500,NOW).direction,"SAME");
  assert.equal(ARS.compareGameSnapshots(b2,a,"rapid",490,500,NOW),null);
  const missing=snap(490,20);delete missing.chess_rapid.last.rd;
  assert.equal(ARS.compareGameSnapshots(missing,a,"rapid",490,500,NOW),null);
});
// 실측 데이터셋 18단계 경계 출력 (검증용)
console.log("\n=== 실측 활성 분포 (chessratinghq_2026_07) 18단계 Rapid 기준 경계 ===");
for (const t of ARS.getTierThresholds("chessratinghq_2026_07")) {
  console.log(
    `#${String(t.rankIndex).padStart(2, "0")} | ${t.label.padEnd(2)} | minPct=${String(t.minPercentile).padStart(4)}% | top=${String(t.topPercent).padStart(5)}% | Rapid=${t.minCtRatingDisplay}`
  );
}
console.log(`\n총 ${passed}개 테스트 모두 통과.`);
