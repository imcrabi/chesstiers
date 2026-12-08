# Chess Tiers — Chrome Extension

![Version](https://img.shields.io/badge/version-1.0.1-blue)
![Manifest](https://img.shields.io/badge/Manifest-V3-orange)

A Manifest V3 Chrome extension that replaces numerical ratings on Chess.com with an **18-tier ranking system (0+ to 5-)** using the **ARS 2.0 Adaptive Rating System** defined in `Chess_Tiers_PRD.md` (v0.4).

> Unofficial extension. Not affiliated with Chess.com or FIDE.

## Features

- **18 tiers:** From 0+ (top 0.1%) to 5- (lowest tier).
- **ARS 2.0:** Combines eligible Rapid, Blitz, Bullet, and Daily ratings using Chess.com's Published Data API. Puzzles and variants are excluded.
- **Single-mode conversion:** Converts the current mode's rating to the Rapid-equivalent scale.
- **Two distribution presets:** Empirical Active Distribution (2026-07), based on Chess Rating HQ data with an approximate Daily mapping from ChessGoals; and the PRD v0.4 approximation (Section 4.2). Reported mode samples: Rapid 13,508, Blitz 9,361, Bullet 5,085.
- **Gameplay integration:** Player rating displays, post-game promotion/demotion indicators, and rating messages in chat.
- **Enhanced profiles:** Large 34px tier panel with percentile and eligible mode count, including localized profile URLs, profile tabs, and fallback placement.
- **Player previews and social lists:** Tier badges beside usernames in supported preview cards, leaderboards, friends lists, and leagues. League points and positions are unchanged.
- **Configurable visibility:** Independently control profile/preview and user-list badges, hover details, numerical ratings, chat ratings, provisional estimates, and Daily inclusion. Settings apply without a page reload.
- **Status indicators:** `…` (loading), `—` (request failed), `N/A` (account not found), `UNRANKED` / `PROV` (unranked or provisional), and `~` (estimated tier).
- **Performance:** Near-viewport lookup, up to five pending content-side requests, sequential background requests, caching, duplicate request prevention, and SPA navigation detection.
- **Accessibility:** PRD Section 15.2 dark colors (`#10131B`, `#191E29`), tier-specific colors, icons, symbols, and border styles.

## ARS 2.0 Eligibility

| Mode | Minimum Games | Recent Activity | Maximum RD |
|---|---:|---:|---:|
| Rapid | 20 | 90 days | 100 |
| Blitz | 30 | 90 days | 100 |
| Bullet | 30 | 90 days | 100 |
| Daily | 10 | 180 days | 100 |

Missing rating deviation (RD) is assigned a conservative fallback of 100, not zero. Eligible ratings are converted into percentiles and then Rapid-equivalent ratings (RER), before applying reliability weights:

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

| Rank Index | Tier | Minimum Percentile | Top Percentage | Empirical Rapid (2026-07) | PRD v0.4 Approximate Rapid |
|---:|---|---:|---:|---:|---:|
| 0 | 0+ | 99.9% | 0.1% | 2365+ | 2200+ (Approx.) |
| 1 | 0 | 99.5% | 0.5% | 2150+ | 2000+ (Approx.) |
| 2 | 0- | 99% | 1% | 2067+ | 1800+ |
| 3 | 1+ | 98% | 2% | 1914+ | 1667+ |
| 4 | 1 | 97% | 3% | 1809+ | 1560+ |
| 5 | 1- | 95% | 5% | 1648+ | 1400+ |
| 6 | 2+ | 92% | 8% | 1505+ | 1280+ |
| 7 | 2 | 90% | 10% | 1428+ | 1200+ |
| 8 | 2- | 85% | 15% | 1258+ | 1100+ |
| 9 | 3+ | 80% | 20% | 1141+ | 1000+ |
| 10 | 3 | 70% | 30% | 971+ | 867+ |
| 11 | 3- | 60% | 40% | 832+ | 743+ |
| 12 | 4+ | 50% | 50% | 714+ | 629+ |
| 13 | 4 | 40% | 60% | 599+ | 533+ |
| 14 | 4- | 30% | 70% | 495+ | 444+ |
| 15 | 5+ | 20% | 80% | 391+ | 320+ (Approx.) |
| 16 | 5 | 10% | 90% | 272+ | 200+ (Approx.) |
| 17 | 5- | 0% | 100% | No minimum | No minimum |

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
```

## Release History

### v1.0.1

- English localization for the extension UI, rating explanations, profile panels, hover cards, lookup results, and error messages.
- Improved profile detection for localized URLs, renamed username elements, and fallback rendering when the profile header is unavailable.
- Preserved ARS calculations, tier thresholds, social badges, and existing settings.

### v1.0.0 — Initial Public Release

- ARS 2.0, 18-tier rankings, both distribution presets, gameplay integration, profile panels, player previews, leaderboards, friends, leagues, and configurable settings.

## Known Limitations

- Ratings depend on public Chess.com statistics and reference rating distributions. Daily uses an approximate mapping.
- Authenticated Chess.com layouts have not been fully verified in a live browser. Local mock DOM tests are used; selector adjustments may be necessary.
- Chess Tiers does not modify official ratings, matchmaking, game results, or league standings.

## References

- [Chess.com Published Data API](https://www.chess.com/news/view/published-data-api)
- [Chess Rating HQ methodology](https://chessratinghq.com/methodology)
- [ChessGoals rating comparison](https://chessgoals.com/table-test/)
