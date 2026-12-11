# Chess Tiers — Chrome Extension

![Version](https://img.shields.io/badge/version-1.0.6-blue)
![Manifest](https://img.shields.io/badge/Manifest-V3-orange)

A Manifest V3 Chrome extension that replaces numerical ratings on Chess.com with an **18-tier ranking system (0+ to 5-)** using the **ARS 2.3 Adaptive Rating System** defined in the PRD v0.7 eligibility amendment, using the unchanged v0.5 calibration.

> Unofficial extension. Not affiliated with Chess.com or FIDE.

## Features

- **18 tiers:** From 0+ (top 0.1%) to 5- (lowest tier).
- **ARS 2.3:** Combines eligible Rapid, Blitz, Bullet, and Daily ratings using Chess.com's Published Data API. Puzzles and variants are excluded.
- **One fixed PRD v0.5 calibration:** Uses the candidate 2026-07 Chess Rating HQ distribution and approximate Daily mapping. The older PRD v0.4 preset and single-mode option cannot change the ranking. Reported mode samples: Rapid 13,508, Blitz 9,361, Bullet 5,085. This is a candidate dataset, not a verified population census.
- **FORM visual identity and promotions:** Six original geometric chess crests, eighteen sub-tier variants, a 4.32-second main-tier shape-morph sequence and a 3.28-second sub-tier precision sequence, and tier-colored reveals. The preview supports all 17 adjacent promotions, with original ASCENSION (main-tier) and PRECISION (sub-tier) soundtracks bundled locally. Live projected and verified promotions play the appropriate track when sound is enabled and the browser permits audio playback. Supports skipping, keyboard dismissal and reduced motion. No external assets or network requests for the motion or soundtrack.
- **Gameplay integration:** Player rating displays, post-game promotion/demotion indicators, and rating messages in chat.
- **Enhanced profiles:** Large 34px tier panel with percentile and eligible mode count, including localized profile URLs, profile tabs, and fallback placement.
- **Player previews and social lists:** Tier badges beside usernames in supported preview cards, leaderboards, friends lists, and leagues. League points and positions are unchanged.
- **Configurable visibility:** Independently control profile/preview and user-list badges, hover details, numerical ratings, chat ratings, promotion animation, and promotion sound. Settings apply without a page reload.
- **Status indicators:** `…` (loading), `—` (request failed), `N/A` (account not found), `UNRANKED` / `PROV` (unranked or provisional), and `~` (estimated tier).
- **Performance:** Near-viewport lookup, up to five pending content-side requests, sequential background requests, caching, duplicate request prevention, and SPA navigation detection.
- **Accessibility:** PRD Section 15.2 dark colors (`#10131B`, `#191E29`), tier-specific colors, icons, symbols, and border styles.

## ARS 2.3 Eligibility

| Mode | Minimum Games | Recent Activity | Standard RD | Reduced-confidence RD |
|---|---|---|---|---|
| Rapid, Blitz, Bullet, Daily | No threshold for played modes | No cutoff | ≤100 | >100–200 |

A valid positive rating and evidence of rated play are required; an unplayed starting rating is never included. Game count and last activity are diagnostic information, not eligibility thresholds. A missing or partial record may be supported by a valid last-game timestamp.

Modes with actual RD above 200 are excluded. RD above 100 through 200 contributes using the existing continuous weight formula and makes the resulting tier estimated. If all contributing modes have reduced confidence, show `~tier PROV`, not a verified tier. If no mode contributes, show `PROV` without a tier (or `UNRANKED` if there are no recorded games). Older ratings can contribute; their last-played date is shown for context when old or unavailable. RD is the last reported value and may not reflect current uncertainty. Each mode reports its RD, game eligibility, inactivity and weight or specific exclusion reasons. Confidence labels describe policy, not calibrated probabilities.

Missing rating deviation (RD) is assigned a conservative fallback of 100, not zero. Eligible Daily and missing RD are marked estimated (`~`). Out-of-range inputs are explicitly labeled; a range limit alone does not mark the tier estimated when Rapid RER is exact or a one-sided clamp cannot change the endpoint tier. Snapshot promotion verification remains conservative. Missing activity dates do not exclude modes with recorded games. No single-mode tier is substituted when ARS data is unavailable. Eligible ratings are converted into percentiles and then Rapid-equivalent ratings (RER), before applying reliability weights:

$$
p_i = F_i(R_i), \qquad \mathrm{RER}_i = F_{\mathrm{rapid}}^{-1}(p_i)
$$

$$
w_i = \frac{1}{\mathrm{RD}_i^2+2500}
$$

$$
\mathrm{CT\ Rating} = \frac{\sum_i \mathrm{RER}_i w_i}{\sum_i w_i}
$$

## 18-Tier Rating Thresholds

| Rank Index | Tier | Target percentile | PRD v0.5 minimum integer CT Rating |
|---:|:---:|---:|---:|
| 0 | 0+ | 99.9% | 2366 |
| 1 | 0 | 99.5% | 2151 |
| 2 | 0- | 99% | 2067 |
| 3 | 1+ | 98% | 1915 |
| 4 | 1 | 97% | 1810 |
| 5 | 1- | 95% | 1649 |
| 6 | 2+ | 92% | 1505 |
| 7 | 2 | 90% | 1428 |
| 8 | 2- | 85% | 1259 |
| 9 | 3+ | 80% | 1141 |
| 10 | 3 | 70% | 972 |
| 11 | 3- | 60% | 833 |
| 12 | 4+ | 50% | 714 |
| 13 | 4 | 40% | 599 |
| 14 | 4- | 30% | 496 |
| 15 | 5+ | 20% | 392 |
| 16 | 5 | 10% | 273 |
| 17 | 5- | 0% | No minimum |

Exact, unrounded CT values are used for classification. The displayed cutoff is rounded upward. Percentiles are Rapid-equivalent reference estimates, not official Chess.com population ranks.

## Promotion verification

The extension captures a matching full ARS snapshot during a recognized game. When the post-game screen reports a rating change, it can immediately project the new ARS tier using the observed rating and previous RD/other mode inputs. The animation and badge explicitly show PROJECTED PROMOTION / API PENDING and `~` until public stats catch up. Only standard-confidence eligible snapshots with a recognized mode can produce a projection. Consecutive same-mode games in the same tab can reuse the projected rating for up to 30 minutes from the original API snapshot; the local chain is never stored as real API data. Fresh full snapshot comparison remains the only verified promotion path; inconsistent or incomplete snapshots do not yield verified changes. Matching public stats update the badge and result without replaying the animation. If the API result disagrees, the projection is replaced with the API tier. Retries are bounded (roughly eight minutes plus request time) and stop on navigation. No background persistence or official tier certification is implied.

## Installation

1. Download and extract the release ZIP or clone the repository.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. Pin Chess Tiers and visit [Chess.com](https://www.chess.com).

To update an unpacked installation, replace its files, reload the extension in `chrome://extensions`, and refresh Chess.com tabs.

## Tests

```bash
node tests/ars.test.mjs
# Optional browser regression tests (Python, Playwright, Chromium)
python tests/social-browser.test.py
python tests/popup-browser.test.py
python tests/promotion-browser.test.py
python tests/latency-browser.test.py
python tests/cinematic-browser.test.py
python tests/audio-browser.test.py
python tests/confidence-browser.test.py
```

## Release History

### v1.0.6 — RD-only eligibility

- Removed all minimum game-count and activity-period cutoffs for played modes.
- Kept RD thresholds, missing-RD fallback, weighting formula, 18 tier boundaries, and conservative promotion checks unchanged.
- Updated diagnostics to report old or missing activity dates without excluding the rating.

### v1.0.5 — Promotion latency fix

- Added immediate, clearly labeled ARS projections from observed game results and matching full baseline stats.
- Added bounded reconciliation retries, same-tab same-mode projection chaining and duplicate prevention.
- No changes to tier cutoffs, RD eligibility, FORM animations or soundtrack assets.

### v1.0.4 — Profile and ARS confidence update

- Move the profile tier panel below the horizontal nickname/action strip to avoid crowding and clipping.
- Distinguish uncertain tier labels from reference-distribution range limits; expose the exact reason in profiles, hover cards, and lookup.
- ARS 2.2 / PRD v0.6: reduced-confidence RD inclusion, provisional tier labels, detailed diagnostics and historical ratings.
- No title-based overrides or changes to the ARS weighting formula, 18 rating cutoffs, or conservative promotion verification.

### v1.0.3 — FORM Sonic Identity

- Added the original ASCENSION (4.32 s) and PRECISION (3.28 s) stereo MP3 soundtracks to verified live promotions and the preview.
- Selects the soundtrack based on whether the main tier changes; skips late audio rather than desynchronizing it.
- Added an independent Promotion Sound switch. Skipping a reveal stops its soundtrack; reduced-motion mode remains silent. Browser autoplay restrictions may also result in a silent reveal.
- ARS 2.1, PRD v0.5, tier thresholds and verification logic are unchanged.

### v1.0.2

- Locked the ranking to ARS 2.1 and the PRD v0.5 candidate dataset.
- Removed the alternate calculation and distribution selectors and Daily opt-out.
- Fixed cutoff rounding and unified game, profile, list, lookup, and result calculation.
- Added verified snapshot comparison and FORM vector motion reveal, with 17 selectable adjacent promotions in the preview (5 main-tier and 12 sub-tier).

### v1.0.1

- English localization for the extension UI, rating explanations, profile panels, hover cards, lookup results, and error messages.
- Improved profile detection for localized URLs, renamed username elements, and fallback rendering when the profile header is unavailable.
- Preserved the earlier ARS 2.0 calculation, tier thresholds, social badges, and existing settings.

### v1.0.0 — Initial Public Release

- ARS 2.0, 18-tier rankings, both distribution presets, gameplay integration, profile panels, player previews, leaderboards, friends, leagues, and configurable settings.

## Known Limitations

- Ratings depend on public Chess.com statistics and reference rating distributions. Original dataset provenance and representativeness remain to be independently validated. Daily uses an approximate mapping; the old extrapolation anchors have been removed. Missing RD, high-RD and Daily estimates do not trigger verified promotions. RD 200 is a provisional design threshold, not an empirically validated confidence boundary.
- Account age/status and official site certification are not verified by this extension; it is a rating visualization.
- Public API lag and Chess.com game identity/DOM detection can prevent live animations. The preview does not change ratings.
- Authenticated Chess.com layouts have not been fully verified in a live browser. Local mock DOM tests are used; selector adjustments may be necessary.
- Chess Tiers does not modify official ratings, matchmaking, game results, or league standings.

## References

- [Chess.com Published Data API](https://www.chess.com/news/view/published-data-api)
- [Chess Rating HQ methodology](https://chessratinghq.com/methodology)
- [ChessGoals rating comparison](https://chessgoals.com/table-test/)
