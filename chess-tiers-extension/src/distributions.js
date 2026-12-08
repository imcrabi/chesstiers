/**
 * Chess Tiers — 18단계 티어 정의 및 Chess.com 종목별 분포 데이터셋
 *
 * 출처 메타데이터:
 * 1) chessratinghq_2026_07 (기본 실측 프리셋)
 *    - 출처: Chess Rating HQ (https://chessratinghq.com/data/ratings.json, methodology)
 *    - 기준일: 2026-07-24
 *    - 표본: Chess.com 활성 계정 24,965명 (최근 90일 활동, RD <= 100, 30경기 이상)
 *      Rapid 13,508 / Blitz 9,361 / Bullet 5,085
 *    - Daily: ChessGoals 2026 대응표(https://chessgoals.com/table-test/)를
 *      Rapid 분포에 매핑한 참고 근사 곡선 (isApproximate: true)
 *
 * 2) prd_v0_4_approx (PRD v0.4 4.2장 근사 기준안 프리셋)
 *    - 출처: Chess_Tiers_PRD.md v0.4 섹션 4.2 Rapid 분포 지점
 *      (400,25%), (600,47.5%), (800,65%), (1000,80%), (1200,90%),
 *      (1400,95%), (1600,97.5%), (1800,99%)
 *    - 미확정 꼬리 구간(0+, 0, 5+, 5)은 참고 근사치로 보완하고 미검증 표시 유지
 */
