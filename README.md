# 🎢 Autonomous Park AI for OpenRCT2

**Want to play RollerCoaster Tycoon without actually playing it? Curious to see how a fully autonomous theme park would develop on its own?**

Sit back, relax, and watch the AI take control. Come and see for yourself!

Autonomous Park AI is an experimental single-player OpenRCT2 plugin that builds, manages and develops your park. Watch it make decisions, invest in new attractions, build roller coasters piece by piece and discover how differently a park can grow without your help.

The plugin combines **493 integrated track design candidates**, procedural coaster generation, persistent learning and three AI playstyles. It can manage an entire park or act as a standalone finance, pricing or ATM helper. You can also build your own coasters and let the AI learn from your designs.

**Latest release (Public Preview): [v0.28.1 — Attraction First, Spatial Intelligence & Coaster Evolution](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/tag/v0.28.1)**

[**Download the public preview installation ZIP**](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/download/v0.28.1/OpenRCT2-Autonomous-Park-AI-v0.28.1-Public-Release.zip)

Previous public release: [v0.22.12](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/tag/v0.22.12).

> **Experimental preview:** this build has substantial new functionality but known regressions in coaster quality, continuous growth and renovation. Read the [release notes](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/tag/v0.28.1) and back up your park and learning data before updating.

> New to the plugin? Start with [installation](#installation) and [training your own AI](#train-your-own-coaster-ai). The [User Guide](USER-GUIDE.md) covers earlier automation settings; this page explains the newer behaviour.

## What's new in v0.28.1

The modular architecture now consists of **156 dedicated engines**, after 20 development versions since the last public release. The installation remains a single self-contained JavaScript plugin.

| Specification | v0.22.12 | v0.28.1 |
| --- | ---: | ---: |
| Dedicated engines | 126 | 156 (+30) |
| Automated regression groups passed | 107 | 222 (+115) |

The built-in library contains 493 track design candidates. The catalog audit covers 44 native coaster type IDs; this does not establish that every type or layout can be built. Three playstyles and four track source modes are available. OpenRCT2 scripting API 34 or later is required; single-player only.

**Testing scope:** the 222 regression groups primarily use simulated native interfaces (including retained learning data), not 222 real-game playthroughs. The exact v0.28.1 build still needs end-to-end native OpenRCT2/Android field testing.

- **Attraction First:** reserve the researched, affordable attraction, complete footprint and budget before planning its access. Build connected paths, bridges and dry tunnels for a concrete destination rather than dispatching speculative road extensions or land purchases. The physical build currently creates access before the reserved ride.
- **Spatial intelligence:** use terrain, water, elevation, occupancy and land/construction rights in three dimensions. The independent access engine no longer uses the old 48-tile search limit.
- **Coaster engineering:** Creative Course Composer, varied lift/drop configurations, contextual custom/prebuilt choices, audited native ride-type coverage and soft dynamic coaster mix targets.
- **Learning:** live ride measurements, Training Academy, explicit lessons and rejections, before/after comparisons, and more contextual handling of poor outcomes. Learning is local and heuristic, not a fully trained general-purpose AI.
- **Recovery:** station-preserving geometry changes and fresh tests for eligible verified rides, with protected repair journals and rollback checks.
- **Diagnostics:** learning dashboard, catalog audit, telemetry, selection reasons and network status.

### Known issues — not fully resolved

- **Coaster quality:** custom layouts can still be basic, repetitive, too short, too flat or poorly rated, even after training. Positive learning evidence does not guarantee better rides.
- **Global Learning:** prior parks sometimes resumed coaster construction when Global was disabled. The ranking and rejection logic has been revised, but reliable behaviour with accumulated knowledge remains unverified.
- **Stalled growth:** some parks spent long periods searching locations or ranking candidates despite adequate funds and available space, sometimes without a recorded failure. Long-duration reliability and mobile performance still need work.
- **Failed or closed rides:** repair and retest systems exist, but low-rated tracks may remain closed or in test mode without effective renovation. Interrupted/unverified repair journals may intentionally retain protection. Editor interactions, save/reload and autonomous recovery need further testing.
- **Park usage:** earlier development builds sometimes generated unproductive roads or concentrated growth in a small area. The new attraction-first route/footprint tests pass in simulation; native park-wide behaviour remains to be confirmed. Existing roads are not automatically deleted, and failed native access may leave a reusable path prefix.

### Development roadmap

1. Reliable, continuous growth in fair-money and cheat-enabled parks, with clear reasons for deferred construction.
2. More varied and worthwhile coaster layouts, guided by measured outcomes and successful designs.
3. Reliable automatic renovation, crash recovery and retesting, including editor interruptions and save/reload.
4. Consistent Global Learning that benefits selection without type-wide rejection or suppressing viable experiments.
5. Purposeful use of the whole park, including water, underground and elevated access, without unnecessary paths or land purchases.
6. Further native ride-type/vehicle coverage, adaptive queues, guest management, mobile performance and diagnostics.

These are development priorities, not guaranteed features or release dates. Read the [complete v0.28.1 release notes](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/tag/v0.28.1) for the full change history and limitations.

## What's new in v0.22.12 (previous release)

At the time of the previous release, the v0.22 modular rebuild had grown to **126 dedicated engines**. The public installation consisted of a single self-contained JavaScript plugin.

### An AI that grows with experience

- **Persistent global learning:** keeps measured coaster outcomes and confirmed design failures across parks and game restarts on the same OpenRCT2 installation. Temporary placement, budget and terrain failures are not treated as globally bad designs.
- **Existing and player-built track observation:** learns from compatible, fully measured layouts, including supported circuits and open/shuttle modes where the native API exposes reliable geometry and test data.
- **Creative procedural design:** incorporates compatible learned track combinations and encourages meaningful elevation changes, drops, banking, mixed turn directions, crossings and terrain integration. It does not simply reproduce every layout it observes.
- **Renovation learning:** compares compatible before-and-after ride measurements, including ordinary brakes, block brakes and boosters. A selection trace helps diagnose which learned features influence an AI-built coaster.
- **Knowledge backup and transfer:** preserve supported learning data during compatible updates, create local backups and export/import knowledge between installations using a saved park.

### Construction comes first

- **Background land search:** land and construction-rights searches now progress in independent cooperative work slices without monopolising the regular ride-planning cycle. A feasible new ride on existing park land takes precedence over a speculative land purchase.
- **Connected park expansion:** acquire eligible, affordable land and construction rights for reachable new districts. Plan slopes, bridges and dry tunnels where useful. Purchased rights and route geometry are rechecked before native construction.
- **Vertical construction:** consider usable space above existing obstacles, over water or underground while respecting native height limits, clearance, construction rights and scenario restrictions.
- **Adaptive queues:** plan queue capacity around ride type, estimated throughput and observed demand; eligible existing queues can be resized while preserving connections.
- **Ride recovery:** distinguish technical incidents and meaningful design failures, try supported targeted improvements when appropriate and require fresh tests. Some compatible circuits can receive station-approach braking improvements; some verified AI-built open-track endpoints can be extended. Improvements are conditional and do not guarantee crash prevention.
- **Persistent terrain recovery:** recorded, eligible AI construction terrain edits can be restored after verified demolition or failed-build rollback. Unknown terrain and newer edits are not guessed or overwritten.

### A more responsive park manager

- **Guest awareness:** consider sampled hunger, thirst and toilet needs, facility capacity and distribution when prioritising new services.
- **Dynamic management:** construction counts are flexible targets rather than rigid park-wide quotas; advertising, staffing, research and finance use demand, operating conditions and available reserves. All three playstyles retain different preferences.
- **Existing safeguards:** native prices, research availability, scenario restrictions and coaster quality limits still apply. The AI needs a viable site, supported design, reachable access and sufficient funds.
- **Independent modular engines:** focused responsibilities and targeted regression tests make it easier to improve a motor without unintentionally breaking unrelated behaviour.

### Train your own coaster AI

**Do not expect spectacular coasters immediately after installing the plugin.** A fresh installation starts with basic design rules, built-in design candidates and little or no accumulated local experience. Early procedural designs can be simple, repetitive, too short, poorly rated or unsuccessful. This is expected, and improving that behaviour remains an ongoing part of development.

The coaster builder is a rule-based, adaptive system with persistent local knowledge, not a fully trained general-purpose AI. It records measured successes and meaningful failures, then uses those results to influence later procedural designs. It can also learn by watching compatible attractions already in a scenario and those you build yourself.

**You are encouraged to train it yourself:**

1. Open **Modules → Learning & awareness**.
2. Enable **Global track learning (all parks)**, **Observe existing / player tracks** and **Creative course preferences**.
3. Build your own roller coasters in any suitable park or create a dedicated sandbox training park. Experiment with layouts, drops, banked turns, inversions, terrain, ordinary brakes, block brakes and boosters.
4. Complete a native ride test and wait for valid excitement, intensity and nausea ratings. Open the ride when appropriate. For renovation comparisons, let the observer capture the original measurements before modifying and retesting it.
5. Keep the game unpaused, leave Analyse only off and give the observer time to record the results. You can stop automatic park building while you design; the passive observation motor still operates.

There is no required number of training rides and no guarantee of better ratings after a fixed number of examples. Whole-ride measurements show correlations, not the isolated effect of a track piece. A useful feature is reused only when supported by the ride type, design generator and park conditions.

Learning is local to your installation and persists across parks, restarts and compatible updates. The public ZIP **does not contain my personal training data**. Your AI develops its own experience. Keep your learning storage and consider backing it up before updating.

## Earlier improvements from v0.20.18

- **Water expansion:** eligible owned water can be considered for elevated paths, deck districts and construction access when allowed by the game.
- **More resilient expansion and smarter site preparation:** improved corridor searches, eligible tree clearance and live-monitor diagnostics.
- **Optional automatic update notifications:** the Android developer test successfully received the public GitHub version through Railway. See installation for opt-in instructions.

## Highlights from v0.20.17

These established automation features remain part of the current release.

- **Modular automation:** independently select park building, staff, research, ride recovery, loans, ride/shop/admission pricing, ATMs, land purchases, marketing and scenario priorities.
- **Smarter finance:** project-based borrowing and profit-gated loan repayment, including profitable first-year parks.
- **Dynamic pricing:** adapt to ride demand, popularity, guest feedback, weather and scenario pricing rules.
- **Scenario-aware growth:** consider objective deadlines, guest growth, rating protection and guest intensity preferences without unnecessarily suppressing coasters.
- **Strategic park expansion:** start near existing paths or the entrance, then seek usable ground for new districts. Plan slopes, bridges and tunnels when needed; buy eligible land or construction rights when justified.
- **Attraction diversity:** prefer different ride types, avoid endless duplicates and let well-performing coasters expand when there is genuine demand.
- **Faster startup and mobile improvements:** gradually admit newly available rides, index tracks in batches, bound expensive searches and navigate compact, paged windows.
- **Advisory update checker:** check the latest release once per park load where the runtime supports it.

See the [User Guide](USER-GUIDE.md) for earlier settings, the [v0.28.1 release notes](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/tag/v0.28.1) for the current update, and [earlier release notes](RELEASE-NOTES.md) for previous changes.

## Installation

1. Download the [public preview installation ZIP](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/download/v0.28.1/OpenRCT2-Autonomous-Park-AI-v0.28.1-Public-Release.zip) or the [previous release](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/tag/v0.22.12). Use the installation ZIP rather than the repository's source-code ZIP.
2. Extract **OpenRCT2-Autonomous-Park-AI.js** into your OpenRCT2 plugin directory.
3. Restart OpenRCT2, then open a single-player park.
4. Open **Autonomous Park AI** from the in-game plugin menu.
5. Choose an AI style, review **Modules** and **Decisions / R&D**, then press **Start automation**.

To update an existing installation, stop automation, save a backup of your park, exit the game and replace the old JavaScript file. Do not retain duplicate, versioned or nested copies in your plugin directory. The installation ZIP contains the JavaScript file at its root, without a containing folder.

**Keep OpenRCT2's `plugin.store.json`.** It contains the plugin's persistent learning data and local knowledge backups. Back it up with the game closed; deleting the shared store also removes those local backups.

The plugin declares OpenRCT2 scripting API 34 as its minimum and targets single-player use. No extra plugin, API key, external AI service or separate track import is required for autonomous management.

### Optional automatic update notifications

OpenRCT2's native scripting runtime restricts external socket connections. To opt in to update notifications, exit the game and back up your OpenRCT2 user directory's `config.ini` (on Android, normally `openrct2-user/config.ini`). In the existing `[plugin]` section, set:

```ini
[plugin]
allowed_hosts = "maglev.proxy.rlwy.net"
```

If `allowed_hosts` already contains entries, **append** `maglev.proxy.rlwy.net` to the comma-separated list (no spaces); do not remove your other settings or add a duplicate section. Restart OpenRCT2. Enter only the hostname, not a URL or port. This is a global OpenRCT2 plugin permission: all installed plugins can access that hostname, which may serve multiple Railway services. Only opt in if you trust your installed plugins. It is not required for park automation.

The checker uses an author-operated, read-only Railway endpoint to retrieve the latest public GitHub version. GitHub pre-releases may not appear in the latest-release endpoint; preview users should check the releases page manually. It retries once on eligible temporary failures. The native connection is plain HTTP and the response is **advisory only**; always verify and download releases from GitHub over HTTPS. Nothing is installed automatically, and no credentials are required. If the checker is unavailable, the AI continues to operate normally. Free-tier limits and cold starts can affect the endpoint's availability.

## Learning & awareness

Open **Modules → Learning & awareness** to configure global track learning, observation of existing/player tracks, guest needs and creative course preferences. These four options are enabled by default. You can enable observation independently of automatic construction; the observer can learn while automation is stopped, provided observation is enabled and Analyse only is off.

### Back up or transfer your AI knowledge

1. Stop automation and turn off Analyse only.
2. Open **Modules → Learning & awareness → AI knowledge backup / transfer**.
3. Choose **Create local backup** for a local knowledge checkpoint, or **Export to current park** for a portable snapshot.
4. Save the exported park as a separate `.park` file using OpenRCT2's normal save menu.
5. On another installation, open that park and select **Import from current park** to merge the stored knowledge with existing knowledge.

Imports deduplicate exact measured results rather than counting them twice. Existing compatible knowledge is checkpointed before an upgrade and before an import. Local backups are stored in the same shared storage file, so a separate exported park is useful for device migration and disaster recovery. Anyone you share an exported park with can receive its learning snapshot.

The Training Academy also supports explicit lessons and rejections, with verified before/after renovation comparisons for supported rides. Use completed native tests and fresh ratings; do not treat a temporary placement or funding failure as proof of a poor layout.

The current observer supports fully measured closed circuits and supported open/shuttle operating modes when native geometry and fresh test results can be verified. Incomplete, untested or unsupported layouts are not treated as verified evidence. Whole-ride ratings show associations rather than isolated track-piece effects. Player attribution and post-edit rating freshness still have limitations. Observation itself is read-only; separate enabled recovery features can attempt eligible native ride edits. The portable knowledge snapshot covers supported learning data, not every supplementary diagnostic or recovery record; keep a full backup of `plugin.store.json` for those records.

### Terrain recovery

Recovery is limited to recorded land edits linked to verified AI construction and demolition or eligible construction rollback. It does not reconstruct unknown terrain from older rides, undo all independent landscaping, or automatically restore land after manual demolition. Pending and protected tiles are reported in the live monitor.

## Track sources

| Mode | Behaviour |
| --- | --- |
| Mixed (custom-first, default) | Prefer supported AI-generated layouts while keeping suitable integrated designs eligible. |
| Prebuilt only | Use the integrated library for tracked rides, without procedural fallback. |
| Adaptive | Allow supported adaptations of integrated layouts alongside procedural layouts. |
| Procedural only | Generate supported layouts without using the integrated library. |

Flat rides, shops and ordinary path construction are not restricted by the track source. The 493 embedded design candidates are unchanged from v0.20.3. Usability depends on researched rides and vehicles, required objects, budget, terrain, track support and native game validation; not every design can be built in every park.

## 🚧 Active development

This is an experimental public release. The plugin is still actively developed, with regular updates planned. Expect occasional unexpected decisions, construction failures and performance limitations. Native scenario and construction rules remain authoritative; winning every scenario is not guaranteed.

The v0.28.1 public preview passed **222 automated regression groups**, including checks using retained developer training data. The build is reproducible and passed ES5 syntax and source audits. These are primarily simulated native-interface tests, not 222 live game playthroughs. The exact preview has not yet been verified end-to-end in native OpenRCT2/Android. Earlier field tests found both successful coaster/bridge construction and stalled development, weak coasters and incomplete recovery. v0.28.1 aims to address the speculative road problem but needs field confirmation.

**Observed in live gameplay:** Pokey Park initially struggled to expand. With v0.22.12, it added attractions within the original boundaries and later created a raised access route across the road to a new coaster over the water. By 31 May, year 1, the reported park had 467 guests. This is evidence of successful expansion in that particular field test, not a guarantee of success in every scenario. Earlier player training also confirmed that measured coaster observations were being retained.

**Known limitations:** early coaster designs are often basic; unusual geometry and restricted scenarios can still lead to lengthy searches or failed native actions. Background work is cooperatively scheduled, not a separate CPU thread; mobile performance may vary. Track generation across ride types, long-term expansion, underground path planning, incident recovery, rating freshness, save/reload recovery and long-duration stability still need continued real-game testing. The AI cannot guarantee profitable rides, crash-free operation or scenario completion.

The optional update checker was previously confirmed in actual Android gameplay.

### Community feedback

Thank you to @flamerunner801-tech for reporting the empty-sandbox construction problem ([issue #1](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/issues/1)). The new entrance-access and bounded site-search changes address the reproduced problem; confirmation from the original reporter is still welcome.

### Reporting issues

Please include your OpenRCT2 and plugin versions, platform/device, scenario, AI style, track source, relevant module settings, and a screenshot of **Live monitor → Last construction failure** or **Show execution**. A small reproducible save is particularly useful. For learning questions, mention whether the observation and creativity modules are enabled, whether the ride has fresh completed test results, and whether the installation contains prior knowledge. Only share a learning snapshot or storage file if you intentionally want to share that data. [Report an issue](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/issues).

Back up your park before experimenting. The AI can modify terrain, spend park funds and remove its own failed rides when authorised. In-game actions are not automatically undone when automation stops.

## Credits and content

Created by Sebastian Meijer (SIRsparky989).

### Reuse and contributions

Other developers are welcome to use, modify, fork and redistribute Autonomous Park AI, or incorporate parts of its original source code into their own projects, under the [MIT license](LICENSE).

When distributing copies or substantial portions of the original code, retain the original copyright notice (`Copyright (c) 2026 SIRsparky989`) and the MIT license notice. Linking back to this repository or acknowledging Autonomous Park AI in your project's credits is also appreciated, but is not an additional license requirement.

This permission covers our original plugin code and documentation, not third-party tracks or other game assets, which retain their respective rights and licenses.

Bug reports, suggestions and contributions are always welcome!

### Acknowledgements and references

Special thanks to the creators and maintainers of the following projects and reference sources:

- **[OpenRCT2 Price Manager](https://github.com/Sadret/openrct2-price-manager) — Sadret.** Functional inspiration for automatic ride, shop and admission pricing, including weather-sensitive pricing.
- **[Ride Price Manager](https://github.com/mgovea/openrct2-ride-price-manager) — mgovea.** The original Ride Price Manager project, also acknowledged by Sadret.
- **[Live Ride Measurements](https://github.com/Phelicks/openrct2-live-ride-measurements) — Felix Janus (Phelicks).** Inspiration and reference for the independently implemented live telemetry motors.
- **[Ride Stat Requirements](https://github.com/t-milan/OpenRCT2-Ride-Stat-Requirements) — t-milan.** Type-specific ride requirement data adapted under its MIT license; the complete original license notice is retained in the source motor and bundled installation JavaScript. No original implementation code was imported.
- **[Proximity Boost Counter](https://github.com/RYJASM/proximity-boost-counter) — RYJASM.** Inspiration for local proximity and ride-context analysis.
- **[Park Heatmap](https://github.com/jacobjordan94/openrct2-park-heatmap) — jacobjordan94.** Inspiration for park-wide guest-demand and spatial analysis.
- **[Ride & Stall Throughput / Price Notifier](https://github.com/gabrielchcosta/OpenRCT2-Ride-Stall-Throughput-Price-Notifier-Plugin) — gabrielchcosta.** Inspiration for throughput observations and pricing advice.
- **[Enhanced Pathfinding System](https://github.com/StixsmasterHD4k/Enhanced-Pathfinding-System) — StixsmasterHD4k.** Inspiration for path connectivity analysis.
- **[Guest Statistics](https://github.com/kendfrey/openrct2-guest-statistics) — kendfrey.** Inspiration for guest statistics and sampled visitor awareness.
- **[OpenRCT2](https://github.com/OpenRCT2/OpenRCT2) — the OpenRCT2 developers and contributors.** The scripting API and [v0.5.8 game-engine source](https://github.com/OpenRCT2/OpenRCT2/tree/v0.5.8) were consulted to understand native pricing, guest and ride mechanics, track placement, terrain clearance and footpath connections.

The pricing logic in Autonomous Park AI was implemented for this plugin using the OpenRCT2 API and native game mechanics; the two Price Manager plugins are credited as inspiration and references, not as bundled dependencies. The cited projects retain their own licenses and copyright notices.

The proximity, heatmap, throughput, path-connectivity and guest-statistics motors are independently written implementations inspired by the five reference plugins listed above. Their original implementation code is not distributed with Autonomous Park AI. The Ride Stat Requirements data is the separately acknowledged MIT-licensed adaptation. None of these standalone reference plugins is required to run Autonomous Park AI.

Thanks also to the OpenRCT2 community for testing, feedback and bug reports.

An independent plugin for OpenRCT2, not an official product of the OpenRCT2 project or RollerCoaster Tycoon rights holders. Original game content and the supplied track designs retain their respective ownership; this repository does not grant rights to third-party content. The original plugin code is released under the MIT license (see [LICENSE](LICENSE)). Third-party track data and game content are not licensed by the plugin's MIT license.
