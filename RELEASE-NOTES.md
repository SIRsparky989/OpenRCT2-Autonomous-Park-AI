# v0.41.2 Recovery — Scenario Intelligence & Learning

**Public development preview · 1 January 2027 · previous public release: v0.28.1**

## Taking a step back to move forward

This is a deliberately different release. During development after v0.28.1, the project gained considerable intelligence, but repeated rewrites of construction planning, 3D site selection, routing and scheduling also introduced serious regressions. We observed parks that stopped expanding for several in-game months, repeated searches without construction, excessive preference for building at ground level, land and paths that went unused, occasional unresponsive plugin controls, and noticeable lag on mobile. Fixing those problems by adding more complexity was not producing the park-building behavior we wanted.

Instead of releasing the latest development branch simply because it had a higher version number, we returned to the last known good construction foundation, **v0.36.0**. Recovery is a deliberate rollback and selective integration, not the sum of every feature tried in v0.37–v0.40.x. We restored the construction engines and retained the useful scenario-learning work, then added targeted scenario awareness and corrected the learning counters.

The result is a more promising foundation for further development. It is not a claim that the project is finished.

## What has changed since the previous public release

### A restored construction foundation

- Recovery v0.41.0 starts from the actual v0.36.0 code. The later experimental construction and scheduler rewrites are intentionally not included.
- The AI again considers available three-dimensional construction space, including above and below the **local** terrain surface, bridges, underground access and suitable gaps around or above existing attractions, subject to native clearance, ownership, support limits and accessibility.
- Real Pokey Park recovery tests demonstrated elevated construction, underground construction, building above existing rides and a wooden roller coaster. This is the behavior we wanted back, rather than forcing everything onto one height.
- The established v0.36 construction, site-selection, routing, native transaction, finance, pricing, ride telemetry and individual coaster-learning engines remain the main foundation. Land acquisition, construction rights, project access, research, guest demand and investment decisions remain connected to those engines.
- Track generation, prebuilt designs, adaptive design selection and measured ride quality remain available. Aggressive does not mean unlimited spending or bypassing the game's construction rules.

### Scenario Intelligence: observe, learn and apply

Scenario experience is now available directly in the main window via the **Scenario** button and two dropdowns. The AI can learn from its own completed or failed attempts and from a player building a park.

| AI mode | Behavior |
|---|---|
| Autonomous | Runs the enabled park-management and construction systems. |
| Player training | The player builds; the AI observes and learns while managing enabled services such as pricing, staff, research, finances and marketing. No autonomous construction, demolition, land buying, path building or structural ride repair. |
| Observe only | No automatic native game actions; observes the player when learning is enabled. |

| Scenario learning | Behavior |
|---|---|
| Off | No new scenario experience or advice from scenario history. |
| Learn only | Record the new attempt without applying earlier scenario advice. |
| Learn & apply | Record the run and apply compatible prior experience in Autonomous mode (default). |
| Apply only | Use existing eligible experience without recording a new attempt. |

The AI remembers the native outcome, objective, compatible scenario rules, timing, growth by category, open ride capacity, finances, guests, rating and verified land activity. Successes in the same scenario are preferred; relevant successes from comparable scenarios can contribute at lower confidence. If no compatible success exists, a previous failure can guide exploration of alternatives. Successful player demonstrations inform soft preferences for what to build and when to expand. The player demonstration is not treated as an autonomous result.

**It learns a strategy, not an exact park layout.** Scenario history does not store coordinates or recreate the player's park. The existing separate individual coaster-learning system can retain track information and measured results. Scenario learning does not teach a loop's geometry simply because a player succeeded with looped coasters.

A full benchmark starts in the first quarter of the first in-game month and continues until the native result. Reloading the same attempt does not create another benchmark. A detected mixed, late-started, cheated or changed-mode attempt stays visible but is excluded from advice when appropriate. Abandoned attempts are not classified as failures. Detection is best-effort, not an anti-cheat guarantee. Failed autonomous development runs from the problematic v0.40.x branch are retained as history but excluded as strategy evidence.

### Scenario awareness (v0.41.1)

Scenario objectives are visible in Scenario Intelligence and the live monitor: actual goal progress, deadline and remaining deficit, with forecasts where data permit.

- Timed visitor targets remain monitored after first reaching them, including possible drops in visitor numbers.
- Timed park-value goals use an estimated ageing/decline forecast and protective value target rather than assuming that reaching the target once is enough. Cash and company value are not substitutes for park value.
- Rating and visitor constraints, different qualifying coaster objects, excitement and length requirements, income targets, and loan/park-value combinations use available native scenario information.
- Height restrictions and guest-intensity preferences are observed; no scenario rule or native result is changed.
- The existing finance, construction, marketing and research systems receive scenario-aware preferences. The advice does not hard-code a layout, a mandatory coaster quota, or an arbitrary value floor shared by every scenario. The native objective is authoritative.
- Recognition is not the same as full automation: the objective to finish five specific original coasters is recognized, but automatically completing those particular unfinished tracks is not implemented. Unknown custom objective types have no dedicated strategy.

