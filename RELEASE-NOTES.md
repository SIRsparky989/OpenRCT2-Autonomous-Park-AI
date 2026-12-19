# v0.20.18 — Water Expansion & Automatic Update Notifications

An experimental public update based on v0.20.17, with redesigned land/water expansion and the first gameplay-confirmed native update notification connection.

## Changes and fixes

- **Water expansion:** buildable, owned water is considered for elevated paths, shop and flat-ride envelopes and tracked-ride access. Entrances, exits and path edges still need native validation.
- **Diamond Hills expansion:** destination-first corridors search for useful dry, raised and owned water-deck landings, including smaller contiguous districts and missing FOUNDATION facilities. Nearby owned water is considered before purchases.
- **Resumable growth search:** preserve bounded corridor checkpoints across decision rounds and revalidate the root, route, landings, permissions and budget; separately bound and rotate fallback searches.
- **Tree clearance:** prepare eligible, positively identified dry owned tree tiles only when terrain work is enabled and scenario rules permit, with native clearance queries, protection checks, verification and budgeting. Removed trees are not recreated if a subsequent path action fails.
- **Live monitor:** show land and water targets, root/candidate counts, rejection reasons and deferred checkpoint status.
- **Update notifications:** a version-only Railway gateway reads the latest public GitHub release. Native OpenRCT2 uses a small HTTP/1.0 request; compatible runtimes prefer direct GitHub HTTPS. A bounded retry handles eligible temporary errors or cold starts. Notifications do not install updates or transmit credentials.

## Optional update notification setup

OpenRCT2's native scripting runtime restricts external socket connections. To opt in to update notifications, exit the game and back up your OpenRCT2 user directory's `config.ini` (on Android, normally `openrct2-user/config.ini`). In the existing `[plugin]` section, set:

```ini
[plugin]
allowed_hosts = "maglev.proxy.rlwy.net"
```

If `allowed_hosts` already contains entries, **append** `maglev.proxy.rlwy.net` to the comma-separated list (no spaces); do not remove your other settings or add a duplicate section. Restart OpenRCT2. Enter only the hostname, not a URL or port. This is a global OpenRCT2 plugin permission: all installed plugins can access that hostname, which may serve multiple Railway services. Only opt in if you trust your installed plugins. It is not required for park automation.

The checker uses an author-operated, read-only Railway endpoint to retrieve the latest public GitHub version. It retries once on eligible temporary failures. The native connection is plain HTTP and the response is **advisory only**; always verify and download releases from GitHub over HTTPS. Nothing is installed automatically, and no credentials are required. If the checker is unavailable, the AI continues to operate normally. Free-tier limits and cold starts can affect the endpoint's availability.

## Installation

Stop automation, make a backup of your saved park, extract the JavaScript file from the release ZIP into your OpenRCT2 plugin directory, replace the previous file and restart the game. Do not keep multiple versions. See the [User Guide](USER-GUIDE.md) for all settings.

## Verification and limitations

- The released JavaScript is byte-identical to the v0.20.18 Railway test build used in an Android OpenRCT2 park. The initial network failure was resolved by granting the exact hostname in the native configuration; the screenshot confirmed **AHEAD (public v0.20.17)** and ongoing AI activity.
- JavaScript syntax checked; 30 isolated update-checker tests and one local socket integration check passed. The preceding v0.20.18 expansion build passed 28 selected mock checks. No full native Diamond Hills water-construction run is documented yet.
- Supports, ride-specific rules, ownership, clearance, budget and native actions remain authoritative. Water is not drained or filled by this change; unowned land/water can remain inaccessible.
- The 493 embedded design candidates, existing credits, and previous release history are retained. The gateway is optional; the AI does not depend on it for gameplay.

---

# v0.20.17 — Autonomous Growth & Smart Park Management

A major cumulative update since v0.20.3, the first public experimental release.

## Highlights

### Autonomous management, your way
- Select individual automation modules, or run the entire park autonomously.
- Standalone loan, pricing and cash machine management remains possible with the main park AI disabled.
- Profit-based repayment can begin in Year 1 if the preceding completed month's net result is at least 1,000. Conservative targets 1,000/month, Balanced 2,000/month, and Aggressive repays as much as safely affordable. Observed money cheats can allow immediate full repayment when sufficiently funded.
- Project-based borrowing respects the scenario loan ceiling and retains a cash and research reserve.
- Dynamic ride, shop and admission pricing; weather-aware umbrella pricing; demand-based ATM construction.
- Automatic advertising and targeted land/construction-right purchases when suitable and affordable.

### Smarter, more varied attractions
- Preserve meaningful coaster opportunities in Aggressive mode, even when scenario priorities are active.
- Prefer distinct coaster types and full-circuit layouts rather than overusing launched rides. Additional coasters of the same type can remain eligible when performance and demand justify them.
- Flat rides and ordinary tracked rides (including car rides, ghost trains and transport rides) normally have one copy per native ride type; a second requires an existing open ride with a queue of at least ten minutes. Existing rides are not removed solely for exceeding the limit. Coasters and water rides retain their separate flexible diversity rules.

### Real park expansion
- Search locally around entrances and connected paths before broader exploration.
- Bootstrap access in an empty park when permitted; target useful buildable districts rather than laying random paths.
- Plan connected routes with slopes, bridges and tunnels, including carefully bounded tunnel portal terrain preparation.
- Verify native path links using fresh tile data; retain connected progress if a route is interrupted, and retry alternate geometry.
- Improve diagnostics for terrain errors, path connection failures and deferred expansion.

### Scenario goals
- Adapt to visitor targets, deadlines, rating requirements, guest intensity preferences and other supported objectives.
- Prioritise appropriate campaigns, services and recovery when the scenario needs them without unnecessarily restricting coaster construction.
- Respect native restrictions, including no-money parks, advertising restrictions and landscape rules. Scenario completion is not guaranteed.

### Performance and mobile UI
- Start with a small scenario inventory, progressively admit additional researched/cheat-unlocked rides, and index the track library on demand.
- Cooperatively slice expensive site searches and candidate ranking; bound long searches and preserve progress between work slices.
- Compact, paged settings and scrollable activity/decision views on supported devices.
- One advisory update check per park load where supported. Runtimes without HTTPS support show an unavailable status rather than a false result.

## Bug fixes and community feedback

- Addressed the reproduced empty-sandbox startup problem reported by @flamerunner801-tech in [issue #1](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/issues/1). A valid entrance and a legal inward path are still required; confirmation on the reporter's original save is pending.
- Reduced excessive scanning and repeated planning work, including All Inventions startup delays and mobile freezes.
- Improved recovery from expansion interruptions, native tunnel clearance errors and bridge edge mismatches caused by stale path data.
- Improved mobile access to menus and settings, ordinary ride duplication controls, major coaster selection and scenario priority balance.

Thanks to everyone who reports bugs, provides saves and tests new builds.

## Compatibility and installation

Replace the existing **OpenRCT2-Autonomous-Park-AI.js** with the file in this ZIP. Stop automation and back up your saved park before updating. Restart OpenRCT2 after replacement.

The release retains all 493 integrated design candidates and the existing four track-source choices. Requires scripting API 34 or later; single-player use.

See USER-GUIDE.md for settings, troubleshooting and known limitations.

## Verification and release status

- JavaScript syntax checked; plugin code is identical to the developer-tested v0.20.17 build.
- 155 selected JavaScript mock regression checks passed following correction of the legacy TrackIterator test fixture. This does not imply full native game coverage.
- The developer confirmed the latest fix in Android gameplay.

This remains an experimental release under active development. Regular improvements are planned; bug reports and feedback are welcome.