(function (root, factory) {
  const api = factory();
  root.ChessTiersDistributions = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : self, function () {
  "use strict";

  // PRD 15.2 공식 디자인 토큰
  const THEME = Object.freeze({
    bg: "#10131B",
    card: "#191E29",
    accent: "#DDBB75",
    textPrimary: "#F3F4F6",
    textSecondary: "#8A91A3",
    mainTierColors: Object.freeze({
      0: "#DBAD43",
      1: "#AD80EA",
      2: "#548DDE",
      3: "#39AF91",
      4: "#B08B6C",
      5: "#939AA6",
    }),
  });

  // PRD 4.2 18단계 티어 정의 (rankIndex 0 = 최고 0+, 17 = 최저 5-)
  const TIERS = Object.freeze([
    { rankIndex: 0, label: "0+", mainTier: 0, sub: "+", minPercentile: 99.9, topPercent: 0.1, color: "#DBAD43", prdApproxRapid: null },
    { rankIndex: 1, label: "0",  mainTier: 0, sub: "",  minPercentile: 99.5, topPercent: 0.5, color: "#DBAD43", prdApproxRapid: null },
    { rankIndex: 2, label: "0-", mainTier: 0, sub: "-", minPercentile: 99.0, topPercent: 1.0, color: "#DBAD43", prdApproxRapid: 1800 },
    { rankIndex: 3, label: "1+", mainTier: 1, sub: "+", minPercentile: 98.0, topPercent: 2.0, color: "#AD80EA", prdApproxRapid: 1667 },
    { rankIndex: 4, label: "1",  mainTier: 1, sub: "",  minPercentile: 97.0, topPercent: 3.0, color: "#AD80EA", prdApproxRapid: 1560 },
    { rankIndex: 5, label: "1-", mainTier: 1, sub: "-", minPercentile: 95.0, topPercent: 5.0, color: "#AD80EA", prdApproxRapid: 1400 },
    { rankIndex: 6, label: "2+", mainTier: 2, sub: "+", minPercentile: 92.0, topPercent: 8.0, color: "#548DDE", prdApproxRapid: 1280 },
    { rankIndex: 7, label: "2",  mainTier: 2, sub: "",  minPercentile: 90.0, topPercent: 10.0, color: "#548DDE", prdApproxRapid: 1200 },
    { rankIndex: 8, label: "2-", mainTier: 2, sub: "-", minPercentile: 85.0, topPercent: 15.0, color: "#548DDE", prdApproxRapid: 1100 },
    { rankIndex: 9, label: "3+", mainTier: 3, sub: "+", minPercentile: 80.0, topPercent: 20.0, color: "#39AF91", prdApproxRapid: 1000 },
    { rankIndex: 10, label: "3", mainTier: 3, sub: "",  minPercentile: 70.0, topPercent: 30.0, color: "#39AF91", prdApproxRapid: 867 },
    { rankIndex: 11, label: "3-", mainTier: 3, sub: "-", minPercentile: 60.0, topPercent: 40.0, color: "#39AF91", prdApproxRapid: 743 },
    { rankIndex: 12, label: "4+", mainTier: 4, sub: "+", minPercentile: 50.0, topPercent: 50.0, color: "#B08B6C", prdApproxRapid: 629 },
    { rankIndex: 13, label: "4", mainTier: 4, sub: "",  minPercentile: 40.0, topPercent: 60.0, color: "#B08B6C", prdApproxRapid: 533 },
    { rankIndex: 14, label: "4-", mainTier: 4, sub: "-", minPercentile: 30.0, topPercent: 70.0, color: "#B08B6C", prdApproxRapid: 444 },
    { rankIndex: 15, label: "5+", mainTier: 5, sub: "+", minPercentile: 20.0, topPercent: 80.0, color: "#939AA6", prdApproxRapid: null },
    { rankIndex: 16, label: "5", mainTier: 5, sub: "",  minPercentile: 10.0, topPercent: 90.0, color: "#939AA6", prdApproxRapid: null },
    { rankIndex: 17, label: "5-", mainTier: 5, sub: "-", minPercentile: 0.0,  topPercent: 100.0, color: "#939AA6", prdApproxRapid: null },
  ].map((t) => Object.freeze(t)));

  // Chess Rating HQ 2026-07-24 실측 CDF (원본 0~1 백분위를 0~100으로 변환해 저장)
  function toPercentPoints(raw) {
    return raw.map(([rating, p]) => [rating, +(p * 100).toFixed(4)]);
  }

  const CRHQ_RAPID = toPercentPoints([
    [99,0.0],[100,0.00215],[113,0.00866],[125,0.01299],[137,0.01762],[149,0.02343],[162,0.02865],
    [174,0.03557],[186,0.04149],[198,0.0489],[211,0.05752],[223,0.06555],[235,0.07373],[247,0.08162],
    [259,0.08939],[272,0.09998],[284,0.10683],[296,0.11793],[308,0.12844],[321,0.13918],[333,0.14825],
    [345,0.1595],[357,0.16772],[370,0.17956],[382,0.19111],[394,0.20262],[406,0.21413],[418,0.22535],
    [431,0.23864],[443,0.25074],[455,0.2621],[467,0.27332],[480,0.28702],[492,0.29738],[504,0.30711],
    [516,0.31985],[528,0.33221],[541,0.34454],[553,0.35605],[565,0.36771],[577,0.37977],[590,0.39081],
    [602,0.40335],[614,0.41405],[626,0.42608],[639,0.43844],[651,0.44866],[663,0.45873],[675,0.46832],
    [687,0.47835],[700,0.4876],[712,0.49852],[724,0.50922],[736,0.5188],[749,0.53017],[761,0.54049],
    [773,0.55171],[785,0.562],[797,0.57092],[810,0.58291],[822,0.5928],[834,0.6012],[846,0.61134],
    [859,0.6213],[871,0.62985],[883,0.63899],[895,0.64784],[908,0.65691],[920,0.66612],[932,0.6743],
    [944,0.68245],[956,0.69052],[969,0.69851],[981,0.70625],[993,0.71395],[1005,0.72168],[1018,0.73042],
    [1030,0.73779],[1042,0.744],[1054,0.75067],[1067,0.75951],[1079,0.76647],[1091,0.77184],[1103,0.77943],
    [1115,0.7859],[1128,0.79238],[1140,0.79953],[1152,0.80552],[1164,0.81133],[1177,0.81592],[1189,0.82088],
    [1201,0.82655],[1213,0.83154],[1225,0.83684],[1238,0.84154],[1250,0.84676],[1262,0.85157],[1274,0.85568],
    [1287,0.85938],[1299,0.86271],[1311,0.86715],[1324,0.87082],[1337,0.87493],[1349,0.87889],[1361,0.88285],
    [1373,0.88644],[1386,0.88973],[1402,0.89366],[1414,0.89662],[1427,0.89984],[1439,0.90228],[1452,0.90672],
    [1464,0.90965],[1477,0.91331],[1489,0.91605],[1501,0.91894],[1515,0.9229],[1527,0.92504],[1539,0.92823],
    [1551,0.93111],[1565,0.93408],[1578,0.93707],[1591,0.93918],[1603,0.94163],[1617,0.94488],[1629,0.94699],
    [1643,0.94925],[1655,0.95095],[1671,0.95325],[1687,0.95499],[1705,0.95751],[1717,0.95939],[1731,0.96184],
    [1745,0.96398],[1760,0.96524],[1781,0.96661],[1795,0.96806],[1810,0.97013],[1826,0.97161],[1841,0.9732],
    [1860,0.97498],[1876,0.97635],[1901,0.97809],[1915,0.98012],[1937,0.98138],[1956,0.98271],[1978,0.98397],
    [2001,0.98519],[2017,0.98675],[2037,0.98827],[2057,0.98941],[2080,0.99078],[2107,0.99226],[2124,0.99374],
    [2149,0.99497],[2191,0.99604],[2229,0.99719],[2300,0.99819],[2371,0.99907],[2763,1.0]
  ]);

  const CRHQ_BLITZ = toPercentPoints([
    [99,0.0],[100,0.0023],[111,0.00876],[123,0.01378],[135,0.02131],[147,0.02826],[159,0.03643],
    [171,0.04257],[183,0.05192],[195,0.05907],[207,0.06746],[218,0.07649],[230,0.08471],[242,0.09331],
    [254,0.10319],[266,0.11318],[278,0.12424],[290,0.13524],[302,0.14667],[314,0.15527],[326,0.16505],
    [337,0.176],[349,0.18711],[361,0.19902],[373,0.21034],[385,0.2222],[397,0.23251],[409,0.24554],
    [421,0.25665],[433,0.26797],[445,0.27978],[456,0.29014],[468,0.30237],[480,0.31311],[492,0.32432],
    [504,0.33789],[516,0.34911],[528,0.35819],[540,0.37031],[552,0.37998],[564,0.3905],[575,0.39974],
    [587,0.41005],[599,0.42025],[611,0.43088],[623,0.43863],[635,0.4484],[647,0.45951],[659,0.47158],
    [671,0.48147],[683,0.49097],[694,0.49984],[706,0.50929],[718,0.51811],[730,0.5282],[742,0.53862],
    [754,0.54786],[766,0.55721],[778,0.56751],[790,0.57745],[802,0.58733],[813,0.59465],[825,0.60159],
    [837,0.60923],[849,0.61692],[861,0.62648],[873,0.63562],[885,0.64368],[897,0.65057],[909,0.6612],
    [921,0.669],[932,0.67487],[944,0.6815],[956,0.68876],[968,0.69512],[980,0.70062],[992,0.70612],
    [1004,0.71397],[1016,0.72172],[1028,0.72888],[1040,0.73507],[1051,0.74047],[1063,0.74623],[1075,0.75296],
    [1087,0.75964],[1100,0.7652],[1112,0.77107],[1124,0.77796],[1136,0.7825],[1148,0.78811],[1160,0.7934],
    [1173,0.79927],[1185,0.80461],[1197,0.80942],[1209,0.81455],[1221,0.81962],[1233,0.8255],[1245,0.83025],
    [1258,0.83533],[1270,0.8404],[1281,0.84339],[1293,0.84729],[1307,0.85135],[1319,0.85525],[1333,0.85926],
    [1345,0.86342],[1357,0.86705],[1369,0.86946],[1382,0.8733],[1395,0.87619],[1407,0.88051],[1420,0.88527],
    [1433,0.88853],[1446,0.89179],[1458,0.89547],[1471,0.8983],[1486,0.90231],[1499,0.90535],[1513,0.91027],
    [1527,0.91331],[1538,0.91662],[1553,0.91961],[1571,0.92175],[1584,0.92453],[1597,0.92752],[1610,0.93078],
    [1626,0.93377],[1638,0.93681],[1651,0.93959],[1666,0.94173],[1682,0.9444],[1696,0.94717],[1710,0.95027],
    [1727,0.95284],[1743,0.95583],[1758,0.95807],[1774,0.96026],[1787,0.9624],[1805,0.96459],[1825,0.96694],
    [1839,0.96875],[1855,0.97057],[1878,0.97329],[1898,0.97484],[1926,0.97687],[1955,0.97847],[1983,0.9805],
    [2004,0.98237],[2023,0.98403],[2074,0.98553],[2106,0.98713],[2130,0.98862],[2184,0.99001],[2237,0.99161],
    [2305,0.99316],[2332,0.99466],[2403,0.9961],[2501,0.99749],[2685,0.99877],[2943,1.0]
  ]);

  const CRHQ_BULLET = toPercentPoints([
    [99,0.0],[100,0.00413],[111,0.01268],[121,0.01898],[133,0.0293],[143,0.0352],[154,0.04218],
    [164,0.04877],[175,0.0589],[185,0.06785],[195,0.07807],[205,0.08594],[216,0.09607],[226,0.10678],
    [237,0.1178],[247,0.12793],[257,0.13677],[267,0.1471],[278,0.15831],[288,0.16794],[299,0.17758],
    [309,0.18889],[319,0.19902],[329,0.21042],[339,0.22094],[349,0.2293],[360,0.23943],[370,0.24985],
    [380,0.26224],[390,0.27188],[400,0.28525],[410,0.29587],[421,0.30944],[431,0.32193],[441,0.33029],
    [451,0.34031],[461,0.35064],[471,0.36008],[482,0.37247],[492,0.3826],[502,0.39312],[512,0.40364],
    [522,0.41357],[532,0.42439],[543,0.43412],[554,0.44435],[564,0.45329],[574,0.46205],[584,0.46834],
    [594,0.47591],[605,0.48702],[615,0.49794],[625,0.50855],[635,0.51563],[645,0.52311],[656,0.53107],
    [668,0.5414],[678,0.55192],[688,0.55772],[698,0.56539],[708,0.57375],[718,0.58092],[729,0.58909],
    [739,0.59715],[749,0.60531],[762,0.61337],[772,0.6179],[782,0.6237],[794,0.63019],[805,0.6355],
    [815,0.64218],[825,0.64739],[835,0.65202],[845,0.65683],[856,0.66224],[866,0.66814],[876,0.67502],
    [888,0.6823],[899,0.68741],[909,0.69528],[920,0.70187],[932,0.70728],[942,0.71465],[952,0.71986],
    [962,0.72498],[973,0.73156],[984,0.73628],[997,0.74051],[1007,0.74621],[1017,0.75261],[1029,0.759],
    [1039,0.76588],[1050,0.76981],[1063,0.77453],[1074,0.77984],[1085,0.78496],[1098,0.79066],[1109,0.79617],
    [1120,0.79951],[1132,0.80511],[1145,0.80836],[1160,0.81288],[1172,0.81652],[1182,0.82016],[1195,0.82517],
    [1210,0.82989],[1222,0.83422],[1234,0.83854],[1246,0.84228],[1259,0.84621],[1274,0.85005],[1287,0.85428],
    [1299,0.85831],[1310,0.86205],[1325,0.86598],[1335,0.86952],[1350,0.87365],[1362,0.87788],[1374,0.88043],
    [1384,0.88387],[1398,0.88732],[1409,0.89213],[1420,0.89508],[1436,0.89823],[1451,0.90138],[1465,0.9061],
    [1483,0.90924],[1496,0.91229],[1508,0.91662],[1522,0.92124],[1535,0.92458],[1549,0.92714],[1568,0.93088],
    [1587,0.93363],[1604,0.93648],[1618,0.93972],[1632,0.94248],[1655,0.94523],[1686,0.94789],[1700,0.95034],
    [1715,0.95379],[1737,0.95654],[1769,0.9588],[1791,0.96136],[1804,0.96382],[1833,0.96667],[1853,0.96922],
    [1885,0.97217],[1923,0.97512],[1954,0.97788],[1987,0.98033],[2011,0.98279],[2075,0.98496],[2107,0.98712],
    [2156,0.98928],[2217,0.99154],[2311,0.99381],[2427,0.99587],[2541,0.99794],[2905,1.0]
  ]);

  // Daily <-> Rapid 대응점 (ChessGoals 2026 비교표 기반 참고 근사 매핑)
  // [dailyRating, equivalentRapidRating]
  const DAILY_TO_RAPID_ANCHORS = [
    [100, 100],
    [400, 320],
    [650, 520],
    [850, 690],
    [1095, 905],
    [1150, 985],
    [1200, 1065],
    [1255, 1140],
    [1310, 1215],
    [1360, 1290],
    [1415, 1365],
    [1470, 1435],
    [1520, 1505],
    [1575, 1575],
    [1630, 1640],
    [1680, 1710],
    [1735, 1770],
    [1790, 1835],
    [1840, 1895],
    [1895, 1955],
    [1950, 2015],
    [2100, 2180],
    [2300, 2380],
    [2650, 2763],
  ];

  // 단조 선형 보간 유틸 (distributions 내부에서 Daily CDF 생성용)
  function evalLinear(points, x) {
    if (x <= points[0][0]) return points[0][1];
    const last = points[points.length - 1];
    if (x >= last[0]) return last[1];
    let lo = 0;
    let hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid][0] <= x) lo = mid;
      else hi = mid;
    }
    const [x0, y0] = points[lo];
    const [x1, y1] = points[hi];
    if (x1 === x0) return y0;
    return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }

  function buildDailyPointsFromRapid(rapidPoints) {
    const out = [[99, 0.0]];
    for (const [dailyR, eqRapid] of DAILY_TO_RAPID_ANCHORS) {
      const p = +evalLinear(rapidPoints, eqRapid).toFixed(4);
      if (out.length === 0 || dailyR > out[out.length - 1][0]) {
        const prevP = out[out.length - 1][1];
        out.push([dailyR, Math.max(prevP, p)]);
      }
    }
    if (out[out.length - 1][1] < 100) {
      out.push([2700, 100.0]);
    }
    return out;
  }

  // PRD v0.4 섹션 4.2 Rapid 기준 지점 + 참고 꼬리(미검증 표시)
  // 핵심 지점: (400,25), (600,47.5), (800,65), (1000,80), (1200,90), (1400,95), (1600,97.5), (1800,99)
  const PRD_RAPID = [
    [100, 0.0],
    [200, 10.0],   // 참고 근사 (PRD 미확정 구간: 5)
    [320, 20.0],   // 참고 근사 (PRD 미확정 구간: 5+)
    [400, 25.0],   // PRD 4.2 기준점
    [600, 47.5],   // PRD 4.2 기준점
    [800, 65.0],   // PRD 4.2 기준점
    [1000, 80.0],  // PRD 4.2 기준점
    [1200, 90.0],  // PRD 4.2 기준점
    [1400, 95.0],  // PRD 4.2 기준점
    [1600, 97.5],  // PRD 4.2 기준점
    [1800, 99.0],  // PRD 4.2 기준점
    [2000, 99.5],  // 참고 근사 (PRD 미확정 구간: 0)
    [2200, 99.9],  // 참고 근사 (PRD 미확정 구간: 0+)
    [2600, 100.0],
  ];

  // Blitz/Bullet <-> Rapid 상대 위치 보정 (PRD 근사 모드에서 타 종목 변환용)
  function buildShiftedPointsFromCrhq(targetRapidPoints, sourceModePoints, refRapidPoints) {
    // 각 백분위 지점에서 실측 모드 레이팅과 실측 Rapid 레이팅의 비율/차이를 이용해 매핑
    const out = [];
    for (const [r, p] of sourceModePoints) {
      // 동일 실측 백분위에 해당하는 실측 Rapid 레이팅 -> PRD Rapid 백분위로 사상
      const eqRapid = evalInverseLinear(refRapidPoints, p);
      const mappedP = +evalLinear(targetRapidPoints, eqRapid).toFixed(4);
      if (out.length === 0 || r > out[out.length - 1][0]) {
        const prevP = out.length ? out[out.length - 1][1] : 0;
        out.push([r, Math.max(prevP, mappedP)]);
      }
    }
    return out;
  }

  function evalInverseLinear(points, p) {
    if (p <= points[0][1]) return points[0][0];
    const last = points[points.length - 1];
    if (p >= last[1]) return last[0];
    let lo = 0;
    let hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid][1] <= p) lo = mid;
      else hi = mid;
    }
    const [x0, y0] = points[lo];
    const [x1, y1] = points[hi];
    if (y1 === y0) return x0;
    return x0 + ((p - y0) / (y1 - y0)) * (x1 - x0);
  }

  const DATASETS = Object.freeze({
    chessratinghq_2026_07: Object.freeze({
      id: "chessratinghq_2026_07",
      name: "Empirical Active Distribution (2026-07)",
      shortName: "Empirical 2026-07",
      asOf: "2026-07-24",
      source: "Chess Rating HQ + approximate Daily mapping from ChessGoals",
      sourceUrl: "https://chessratinghq.com/methodology",
      sampleSize: { total: 24965, rapid: 13508, blitz: 9361, bullet: 5085 },
      modes: Object.freeze({
        rapid:  Object.freeze({ points: CRHQ_RAPID,  isApproximate: false, sample: 13508 }),
        blitz:  Object.freeze({ points: CRHQ_BLITZ,  isApproximate: false, sample: 9361 }),
        bullet: Object.freeze({ points: CRHQ_BULLET, isApproximate: false, sample: 5085 }),
        daily:  Object.freeze({ points: buildDailyPointsFromRapid(CRHQ_RAPID), isApproximate: true, sample: null }),
      }),
    }),
    prd_v0_4_approx: Object.freeze({
      id: "prd_v0_4_approx",
      name: "PRD v0.4 Approximation",
      shortName: "PRD v0.4 Approx.",
      asOf: "2026-12-07",
      source: "Chess_Tiers_PRD.md v0.4 Section 4.2 Rapid reference points (approximate tails)",
      sourceUrl: "",
      sampleSize: null,
      modes: Object.freeze({
        rapid:  Object.freeze({ points: PRD_RAPID, isApproximate: true, sample: null }),
        blitz:  Object.freeze({ points: buildShiftedPointsFromCrhq(PRD_RAPID, CRHQ_BLITZ, CRHQ_RAPID), isApproximate: true, sample: null }),
        bullet: Object.freeze({ points: buildShiftedPointsFromCrhq(PRD_RAPID, CRHQ_BULLET, CRHQ_RAPID), isApproximate: true, sample: null }),
        daily:  Object.freeze({ points: buildDailyPointsFromRapid(PRD_RAPID), isApproximate: true, sample: null }),
      }),
    }),
  });

  return Object.freeze({
    THEME,
    TIERS,
    DATASETS,
    DEFAULT_DATASET_ID: "chessratinghq_2026_07",
  });
});
