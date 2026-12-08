# Chess Tiers

![Version](https://img.shields.io/badge/version-1.0.1-blue)
![Platform](https://img.shields.io/badge/platform-Chrome-green)
![Manifest](https://img.shields.io/badge/Manifest-V3-orange)
![Chess.com](https://img.shields.io/badge/Chess.com-Compatible-81b64c)

**A competitive tier-based ranking experience for Chess.com.**

Chess Tiers is a Chrome extension that replaces numerical chess ratings with a unified, competitive **18-tier ranking system**, powered by the **ARS 2.0 Adaptive Rating System** defined in `Chess_Tiers_PRD.md` (v0.4).

Instead of relying solely on individual game mode ratings, Chess Tiers evaluates player performance across multiple chess formats to provide a unified representation of competitive skill.

> This is an unofficial extension and is not affiliated with, endorsed by, or sponsored by Chess.com or FIDE.

## Features

### 18-Tier Ranking System

Chess Tiers introduces a percentile-based competitive ranking system consisting of 18 distinct tiers:

| Tier Group | Sub-tiers | Percentile Range |
|:---:|:---:|:---:|
| Tier 0 | 0+, 0, 0- | 99–100% |
| Tier 1 | 1+, 1, 1- | 95–99% |
| Tier 2 | 2+, 2, 2- | 85–95% |
| Tier 3 | 3+, 3, 3- | 60–85% |
| Tier 4 | 4+, 4, 4- | 30–60% |
| Tier 5 | 5+, 5, 5- | 0–30% |

Tier 0+ represents the top 0.1% of players, while Tier 5- represents the lowest ranking tier.

### ARS 2.0 — Adaptive Rating System

ARS 2.0 combines eligible ratings from four supported chess formats into a unified Chess Tiers Rating (CT Rating).

Supported game modes:

- Rapid
- Blitz
- Bullet
- Daily

Puzzles and chess variants are excluded from the calculation.

Rather than directly averaging ratings from different game modes, ARS 2.0 normalizes each rating according to its corresponding player rating distribution and converts it into a Rapid-equivalent rating.

This approach accounts for differences in rating distributions and rating reliability across game modes.

### Rating Eligibility

Only game modes that satisfy the following requirements contribute to the unified rating:

| Game Mode | Minimum Games | Recent Activity | Maximum RD |
|---|---:|---:|---:|
| Rapid | 20 | 90 days | 100 |
| Blitz | 30 | 90 days | 100 |
| Bullet | 30 | 90 days | 100 |
| Daily | 10 | 180 days | 100 |

If Rating Deviation (RD) is unavailable, a fallback value of 100 is used instead of assuming zero.

### Rating Calculation

Each eligible game mode is first converted into a percentile:

$$
p_i = F_i(R_i)
$$

The percentile is then mapped to its Rapid-equivalent rating:

$$
\mathrm{RER}_i = F_{\mathrm{rapid}}^{-1}(p_i)
$$

Each rating receives a reliability-based weight:

$$
w_i = \frac{1}{\mathrm{RD}_i^2 + 2500}
$$

The unified CT Rating is calculated using a weighted average:

$$
\mathrm{CT\ Rating} =
\frac{\sum_i \mathrm{RER}_i w_i}
{\sum_i w_i}
$$

Where:

- $R_i$ is the rating for game mode $i$.
- $F_i$ is the rating distribution function for game mode $i$.
- $p_i$ is the corresponding percentile.
- $\mathrm{RER}_i$ is the Rapid-equivalent rating.
- $\mathrm{RD}_i$ is the rating deviation.
- $w_i$ is the reliability weight.

### Rating Distribution Presets

Chess Tiers includes two configurable rating distribution presets.

#### Empirical Active Player Distribution (2026-07)

Based on active player rating distribution data reported by [Chess Rating HQ](https://chessratinghq.com/methodology) as of July 24, 2026.

The reported game mode sample sizes are:

- Rapid: 13,508
- Blitz: 9,361
- Bullet: 5,085

Daily ratings are mapped using an approximate conversion derived from [ChessGoals](https://chessgoals.com/table-test/).

#### PRD v0.4 Approximate Distribution

Uses the approximate Rapid rating thresholds defined in Section 4.2 of the original Chess Tiers PRD.

Users can switch between the two distribution presets through the extension settings.

### In-Game Tier Display

Numerical ratings are replaced with tier badges across supported gameplay interfaces, including:

- In-game player taglines.
- Opponent rating displays.
- Post-game result dialogs.
- Tier promotion and demotion indicators.
- Game-start and game-end rating messages in chat.

Tier changes are displayed directly after a game, providing a competitive progression experience without modifying Chess.com's underlying rating system.

### Enhanced Player Profiles

Player profiles feature a dedicated, prominent tier panel designed to make competitive rankings immediately recognizable.

The profile panel includes:

- Large 34px tier labels.
- Tier-specific colors and icons.
- ARS percentile information.
- Number of eligible game modes.
- Loading, provisional, unranked, and estimated rating states.

The extension supports localized profile URLs, including paths such as `/member/username` and `/ko/member/username`.

Fallback detection and rendering mechanisms are included to improve compatibility with different profile layouts.

### Player Preview Cards

Tier badges are displayed alongside usernames in player preview cards opened by hovering over or clicking a username.

This allows users to view another player's competitive tier without navigating away from their current page.

### Leaderboards, Friends, and Leagues

Chess Tiers displays compact tier badges next to usernames in supported social and competitive interfaces:

- Leaderboards
- Friends lists
- League rankings
- Dynamically loaded user lists

Existing league points, leaderboard positions, and ranking information remain unchanged.

### Rating Status Indicators

Chess Tiers distinguishes between different rating and data availability states.

| Indicator | Meaning |
|:---:|---|
| `0+` to `5-` | Assigned competitive tier |
| `~` | Estimated tier |
| `PROV` | Provisional rating |
| `UNRANKED` | No eligible rating |
| `…` | Loading player statistics |
| `—` | Data retrieval unavailable |

Estimated tiers may be displayed when available ratings do not meet all eligibility requirements.

### Configurable Settings

Users can customize the extension through its popup interface.

Available options include:

- ARS unified rating mode.
- Single-game-mode rating conversion.
- Rating distribution preset selection.
- Profile and player preview tier visibility.
- User list tier visibility.

In single-game-mode mode, the extension uses the specified game mode or defaults to Rapid.

Settings are applied dynamically without requiring a page reload.

### Performance Optimization

Chess Tiers is designed to minimize unnecessary requests and rendering overhead.

- Player statistics are retrieved through the Chess.com Published Data API.
- API responses are cached.
- Duplicate requests are avoided.
- User list requests are limited to players near the viewport.
- Up to five player requests are queued at a time.
- Existing background request scheduling is reused.
- Dynamically loaded elements and single-page application navigation are detected automatically.

### Visual Design and Accessibility

The extension follows the design system defined in Section 15.2 of the Chess Tiers PRD.

**Base colors**

- Primary background: `#10131B`
- Secondary background: `#191E29`

Each tier group has its own designated color.

Sub-tiers are distinguished not only by color but also through symbols, border styles, and icons, improving accessibility and visual recognition.

## 18-Tier Rating Thresholds

The following table lists the percentile requirements and corresponding Rapid rating thresholds for both distribution presets.

| Rank Index | Tier | Minimum Percentile | Top Percentage | Empirical Rapid (2026-07) | PRD v0.4 Rapid |
|---:|:---:|---:|---:|---:|---:|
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

These thresholds are distribution-based reference values and may not directly correspond to an individual player's unified ARS rating.

## Installation

### Manual Installation

Chess Tiers can be installed as an unpacked Chrome extension.

1. Download the extension ZIP archive or clone this repository.
2. Extract the archive to a folder of your choice.
3. Open Google Chrome.
4. Navigate to `chrome://extensions`.
5. Enable **Developer mode** in the upper-right corner.
6. Click **Load unpacked**.
7. Select the extension folder containing `manifest.json`.
8. Pin Chess Tiers to the browser toolbar.
9. Visit [Chess.com](https://www.chess.com).

The extension will automatically detect supported interface elements and display tier badges.

### Updating the Extension

1. Download the latest version.
2. Replace the existing extension files.
3. Navigate to `chrome://extensions`.
4. Click the reload button on the Chess Tiers extension card.
5. Refresh any open Chess.com tabs.

## Technical Overview

| Component | Technology |
|---|---|
| Extension architecture | Chrome Manifest V3 |
| Core implementation | JavaScript |
| User interface | HTML / CSS |
| Player statistics | Chess.com Published Data API |
| Rating system | ARS 2.0 |
| Ranking system | 18-tier percentile-based ranking |
| Dynamic interface detection | DOM observation |
| Automated testing | Node.js / Playwright |

## Running Tests

### ARS Calculation Tests

```bash
node tests/ars.test.mjs
```

### Browser Regression Tests

Optional browser-based tests require Python, Playwright, and Chromium.

```bash
python tests/social-browser.test.py
```

These tests validate rating calculations, interface rendering, dynamic element detection, and settings updates using local mock DOM environments.

## Known Limitations

- Tier calculations depend on publicly available Chess.com player statistics.
- Rating distribution presets are based on reference datasets and may not perfectly represent the current player population.
- Daily rating conversion uses an approximate distribution mapping.
- Newly created accounts and accounts with insufficient rating history may receive provisional, estimated, or unranked statuses.
- Chess.com interface updates may affect extension compatibility.
- Authenticated Chess.com interface structures have not been fully verified in a live browser environment. Some layouts may require additional selector adjustments.

Chess Tiers does not modify official Chess.com ratings, matchmaking, game results, or league standings.

## Release History

### v1.0.0 — Initial Public Release

The first public release of Chess Tiers includes:

- Complete 18-tier ranking system.
- ARS 2.0 unified rating calculation.
- Two configurable rating distribution presets.
- In-game tier replacement.
- Post-game promotion and demotion indicators.
- Enhanced player profile tier panels.
- Player preview card integration.
- Leaderboard, friends list, and league integration.
- Localized profile URL support.
- Dynamic interface detection.
- API caching and request optimization.
- Configurable display settings.
- ARS calculation and browser regression tests.

## References

- [Chess.com Published Data API](https://www.chess.com/news/view/published-data-api)
- [Chess Rating HQ — Methodology and Rating Distribution Data](https://chessratinghq.com/methodology)
- [ChessGoals — Rating Comparison Table](https://chessgoals.com/table-test/)

## Disclaimer

Chess Tiers is an independent, unofficial browser extension.

It is not affiliated with Chess.com or FIDE. All official ratings, player statistics, and game results remain the property and responsibility of their respective providers.

The Chess Tiers ranking system is intended to provide an alternative visualization of competitive chess ratings.
