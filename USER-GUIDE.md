# Autonomous Park AI — User Guide

Applies to **v0.20.18**. Built for single-player OpenRCT2 parks.

## 1. Quick start

1. Install the JavaScript file from the release ZIP in your OpenRCT2 plugin directory. Use only one version at a time.
2. Restart the game and open a backed-up park or a new sandbox.
3. Open **Autonomous Park AI** from the plugin menu.
4. Choose Conservative, Balanced or Aggressive.
5. Use **Modules** to choose what the plugin may do; use **Decisions / R&D** to select track sources and related settings.
6. Press **Analyse once** to inspect a preview, or **Start automation** to let it play.
7. Open **Live monitor** to watch its current decision and construction actions.

Closing a window does not stop automation. Use **Stop automation** instead. Opening another park stops the scheduler; start it again in the new park. Most setting changes stop the scheduler for safe reconfiguration. Restart after changing settings. An action already submitted to the game may finish, and a partially constructed ride can remain for inspection.

## 2. Menus and navigation

The main window pins Start/Stop, Analyse once, AI style, Modules, Decisions / R&D and Live monitor at the top. Use **Menu prev / Menu next** for Overview, Quick settings and Activity, including extra pages on smaller displays. Activity is scrollable.

- **Overview:** park statistics, loan, guests, rating, activity, ride-slot usage and update status.
- **Quick settings:** frequently used automation options and Analyse only.
- **Activity:** latest events, including building and recovery.
- **Modules:** individual controls for park AI, financial management and marketing. Navigate all pages with the bottom buttons.
- **Decisions / R&D:** detailed trace and construction/research settings. Use Settings / trace, menu paging and Text prev / Text next.
- **Live monitor:** current and previous analysis rounds, execution trace and last construction failure.

Close and reopen the windows after changing game UI scale or screen orientation. Where the engine supports it, list views can be scrolled; other views use pagination.

**Analyse only (no game changes)** is for ongoing previews rather than executing AI actions. **Analyse once** previews one decision; it does not stop an already running live scheduler. To avoid any ongoing automatic changes, stop live automation first.

## 3. Automation modules

Use the master switches to suspend a group without clearing the selected child options.

| Module | What it does |
| --- | --- |
| Autonomous park AI (master) | Enables the ordinary park management group. |
| Build attractions, shops & paths | Builds attractions, facilities, entrances, exits and connected paths; enables ordinary expansion. |
| Hire staff | Hires staff according to the park's needs and budget. |
| Research funding / priorities | Adjusts research funding and categories. |
| Park opening / closing | Controls park opening status when appropriate. |
| Test and review AI rides | Tests, evaluates and learns from rides constructed by the AI. |
| Repair / demolish failed AI rides | Permits repair or removal of failed AI-owned attractions. Requires review and ownership checks. |
| Clean up orphan AI paths | Removes eligible unused AI-built ride access paths, not arbitrary existing paths. |
| Terrain preparation | Allows terrain preparation for AI building, subject to style and scenario limits. |
| Buy land & construction rights | Allows carefully targeted expansion purchases for viable construction projects. Requires ordinary building. |
| Scenario objective priorities | Adjusts planning to supported scenario objectives, rating needs and visitor preferences. |
| Automatic marketing campaigns | Independently manages eligible advertisements. |
| Loan management (master) | Enables repayment and borrowing controls. |
| Automatic loan repayment | Makes eligible repayments according to profit, reserves and AI style. |
| Borrow for AI/ATM projects | Allows borrowing for a selected construction project, not speculative borrowing. |
| Dynamic ride ticket prices | Adjusts primary ride prices when allowed. |
| Dynamic shop / photo / toilet prices | Adjusts shop goods, photo and toilet prices separately from ride tickets. |
| Dynamic park entrance fee | Adjusts paid park admission when permitted. |
| Automatic ATM construction | Places researched cash machines based on demand. |

The ATM module can work with the main AI disabled; in that case it requires an existing adjacent path and does not create access paths or prepare land. Disable ATM as well if you want no construction. Pricing and marketing are separate from the finance master; switch off all unwanted functions.

## 4. AI styles and construction budgets

The budget figures below use ordinary in-game currency units before conversion. All time-based rules use game time.

| Policy | Conservative | Balanced | Aggressive |
| --- | ---: | ---: | ---: |
| Ride attempt allowance | 1 / 2 months | 2 / 2 months | 6 / month |
| Normal base operating reserve | 3,000 | 1,500 | 750 |
| Cash project share after reserve/R&D | 25% | 45% | 90% |
| Maximum normal research level | Minimum | Normal | Maximum |
| Normal monthly repayment target | 1,000 | 2,000 | Maximum affordable |
| Borrowing limit per project* | 2,000 | 10,000 | Remaining scenario credit |