Research remains dynamic in all three play styles, rather than using a fixed order of ride categories. Missing food, drink and toilets continue to receive priority; subsequent priorities depend on demand, available objects, finances, variety and scenario goals.

### v0.41.2: reliable scenario learning and a leaner interface

An important learning bug was found during the player-training demonstration. Legacy land/rights counters could count the full selection area rather than the land actually acquired, producing enormous and misleading numbers.

- New acquisitions use valid native purchase receipts and unit prices, with range and integer checks. Unknown or invalid quantities remain unknown; they are not fabricated or interpreted as zero.
- Old run history is preserved, including successful player demonstration strategy. Unreliable historic purchase totals are excluded from quantitative expansion advice. Known historic purchase activity may still provide a small, phase-dependent exploration signal.
- The old ride-start counter is replaced for new attempts with net new open rides and shops across categories. This measures operating growth, not every construction action or unique lifetime ride.
- The Scenario window exposes whether eligible player demonstrations contribute to advice.
- The experimental **Memory** diagnostic is removed, including its generated instrumentation. Its approximate JavaScript-data estimates were not actual native RAM or reliable per-motor process measurements. It is not useful enough to keep. This does **not** remove scenario memory, track knowledge, or the Learning window.

## Real-game benchmark: Pokey Park

The native objective is a **park value of at least €100,000 at the end of October, year 2**. The project was tested in the actual game, including mobile play, not merely in a simulated test harness. The table deliberately includes failures, assisted training and the excluded result.

| Version / run | Mode | Native result | New open coasters | Park value at outcome | Guests | Rating |
|---|---|---|---:|---:|---:|---:|
| 0.41.0 | Autonomous, mixed | Won* | 2 | €109,839 | 1,058 | 910 |
| 0.41.1 | Autonomous | Failed | 1 | €66,045 | 776 | 717 |
| 0.41.1 | Player training | Won | 10 | €273,017 | 1,209 | 943 |
| 0.41.2 – run 1 | Autonomous | Won | 2 | €103,325 | 760 | 887 |
| 0.41.2 – run 2 | Autonomous | Won | 3 | €135,156 | 992 | 873 |

\* The first Recovery win included a manual ride removal and is deliberately excluded from learning advice. All five were aggressive-style runs; the player-training run had human construction and AI-assisted management. Values are the recorded native-outcome snapshots, not the later screenshots or company values.

**What happened:**

- The first Recovery test restored the desired spatial building behavior and passed Pokey Park, but a manual intervention disqualified it from clean learning evidence.
- The next clean autonomous run failed despite retaining more than €86,000 cash. Only one new open coaster was recorded and park value was €33,955 below the target. Having plenty of cash is not winning a park-value scenario.
- The player then demonstrated a different strategy in Player training: ten new open coasters, more extensive expansion and a €273,017 park value. This proves what a human-led run achieved, not that the AI autonomously builds ten coasters. The historical land selection counters were wrong; the saved park shows extensive genuine land acquisition, and v0.41.2 no longer treats those old totals as quantities.
- The first v0.41.2 autonomous run scraped through with €103,325 (only €3,325 above the target), two new open coasters and zero outstanding loan. Its second coaster arrived very late in October of year 2. Long planning and land/access problems were still present.
- The next v0.41.2 autonomous run used the same plugin build and recorded three new open coasters, all by September of year 1, 209 verified purchased land tiles and 23 construction-rights tiles. Its final park value was €135,156, cash €98,351.40, loan €0 and 992 guests. The value remained above the goal at all sampled monthly points after September of year 1, and its final value was approximately 31% higher than the preceding autonomous win.
- The latest Scenario Intelligence history shows three applicable wins (two autonomous, one player demonstration), one applicable failure, and one excluded mixed win. It explicitly reports **1 player demo applied**. The two clean v0.41.2 runs both won; no plugin code changed between them.

These are encouraging observations, **not scientific proof that learning caused the improvement**. The runs were not a controlled Learn & apply versus Off comparison; random game conditions, the starting measurement and independently accumulated track knowledge can vary. The two successful runs did not establish a general victory rate, and the player demonstration still far outperformed autonomous construction in park value and coaster count. A new installation does not include these private training records.

