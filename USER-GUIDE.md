# Autonomous Park AI — User Guide

**Applies to v0.20.3 (first public experimental release).**

Autonomous Park AI is designed to build and manage a single-player OpenRCT2 park while you watch. You decide which parts the AI is allowed to manage, how aggressively it invests, and whether it uses prebuilt or generated track layouts.

## Contents

- [1. Getting started](#1-getting-started)
- [2. Main control window](#2-main-control-window)
- [3. AI styles and budgets](#3-ai-styles-and-budgets)
- [4. AI decisions / R&D](#4-ai-decisions--rd)
- [5. Track sources and construction](#5-track-sources-and-construction)
- [6. Ride testing, learning and recovery](#6-ride-testing-learning-and-recovery)
- [7. AI Live Monitor](#7-ai-live-monitor)
- [8. Recommended setups](#8-recommended-setups)
- [9. Troubleshooting](#9-troubleshooting)
- [10. Current limitations and roadmap](#10-current-limitations-and-roadmap)

## 1. Getting started

1. Download the release ZIP and extract **OpenRCT2-Autonomous-Park-AI.js** into your OpenRCT2 plugin directory.
2. Restart OpenRCT2 and open a single-player park. The plugin declares scripting API 34 as its minimum.
3. Open **Autonomous Park AI** from the in-game plugin menu.
4. Choose an AI style. Start with **Balanced** if you are new to the plugin.
5. Press **Analyse once** to inspect what the AI would do before letting it change the park.
6. Review the options under **AI decisions / R&D**.
7. Make sure **Analyse only (no game changes)** is unchecked, then press **Start AI**. Open **AI live monitor** to watch the decisions and actions.

Use a backed-up park or a new sandbox while experimenting. An existing normal footpath on owned land gives the AI a starting point for expansion and connecting attractions. The integrated library contains 493 candidate designs; you do not need to import tracks separately.

**Closing a plugin window does not stop the AI.** To stop it, use **Stop AI** in the main window. The AI does not execute its normal work while the game is paused. Loading a different park stops the AI automatically; start it again when ready.

Changing a main setting or track source while the AI is running normally stops the AI. Restart it after making changes. The test/recovery, path cleanup and terrain checkboxes can also be toggled directly; for predictable results, stop before changing any settings. Interrupting a build may leave a partially constructed ride for inspection instead of automatically undoing it.

## 2. Main control window

### Controls

| Control | Default | What it does |
| --- | --- | --- |
| **Start AI / Stop AI** | Stopped | Starts or stops automatic decision-making and execution. |
| **Analyse once** | Button | Performs one preview round and reports the action it would choose. It does not execute that round's action. If live AI is already running, it does not stop the normal automation. |
| **Analyse only (no game changes)** | Off | Allows repeated analysis without executing AI game actions. Useful for comparing proposed decisions and settings. |
| **Automatic staffing** | On | Hires mechanics, handymen and security guards when the park needs them. It does not fire staff, hire entertainers or configure patrol areas. |
| **Automatic loan repayment** | On | Repays existing debt according to the selected AI style and available cash. In this version it may repay in Year 1. |
| **Automatic rides, shops & paths** | On | Enables new construction, connected paths and planned expansion or terrain preparation. Disabling it does not disable separate staff, finance, research or existing-ride recovery features. |
| **AI style** | Balanced | Changes the analysis interval, construction budget, ride limits and preferences, research funding and repayment policy. |
| **AI decisions / R&D** | Button | Opens detailed decisions, research and construction settings. |
| **AI live monitor** | Button | Opens a separate viewer for recent decisions, actions and failures. |

### Status and statistics

| Display | Meaning |
| --- | --- |
| RUNNING / STOPPED | Whether automatic decision-making is active. |
| LIVE / ANALYSE ONLY | Whether the AI may execute actions or is restricted to previews. |
| BUSY | A search, construction transaction or another action is in progress. This is not itself an error. |
| Guests / Rating | Last analysed guest count and park rating (out of 999 in the plugin display). |
| Cash / Loan | Current money and debt from the last analysis. No-money parks are identified separately. |
| Rides / Shops / Litter | Open and total rides, shops/facilities, and litter count. |
| Staff H / M / S / E | Handymen, mechanics, security guards and entertainers already present. |
| Cycles / Actions | Analysis rounds versus successfully executed game actions; a single construction project can contain many actions. |
| Ride slots used | Usage of the current in-game calendar construction allowance and time until reset. |
| Decision / Recent activity | Current plan, result or recovery status and the latest log entries. Long messages can be inspected in the monitor. |

### How staffing is calculated

- Mechanics: approximately one per five open rides (rounded up).
- Handymen: at least one in an active open park, then the greater of one per 150 guests or one per 20 litter items.
- Security: begins at 250 guests, with a target of approximately one per 350 guests.
- Each hiring target is capped at 20 staff of that type. Cash, park opening status and native action validation may prevent hiring.

## 3. AI styles and budgets

| Setting | Conservative | Balanced | Aggressive |
| --- | ---: | ---: | ---: |
| Normal analysis interval (game ticks) | 800 | 400 | 160 |
| Construction allowance | 1 ride / 2 months | 2 rides / 2 months | 6 rides / month |
| Cash reserve | 3,000 | 1,500 | 750 |
| Share of cash available for a project, after reserve and R&D | 25% | 45% | 90% |
| Maximum normal research funding | Minimum | Normal | Maximum |
| Loan repayment | Up to 1,000 every 3 months | Up to 1,000 every 2 months | Full remaining balance if affordable |
| Coaster excitement/intensity improvement target | 4.50 / 3.00 | 5.50 / 4.50 | 7.00 / 6.00 |

Amounts are in ordinary in-game currency units before any currency conversion. Intervals and limits use **in-game time**, not real-world minutes or months. Construction and recovery can span multiple ticks, so the intervals are not guarantees of a new ride.

### Conservative

Prioritises protecting cash, gradual construction and gentler development. It does not perform automatic landscaping, even with the preparation option enabled.

### Balanced

A middle ground between expansion and financial restraint. It is the default profile and a useful starting point for normal scenarios.

### Aggressive

Favours expansion and prioritises roller coasters, followed by thrill, water and gentle rides, while still considering essential facilities and recovery. When a supported, researched and affordable coaster is available, the AI attempts to preserve construction capacity for coasters instead of filling all six slots with flat rides. An unavailable coaster, lack of space or a cooldown may still delay construction.

### How the restrictions work

- The project cap is a percentage of available cash **after** the profile reserve and the applicable research funding allowance have been deducted. It is a cap for a project, not a promise to spend that amount.
- Actual construction costs are checked against the native game before actions execute. Terrain, paths and other project components also cost money.
- Research spending may be reduced below its profile maximum when cash is limited.
- The ride quota is a calendar-based construction-attempt ledger, not the number of open rides. Shops, path work and staff hiring are separate. A safely removed AI ride can return its original attempt slot; removing an old ride does not grant an unrelated current-month slot. Changing profiles does not clear recorded attempts.
- A no-money park bypasses the financial construction cap, not the ride quota, geometry checks or scenario restrictions.
- Loan repayment requires enough remaining cash to preserve the profile reserve plus R&D. The first eligible repayment need not wait for a full interval after installation; later repayments follow the interval. Aggressive does **not** make a smaller partial repayment if it cannot repay the entire balance.
- Automatic borrowing and a Year 2 repayment start are not implemented yet in v0.20.3.

## 4. AI decisions / R&D

Open this window from the main panel. It shows the current project cap, funding target and selected decision. The pages underneath explain candidate scores, blocked actions and reasons for the chosen plan.

| Control | Default | What it does |
| --- | --- | --- |
| **Automatic research funding & priorities** | On | Adjusts normal in-game research funding and category priorities. It does not instantly unlock attractions. When off, the window may still show recommendations, but the AI does not apply them. |
| **Automatic park open / close** | On | Opens a closed park when at least one ride and one shop/facility are open. Closes an open park only when it has no open rides and no guests, to prepare attractions. |
| **Track scenery** | AI decides | Controls optional AI-added scenery for tracked rides; see below. |
| **Allow tracked rides** | On | Permits coasters and other supported tracked attractions. Turning it off leaves flats, shops and essential path construction available. |
| **Test and learn from own rides** | On | Starts AI-built tracked rides in testing, checks measured results and learns from failures and performance. Advanced track construction depends on this option; turning it off can make fewer coaster types eligible. |
| **Repair / remove failed AI rides** | On | Allows later automatic repair, retirement and demolition of failed or unsuitable registered AI-built rides, subject to ownership, occupancy and native checks. Immediate rollback of a newly failed construction is a separate process and can still occur with this option off. |
| **Remove unused AI paths** | On | Cleans up unused paths and queues created and registered by the AI, immediately after a failed build where safe or later in maintenance. It does not indiscriminately remove existing park paths. |
| **Prepare land / remove trees** | On | Allows the AI to prepare suitable owned land, clear eligible trees or adjust heights for a planned project, when the profile and scenario permit it. It is not a land-purchase function. |
| **Track source** | Mixed | Selects which types of track layout the AI may use. All four modes are explained in section 5. |
| **Analyse once** | Button | Performs a single preview round, just like the main-window button. |
| **Previous / Next** | Buttons | Browse pages of decision and research details. |
| **Reset imported track retry holds** | Button | Clears the per-layout and per-site retry holds for imported designs. Stops the running AI and clears the active expansion plan. Does not erase learned ratings, remove rides, reset the quota or unlock unresearched attractions. Restart the AI afterwards. |

### Research funding and priorities

The AI chooses between None, Minimum, Normal and Maximum (0 / 100 / 200 / 400 in-game currency units per month before conversion). It considers the remaining research items, current funding, available cash, supported ride types, existing variety in the park and the AI style. In money parks the funding choice is reduced if the monthly funding would exceed 12% of cash remaining after the profile's reserve. In no-money parks, maximum funding can be selected while research remains. Once research completes, automatic research targets no funding.

The AI can prioritise transport, gentle rides, roller coasters, thrill rides, water rides, shops or scenery. Aggressive gives increased preference to coaster, thrill and water research. Changing priorities does not instantly complete or cancel the research item already in progress.

### Track scenery

| Mode | Behaviour |
| --- | --- |
| **AI decides** | Adds optional supported scenery where planned and where the estimated project budget allows. |
| **Without** | Skips optional AI-added scenery. |
| **Prefer with** | Tries optional scenery where supported and feasible, still subject to the budget and safe placement rules. |

Scenery is currently limited to small supported decorations on suitable planned positions. The plugin does not reproduce every decoration from the original saved track designs, and not every layout has planned scenery positions.

## 5. Track sources and construction

| Track source | What is permitted |
| --- | --- |
| **Mixed** | Both integrated prebuilt layouts and supported AI-generated layouts. The AI compares candidates. |
| **Prebuilt only** | Only layouts from the integrated design library for tracked rides. No procedural fallback if none is eligible. |
| **Adaptive** | Existing layouts, supported adaptations of imported layouts and procedural designs. Adaptation is only available for certain compatible layouts. |
| **Procedural only** | Supported AI-generated tracked layouts without using the integrated prebuilt candidates. Import-only ride types may be unavailable. |

These modes apply to **tracked rides**. They do not prevent shops, stalls, flat rides or other essential construction.

### Why isn't every design available immediately?

The 493 designs are candidates, not 493 guaranteed buildable rides. The corresponding ride type must be researched, a compatible ride/vehicle object must be available, and the engine must support the geometry, operating mode, station and access requirements. Design indexing may run in small batches in the background.

The AI evaluates possible footprints and height layers, budget, distances from existing attractions, paths and room for further expansion. It uses OpenRCT2's native placement queries and actions. A build can still be rejected halfway through, and the AI may try another layout or site later.

### Paths and queues

The planner attempts to connect rides to existing normal paths, avoids creating unnecessary parallel paths and new 2×2 path squares, and tries to leave room for future growth.

Queue length is a target, not a fixed size. A tracked ride starts with a target of three tiles, thrill flats with two and other flats with one. Demand adds a tile per 180 guests and Aggressive adds one more. The targets are capped at eight for tracked rides and six for flats; actual queues depend on the site and access. Secondary stations are supported where their access can be planned; stations at different elevations may still be rejected.

### Terrain and failed placement

If a native placement reports that land must be raised or lowered, the AI may adjust safe terrain and retry rather than immediately deleting the project. Tunnel/surface transitions are also considered. The AI cannot override scenario landscaping restrictions and will not deliberately bypass the native collision or ownership rules.

For an unsuccessful new build, the AI can remove the ride it just created when it is safe, attempt to restore the project's modified land, and remove verified unused AI paths. Native rejections, occupied areas or changed terrain can prevent complete rollback. A manually interrupted build may be retained for inspection.

Failed native placements can put an individual imported design on a retry hold of one, two, four or up to eight in-game months. A failing site is held separately for at least four months in the repeated placement-failure case; site-validation errors can also block just the location. Other layouts remain eligible. The reset button is useful after a site has materially changed.

## 6. Ride testing, learning and recovery

With self-review enabled, newly built tracked rides normally enter **Testing**. The AI observes the actual OpenRCT2 results, including excitement, intensity, nausea, available G-force and speed measurements and vehicle progress. A successfully tested ride with acceptable measured ratings and valid access can be opened automatically.

### Rating policy

- **Hard ceiling:** excitement, intensity and nausea must each be no higher than 13.00. Exactly 13.00 is allowed by this ceiling.
- Very weak coasters (excitement below 2.00 or intensity below 1.50, unless already classified as demanding) are treated as quality failures.
- The style-specific targets in section 3 are improvement goals, **not absolute minimum ratings for opening a tested ride**. Water rides use 3.50 excitement / 1.50 intensity as improvement targets.
- Intensity above 9.00 or nausea above 6.50 triggers the demanding-ride classification. A ride can still open below the hard ceiling; the AI observes actual demand before deciding whether a calmer replacement is needed.
- Reviews of operating rides use demand, profit and downtime as well as ratings. After sufficient operating time and guests, repeated poor observations can lead to replacement or retirement.

The AI records measured results and design failures per park, favouring more promising options and avoiding recently failed or overly similar designs. This is rule-based feedback, not an external language model or a guarantee of continual improvement. Eligible hard-rating failures may first receive a limited, geometry-preserving brake repair and retest. Other failures may be retired and removed when safe.

### Test watchdog

The AI monitors native speed/circuit warnings, crashes, prolonged stalls, lack of progress and missing ratings. While ratings are absent, it samples vehicles approximately every 80 game ticks. Relevant thresholds include 1,200 ticks for a stationary train on track, 2,000 for insufficient progress on a closed layout, 4,800 for missing vehicle data, and 12,000 for a long test without valid ratings. These are condition-dependent checks, not guaranteed maximum construction or test times.

### Protection of existing assets

The AI records its own rides and paths in park storage. Unknown or materially changed rides are protected from automatic demolition; registered rides must still match ownership and geometry and be empty before a destructive maintenance action is attempted. Shared path connections, live queues, overlapping objects and nearby guests or staff can defer orphan path cleanup.

The monitor may report a protected problem, for example an unregistered coaster with extreme ratings. This does not mean the AI has permission to remove it. If storage is unavailable or a repair is interrupted, some assets may require manual inspection. Keep backups.

## 7. AI Live Monitor

The monitor is an observer. Opening it does not change construction priorities, and freezing its history does not pause the game or the AI.

| Control | What it does |
| --- | --- |
| **Older round / Newer round** | Move through retained analysis/action rounds. This switches the view to history. |
| **Freeze history / Follow live** | Keep the current round visible, or follow the newest round again. The AI continues running independently. |
| **Show execution / Show decisions** | Toggle between the reasoning/candidate list and the sequence of actual game actions. From a failure report, this also returns to an ordinary view. |
| **Analyse once** | Request one preview round, if the AI is not already busy. |
| **Previous / Next** | Browse pages within the selected round and view mode. |
| **Last construction failure** | Jump to the newest retained construction failure. Shows the failed stage/action, chosen design and available diagnostic details. If no failure was recorded, no report is available. |

The monitor retains up to 40 recent rounds, with up to 400 execution events per round. History resets on map changes and is not a permanent exported log.

### Reading a decision

| Message | Meaning |
| --- | --- |
| CHOSEN / SELECTED | The plan selected for the round. |
| NOT SELECTED | A considered action that lost to another candidate. The score is a relative priority, not an estimated profit. |
| QUERY / QUOTE | A native action is being checked and its cost or rejection is being reported. |
| EXECUTE / OK | The action is requested and then verified or accepted. One successful piece does not guarantee completion of the whole ride. |
| VALIDATION FAILED / FAILED | A safety check or native action rejected the project. |
| TERRAIN VERIFIED / TERRAIN RESTORED | A successful terrain change or rollback was verified. |
| DESIGN RETRY / SITE RETRY | The AI is delaying another attempt of a failed layout or site. |
| PATH CLEANUP / DEFERRED | Unused AI paths were removed or left protected for later. |
| LEARN / QUALITY / TEST FAILURE | Measured results, an unacceptable rating or a test problem informed the recovery/learning process. |
| No valid site / No action | No eligible action was found in the current bounded analysis. The next round may consider different sites or designs. |

For a construction bug, select **Last construction failure**, note the design and complete message, then inspect **Show execution** and the last few pages of that round.

## 8. Recommended setups

| Goal | Suggested settings |
| --- | --- |
| Watch a park grow slowly | Conservative, Mixed, all normal management features enabled. |
| Try a normal autonomous scenario | Balanced, Mixed, self-review and recovery enabled. |
| Build a coaster-heavy park | Aggressive, Mixed or Prebuilt only, tracked rides enabled, self-review enabled, terrain preparation enabled if appropriate. |
| Observe the integrated library | Prebuilt only, Allow tracked rides and Test and learn enabled. |
| Watch the AI invent layouts | Procedural only, Allow tracked rides and Test and learn enabled. |
| Inspect decisions without changing the map | Stop live AI, enable Analyse only and use Analyse once or Start AI for repeated previews. |
| Keep more cash during the first year | Disable Automatic loan repayment manually, then re-enable it when ready. |

## 9. Troubleshooting

| Symptom | What to check |
| --- | --- |
| Nothing happens | Check that the park is single-player, the game is unpaused and the AI says RUNNING / LIVE. Check that the desired automation is enabled and look at the current decision. |
| Only flat rides, no coasters | Check Allow tracked rides, self-review, Track source, researched coaster availability, budget, ride quota, indexing progress and design/site retry holds. Prebuilt only does not fall back to generated tracks. |
| No valid site despite empty land | Empty land is not always buildable: ownership, paths, slopes, clearances, station access and the shape of the complete layout matter. Check the site scan; consider providing a normal path to an available area. |
| Raise or lower land / partly above and below ground | Native terrain rejection. Balanced or Aggressive can attempt safe recovery if terrain preparation is enabled. Some locations still cannot be used. |
| site changed / ridesetstatus rejected | The final track, station or path validation failed. In v0.20.3 station recognition for wrapped station sequences was improved; use the full failure report if another layout is rejected. |
| Ride stays in testing | Wait for native ratings and consult the test watchdog / pending recovery lines. If the ride is protected or changed manually, inspect it yourself. |
| A removed ride leaves paths | Make sure Remove unused AI paths is enabled. Some paths are shared, occupied or no longer recognised and are intentionally protected; the monitor explains deferrals. |
| Stutters or freezes while planning/building | Site scanning and track indexing are batched, but large/complex parks and devices can still experience pauses. Try Balanced or Conservative, enable analyse-only for diagnosis or stop the AI. Include device and park size in a report. |
| Cash disappears early | Review loan repayments, construction and R&D. Switch to a more conservative profile or turn loan repayment off temporarily. There is no automatic first-year repayment delay in this version. |

For a bug report, include the plugin and OpenRCT2 versions, device/platform, AI style, track source, exact design and the monitor's complete failure or execution report. A screenshot is particularly useful. Use the repository's [Issues page](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/issues) to report it.

## 10. Current limitations and roadmap

This is an experimental release, not a finished park-playing engine. Native placement, testing and terrain restrictions apply at all times. Some special ride types, mazes, nonstandard stations, independently elevated stations, original scenery and complete source vehicle/colour settings are not fully supported. The integrated design library does not guarantee compatibility of every design. Performance and reliable native construction on all platforms remain development goals.

Future development is planned to include:

- Loan repayment only from Year 2 onwards.
- Strategic automatic borrowing.
- Automatic purchases of park land and construction rights.
- Further construction reliability, terrain recovery, ride variety and performance improvements.

These roadmap features are **not included in v0.20.3**.

[Back to the README](README.md)
