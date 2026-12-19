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