*Actual construction borrowing is based on the shortfall and applicable reserves, not automatically the maximum.

Conservative prefers gradual, low-risk growth and does not perform automatic landscaping. Balanced aims for moderate expansion. Aggressive prefers major coasters and expands more actively, while still attending to essentials, scenario requirements and native restrictions.

Ride slots count construction attempts in a shared calendar ledger. Shops, staff and strategic path work do not use ride slots. Eligible removed AI rides return the slot from their original attempt period. Changing styles does not reset the ledger. A quota is a maximum, not a promise that the park will construct six attractions every month.

No-money parks bypass monetary budgeting but still obey construction quotas, geometry, research and scenario restrictions.

## 5. Loans, prices and cash machines

### Repayment and borrowing

Normal loan repayment may start in Year 1, but only after a **completed preceding month** records at least 1,000 net profit. The same profit gate applies in later years. Repayment retains at least 1,000 or the greater profile reserve, plus research funding. Conservative and Balanced have monthly targets; Aggressive aims to repay as much as affordable. A successful observed positive Add Money or Set Money cheat can allow immediate full repayment when sufficiently funded. The AI does not infer a cheat merely from a large balance and never uses cheats itself.

Borrowing is for an eligible selected AI/ATM construction project. It rounds the estimated shortfall upward in 1,000 steps while keeping at least 1,000 plus research funding after construction. For example, with 2,500 cash and a 3,000 project cost, a nominal 1,000 reserve requires at least 1,500 additional cash, rounded to 2,000 before any extra research allowance. The scenario's native maximum loan still applies. A failed financed project pauses further automatic borrowing that month. Unused loan funds remain as park cash; normally borrowing and repaying cannot both occur in the same game month.

### Dynamic prices

Ride pricing considers native ride value, popularity, waiting time, age and sampled visitor feedback. Lower demand may warrant a reduction; weather and lack of guest cash are also considered. Shop prices respond to goods and weather, including umbrella price increases during rain (target 8 / 15 / 20 by style). The normal native 20-unit ride/commodity price ceiling is respected. Admission pricing considers guest demand and applicable fees. No-money and scenario price restrictions are respected.

Pricing checks rotate across rides and stalls instead of inspecting everything at once. Do not run two automatic price managers for the same price categories: they may overwrite each other's changes.

### ATMs

Cash machines require researched objects, construction availability, affordability and a reachable site. Guest count, sampled pocket money and recent cash-related thoughts guide demand. Locations near cash-poor guests and away from existing open ATMs are preferred where possible. No-money parks do not need ATMs. The plugin does not give guests money directly.

## 6. Decisions / R&D and track sources

| Setting | Meaning |
| --- | --- |
| Track source: Mixed | Integrated and generated layouts (default). |
| Track source: Prebuilt only | Integrated designs without procedural fallback. |
| Track source: Adaptive | Supported adaptations of integrated layouts alongside procedural candidates. |
| Track source: Procedural only | Supported AI-generated layouts only. |
| Track scenery | Choose the desired scenery approach using the dropdown; native object and budget limits still apply. |
| Allow tracked rides | Enables tracked attractions. Turn off to restrict new attractions to non-tracked rides. |
| Automatic research funding & priorities | Lets the AI allocate research and choose relevant categories. |
| Automatic park open / close | Same park-opening control as in Modules. |
| Test and learn from own rides | Same ride-review module. |
| Repair / remove failed AI rides | Same repair/demolition module. |
| Remove unused AI paths | Same AI path-cleanup module. |
| Prepare terrain | Same terrain-preparation module. |
| Reset imported track retry holds | Clears temporary imported-layout retry exclusions. This does not make an invalid layout valid. |

The library includes 493 design candidates. It is embedded in the plugin; no phone-side track importer is necessary. It is not a guarantee of every installed or downloadable design. This release does not automatically enumerate arbitrary new personal TD files.

Research can select None, Minimum, Normal or Maximum (0/100/200/400 per game month before conversion). The AI considers available funds, newly researched items, style and scenario needs. When research is complete it can select no funding.

The catalog initially prioritises the first observed researched ride inventory. It seeks a first open attraction and available essential food, drink and toilets. Extra researched or cheat-unlocked types are admitted gradually. If the starting set is not viable, selected additions may be admitted earlier. If all inventions were enabled before the initial inventory was captured, the original set cannot reliably be reconstructed; bounded startup search still applies.

Track candidates are indexed in small batches as needed. Native research, available vehicle objects, the selected track source, budget, land and clearance may prevent a particular design from being chosen.

## 7. Construction, variety and park expansion

The AI uses native construction queries and builds track pieces, stations, paths, entrances and exits in steps. It can adjust eligible terrain and roll back failed ride projects. Imported or generated designs can still fail native placement or ride testing; the native game is the authority.

- Flat rides and ordinary tracked rides (including car rides, ghost trains, go-karts and transport rides) normally have one copy per native ride type. A second requires at least a ten-minute station wait on an existing open ride of that type. No automatic third copy is constructed. Different layouts or vehicles do not bypass this rule.
- Coasters and tracked water rides follow flexible diversity rules. Prefer suitable types with fewer copies. A third or further copy requires evidence of demand, open and (in money parks) profitable existing copies, and consideration of alternatives. In no-money parks the demand test relies on queue data. These are selection rules, not demolition rules.
- Aggressive aims for varied major coasters, with a preference for full circuits as launched coasters accumulate. Compact or launched layouts remain valid choices when suitable.

For growth, the AI first considers the entrance and known normal paths, then wider areas as required. If it has built itself into a corner, it can target a useful new district and plan a corridor in three dimensions. Paths may rise or descend, cross above obstacles as bridges or run underground. Terrain preparation can adjust eligible dry, owned, unoccupied tunnel portal tiles when necessary. Native geometry and edge checks are required; a route can be deferred rather than forcing an invalid connection. Verified connected progress is retained. The AI does not intentionally demolish existing attractions to force a route through.

Water expansion: owned water can be a destination, with elevated bridge/deck path corridors and connected shop, flat-ride and tracked-ride access sites where the game permits. A deck must be above the water, clear at its proposed elevation and legally owned. The AI checks smaller contiguous landings for facilities and compact rides. It does not drain the water. In Balanced/Aggressive, if terrain preparation is enabled and scenario rules allow it, known trees blocking a specific path may be removed through native verified actions; unidentified scenery and protected neighbouring geometry are not cleared. Cleared trees are not recreated if a subsequent path action fails.

The destination-first search can retain a checkpoint across decision rounds; a changed park, profile, construction purpose or an actual geometry change invalidates it. Monitor lines show land/water candidate counts and common rejection categories. A proposed deck is not proof of construction: native acceptance, path edges and completed ride access must still be verified.

When owned area becomes insufficient, land purchase planning evaluates actual candidate construction sites. It requires repeated real site failures and insufficient nearby buildable owned land, checks cash and reserve, and buys only needed eligible tiles. Construction rights are currently used for eligible elevated track; stations and paths require full land ownership. Underground rights purchases are not supported. No project loan is taken for land purchases; completed purchases are not sold back automatically if a subsequent action fails.

## 8. Scenario strategy and marketing

The scenario module interprets supported objective types, including guest count by a deadline, guest/rating objectives, park value, loan repayment, ride and food income and qualifying coaster objectives. It can change priorities for services, ratings, research and visitor growth. Low-intensity guest preferences can favour gentler ride designs even in Aggressive. It does not erase the normal coaster priority merely because the park is behind on visitors or has a rating warning.

Marketing weighs visitor flow, objective pace, park condition, affordability and eligible advertisements. It considers the native campaign types (park and ride advertisements, free/discounted entry, free rides and free food/drinks).
 
- Conservative: up to one tracked campaign at a time, usually two weeks.
- Balanced: up to two, usually four weeks.
- Aggressive: up to three, typically four to six weeks.
 
Campaigns can be shortened for budget, with a two-week minimum. The plugin does not borrow for ads. It respects no-money parks, prohibited marketing, closed parks and rating emergencies. It can prioritise ATM and pricing fixes when guest cash is a bigger problem than visitor arrival. Because the scripting API cannot directly read every active campaign, older saves with unknown recent campaign spending may need a waiting period.

Not every scenario is fully automated. In particular, completing five existing protected incomplete coasters is not automated; unknown ride lengths cannot be assumed to meet objective requirements. A successful scenario outcome is not guaranteed.

## 9. Testing, recovery and Live Monitor

Rides are tested and assessed using available native ratings and status. Failed or poor AI-owned projects can be repaired, retired or removed when those options are enabled. The AI accounts for actual layout and style, including scenario preferences. It does not demolish rides simply because a new diversity cap was introduced.

Live monitor controls:

- **Follow live / Freeze history:** follow the newest round or inspect a fixed historical round.
- **Older round / Newer round:** navigate recorded decisions.
- **Show execution / Show decisions:** switch between detailed native action trace and ranked reasons.
- **Previous / Next:** move between pages.
- **Last construction failure:** show the latest recorded failure, including originating ride or corridor and native error where available.

Common status lines:

| Status | Meaning |
| --- | --- |
| Searching sites / candidate ranking | Active bounded map or attraction planning. |
| Catalog FOUNDATION / EXPANDING | Initial park development versus staged admission of additional types. |
| Track index | Background geometry indexing backlog. |
| Building | Native project actions are in progress. |
| No valid site | The bounded attempt found no suitable location; other sites and expansion may be considered later. |
| Expansion deferred | A native query or connection check rejected part of a proposed corridor. |
| Edge mismatch | A predicted path connection did not verify; geometry details and retry outcome may be available. |
| Rating protection | The scenario manager is considering rating or objective needs. |
| No action | No currently eligible action won the decision. Inspect its reasons. |

Tunnel portal and bridge diagnostics include PORTAL QUERY/VERIFIED/RESTORED and EDGE DETAIL/RETRY/RECONNECTED when applicable. A route label is a proposed plan, not proof that its paths have been built. Look at executed actions and verified path tiles.

## 10. Recommended configurations

- **Full autonomous park:** enable desired park modules, loans, marketing, prices and ATM; choose your style and Mixed.
- **Autonomous park with manual pricing:** leave park AI enabled, turn off all three pricing switches.
- **Loan management only:** disable park AI, ATM and marketing, disable all pricing, and enable the desired loan options. Borrowing needs an eligible AI/ATM project; it does not finance player construction automatically.
- **Price manager only:** disable park AI, loan master, ATM and marketing. Enable any of the three pricing switches.
- **ATM helper only:** disable park AI, loan master, marketing and pricing. Enable ATM.
- **Preview only:** stop live automation, then use Analyse once or enable Analyse only and start.

## 11. Performance, updates and troubleshooting

Large parks and all-inventions saves can still take time to analyse. The staged catalog, locally focused site searches, cooperative work slices and bounded ranking are intended to improve mobile responsiveness without reducing construction quality or disabling safety checks. Native game calls and individual final checks can still pause the game. A fast phone does not guarantee uninterrupted frame rates.

The Overview update checker performs one logical advisory version comparison per loaded single-player park, preferring direct GitHub HTTPS if a compatible runtime provides fetch. Native OpenRCT2 uses the author's version-only Railway endpoint. It allows up to 12 seconds per attempt and one retry after 3.5 seconds for eligible transient failures. Statuses: **OUTDATED**, **UP-TO-DATE**, **AHEAD** (a build newer than the latest public release), and **unavailable**.

### Optional automatic update notifications

OpenRCT2's native scripting runtime restricts external socket connections. To opt in to update notifications, exit the game and back up your OpenRCT2 user directory's `config.ini` (on Android, normally `openrct2-user/config.ini`). In the existing `[plugin]` section, set:

```ini
[plugin]
allowed_hosts = "maglev.proxy.rlwy.net"
```

If `allowed_hosts` already contains entries, **append** `maglev.proxy.rlwy.net` to the comma-separated list (no spaces); do not remove your other settings or add a duplicate section. Restart OpenRCT2. Enter only the hostname, not a URL or port. This is a global OpenRCT2 plugin permission: all installed plugins can access that hostname, which may serve multiple Railway services. Only opt in if you trust your installed plugins. It is not required for park automation.

The checker uses an author-operated, read-only Railway endpoint to retrieve the latest public GitHub version. It retries once on eligible temporary failures. The native connection is plain HTTP and the response is **advisory only**; always verify and download releases from GitHub over HTTPS. Nothing is installed automatically, and no credentials are required. If the checker is unavailable, the AI continues to operate normally. Free-tier limits and cold starts can affect the endpoint's availability.

If the AI seems stuck:
1. Check that the scheduler is running, the game is unpaused and the relevant modules are enabled.
2. Ensure the entrance and available owned land can be reached. The plugin can bootstrap a usable path where the game allows it, but native access rules still apply.
3. Inspect the catalog phase and site-search status; allow time for bounded alternate attempts.
4. Check the scenario restrictions, track source, researched objects, financial reserve and calendar quota.
5. Open Last construction failure and Show execution to identify the actual native rejection.
6. Back up the park, then try changing track source or style if appropriate.

Include your version, device, scenario, settings and a reproducible save or monitor screenshot in a GitHub issue. The plugin remains experimental; the selected mock checks and developer gameplay confirmation are not proof that every layout, scenario or expansion route succeeds.