Bumbly Beach is currently being tested and has looked encouraging according to the tester. A completed Bumbly Beach result has not yet been verified.

## Known issues and open work

- **Construction cadence:** extensive native probing and planning may still delay actual building for months. A plan being considered does not mean a project will be completed. The better Pokey run still built no additional coaster in year 2.
- **3D access and expansion:** valid routes, entrances, exits, land and support/terrain requirements can still block projects; purchased land or constructed access may remain unused. Elevated and underground construction is demonstrated, not guaranteed for every candidate or map.
- **Coasters:** too few coasters, insufficient diversity, long searches, failed layouts and inconsistent rating/quality remain real issues. The AI can use suitable designs with inversions, but independently generating good loops and complex multi-inversion tracks consistently remains a major development goal. Some successful coasters are prebuilt designs, not original procedural creations.
- **Lifecycle and recovery:** testing, opening, crash recovery, improving low-quality rides and making safe track adjustments remain imperfect; the game can reject actions and native measurements may be unavailable.
- **Scenario forecasts:** native data availability and changing ride value/attendance limit prediction. The AI may invest too late or fail despite sufficient cash. No guarantee of maintaining the target, winning every scenario, or handling every custom goal.
- **Performance:** periodic lag and planning spikes, especially on Android/normal game speed, were observed during development. Returning to v0.36 does not establish a mobile performance guarantee. There is no reliable per-motor RAM profiler and no new native background thread.
- **Learning:** experience is local, heuristic and still limited. It is not a neural-network/LLM service. Legacy counters cannot be retroactively reconstructed, mixed-runs detection has limitations, and a fresh install starts without our private scenario history.
- **Validation:** public preview status remains appropriate. Not every scenario, coaster type, operating system, OpenRCT2 version, or hardware combination has been live-tested.

## Installation and learning

1. Download and extract the release ZIP. Copy **OpenRCT2-Autonomous-Park-AI.js** into your OpenRCT2 plugin directory. Remove the older runtime JS; never load two versions of this plugin together.
2. Before updating, back up your saved parks and the entire `plugin.store.json`. Keep your existing store to retain compatible knowledge; this ZIP contains no store or personal saves. Do not separately copy only portable track data and assume that scenario history was also transferred.
3. Restart/reload OpenRCT2 as needed. Open Autonomous Park AI in the Plugins menu.
4. Choose your existing AI style, AI mode and learning policy. Start a fresh scenario in Autonomous / Learn & apply if you want to test the learning system. For a human demonstration, start fresh in Player training / Learn & apply and let the run reach the native outcome.
5. Inspect **Scenario** for native results, compatible experience and applied player demonstrations. **Monitor** shows current decisions and failures; **Learning** and the individual Training Academy are separate from scenario learning.

Changing operating mode stops automation; wait until a native action or individual training session finishes, then press Start again. For a comparison, use Learn only to record a run without applying prior scenario memory (existing track learning is independent). Preserve saves and the store if reporting a regression. Resuming a park with an in-flight plan from a withdrawn development version is not a verified migration path.

Requires the OpenRCT2 scripting API version 34 or later; targeting the API 34 behavior used by this development build. Single-player only. No external plugin, Node.js installation or cloud AI service is required at runtime.

## Verification and release integrity

- 168 modular motors in the current development source.
- 313 standard mocked regression groups passed again for this release. The earlier development verification also included one optional private historical-data integration group (314 in that recorded run).
- Source isolation/ES5 audit passed. Compared with the preceding Recovery build, 163 source motor files were unchanged, five adapted and one removed. The checked runtime matches the generated bundle.
- The installation JavaScript in this ZIP is byte-for-byte identical to the already tested v0.41.2 Recovery runtime. No last-minute algorithm changes.
- SHA-256 (installation JS): `bf53302500ecb4db10ac59c9b00d52eb2f100487f4708bc37585ffaee1869be2`.
- Mocked tests do not replace real games, mobile profiling or controlled benchmarks.

The public ZIP contains one installable JS, the MIT license and release documentation. It does not contain test parks, private learning stores or development test data.

## Next steps

Preserve the recovered construction behavior first. Test scenario intelligence on additional maps; compare controlled learning-on/off trials; improve useful construction cadence, use of purchased districts, procedural coaster variety and quality (especially loops), and mobile performance without reintroducing the previous spatial regressions. Keep reporting failed runs as well as successful ones.

## Credits

Created by Sebastian Meijer (SIRsparky989). All original plugin code is MIT-licensed. Third-party track/game content retains its own rights. The full acknowledgements, original project references and reuse terms are included in the repository README and inside this release ZIP. Thank you to everyone who has tested the plugin, reported issues and shared game-mechanics knowledge.

Repository: https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI
