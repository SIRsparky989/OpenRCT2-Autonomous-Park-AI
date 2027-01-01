# 🎢 Autonomous Park AI for OpenRCT2

**Want to play RollerCoaster Tycoon without actually playing it? Curious to see how a fully autonomous theme park would develop on its own?**

Sit back, relax, and watch the AI take control — or build your own park and teach it how to improve. Autonomous Park AI is an evolving, experimental single-player park-building and management plugin for OpenRCT2.

[Latest release](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/latest) · [Issues and feedback](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/issues) · [MIT license](LICENSE)

## v0.41.2 Recovery — Scenario Intelligence & Learning

After a period of ambitious internal development, we deliberately went back to the last reliable construction foundation, v0.36.0. Several later experiments had caused stagnation, excessive planning, ground-level bias and mobile lag. Rather than keep layering fixes on a regressed system, Recovery selectively combines the proven earlier construction engines with scenario learning and scenario awareness.

This public development preview is intended to be a better foundation for future progress, not the final version of the AI.

**[Download the v0.41.2 public release ZIP](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/download/v0.41.2/OpenRCT2-Autonomous-Park-AI-v0.41.2-Public-Release.zip)** · [Full release notes](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/tag/v0.41.2)

New to the plugin? Start with [installation](#installation), [scenario training](#teaching-your-ai) and [coaster training](#train-your-own-coaster-ai). The [User Guide](USER-GUIDE.md) covers earlier settings; this README and the current release notes take precedence where behavior has changed.

## What it does

The plugin plays and manages a park using OpenRCT2's scripting API and the game's own action checks. Its systems include:

- Autonomous attraction, shop, path and queue planning, land and construction-rights acquisition, and terrain preparation.
- Three-dimensional space evaluation, including elevated, underground and over/around existing attractions where legal and accessible.
- Flat rides, tracked rides, procedural coaster design and prebuilt track selection. The internal catalog contains 493 track records; availability and suitability depend on scenario, researched objects, geometry and native checks.
- Dynamic pricing for rides, shops and admission; park operation, staff, loans, marketing, ATM decisions, guest observations and demand-driven R&D.
- Ride telemetry, individual track learning and Training Academy, measuring actual ride results and using those observations for later design decisions.
- Scenario awareness, including relevant objectives, deadlines, forecasts, demand and rating signals.
- Local scenario memory, capable of learning from its own successes and failures and from parks built by players.

The original plugin code uses local rules, planning, observations and accumulated experience. It does not require an external AI service, an API key or a subscription. It is not a neural-network model.

## Controls and learning

Open **Autonomous Park AI** from the Plugins menu. Choose a style (Conservative, Balanced or Aggressive) to influence planning and spending. These are preferences, not guaranteed construction rates. Research remains dynamic across all styles.

Choose your AI mode:

| Mode | Who builds? | Management |
|---|---|---|
| Autonomous | AI | Enabled AI services |
| Player training | You | Enabled AI management services; AI observes your construction |
| Observe only | You | No automatic game actions |

In the same window, choose your **Scenario learning** policy:

| Policy | Record new experience | Apply eligible previous experience |
|---|---|---|
| Off | No | No |
| Learn only | Yes | No |
| Learn & apply | Yes | Yes |
| Apply only | No | Yes |

Advice is applied in Autonomous mode. Scenario learning and individual track learning are distinct. Turning off one does not automatically disable the other.

- **Scenario** displays current native goals and progress, recent results, compatible experience and whether player demonstrations are applied.
- **Monitor** shows planning, current decisions and execution failures.
- **R&D** exposes track source settings (Mixed/custom-first, Prebuilt only, Adaptive and Procedural only) and existing research/construction settings.
- **Modules** controls the enabled systems, including scenario objective priorities.
- **Learning** provides ride-learning and telemetry information. The individual Training Academy can learn from your own coaster designs.
- The experimental Memory diagnostic from development v0.41.0–0.41.1 was removed; it was not reliable per-motor RAM profiling. All scenario and individual track memory remain.

### Running a clean autonomous benchmark

> [!IMPORTANT]
> **Do not intervene if you want the AI to complete a scenario independently and learn from the result.** Start a fresh scenario in **Autonomous / Learn & apply** during the first quarter of the first in-game month, and let the AI run until the native scenario is won or failed. Avoid building, removing or modifying attractions, paths or terrain yourself, buying land manually, using cheats, or changing the AI mode or play style during the attempt. Even a single manual ride removal can invalidate the run as autonomous learning evidence.
>
> Detected manual intervention can mark the attempt as mixed. Its result remains visible in Scenario Intelligence, but is excluded from strategy advice. Let failures happen too: a clean failed attempt is valuable learning evidence. Detection is best-effort, not a guarantee that every intervention will be detected.
>
> If you deliberately want to help the AI learn from your own decisions, start a separate fresh scenario in **Player training / Learn & apply** instead. Human construction in that mode is intentional and a compatible completed demonstration can be used as learning evidence.

### Teaching your AI

Start a fresh scenario in **Player training / Learn & apply**. You build the park, while the AI manages its enabled non-construction services and observes how you develop it. Play through the native outcome. Then start another fresh attempt in **Autonomous / Learn & apply**.

The scenario system records strategy and performance over time, not an exact map blueprint. It prefers compatible successful experience and can explore alternatives after failure. Manual construction detected during an Autonomous attempt, changed-mode attempts, late starts and detected cheats can disqualify that attempt from advice while retaining its outcome in the history. Start before the first quarter of the first in-game month is over; abandoned runs are not recorded as native failures. Change modes only after native actions finish, then press Start again.

Scenario advice is not a guarantee of higher scores. New installations do not include the author's private scenario training. Keep your entire `plugin.store.json` backed up; the separate portable track-knowledge tools do not export the scenario history.

### Train your own coaster AI

Do not expect spectacular procedural coasters immediately after installing the plugin. A clean installation starts with basic rules, built-in design candidates and little or no accumulated local experience. Early designs can be simple, repetitive or unsuccessful.

The individual track observer and Training Academy are separate from scenario learning:

1. Open **Modules → Learning & awareness**.
2. Enable **Global track learning (all parks)**, **Observe existing / player tracks** and **Creative course preferences**.
3. Build your own coasters in an appropriate park or a dedicated sandbox. Experiment with drops, banked turns, inversions, brakes, block brakes and boosters.
4. Complete a native ride test and wait for valid excitement, intensity and nausea ratings. Open the ride when appropriate. For renovation comparisons, let the observer capture the original measurements before modifying and retesting it.
5. Keep the game unpaused, leave Analyse only off and give the observer time to record results. You can stop automatic park building while designing; passive observation can continue.

Whole-ride measurements show associations, not proof of the isolated effect of one track piece. Supported geometry, fresh measurements, native rules and candidate feasibility still determine whether the AI can reuse an idea. There is no guaranteed number of examples needed for better designs.

### Back up or transfer your AI knowledge

- Stop automation and turn off Analyse only.
- Open **Modules → Learning & awareness → AI knowledge backup / transfer**.
- Use **Create local backup** or **Export to current park** for supported track knowledge. Save the exported park separately; open it on another installation and choose **Import from current park** to merge the supported knowledge.
- Keep a separate backup of your complete `plugin.store.json`. The portable track snapshot does not contain the full scenario history or all diagnostics. Only share an exported park if you intend to share its included learning data.

## Actual benchmark: Pokey Park

Pokey Park requires €100,000 **park value** at the end of October, year 2. Here is the full Recovery test sequence rather than only the best result:

| Version / run | Mode | Native result | New open coasters | Park value at outcome | Guests | Rating |
|---|---|---|---:|---:|---:|---:|
| 0.41.0 | Autonomous, mixed | Won* | 2 | €109,839 | 1,058 | 910 |
| 0.41.1 | Autonomous | Failed | 1 | €66,045 | 776 | 717 |
| 0.41.1 | Player training | Won | 10 | €273,017 | 1,209 | 943 |
| 0.41.2 – run 1 | Autonomous | Won | 2 | €103,325 | 760 | 887 |
| 0.41.2 – run 2 | Autonomous | Won | 3 | €135,156 | 992 | 873 |

\* The first Recovery win included a manual ride removal and is deliberately excluded from learning advice. All five were aggressive-style runs; the player-training run had human construction and AI-assisted management. Values are the recorded native-outcome snapshots, not the later screenshots or company values.

After the player's successful training run, both clean v0.41.2 autonomous attempts won. The first won narrowly, with its second coaster arriving in the final month. The second finished with a €35,156 margin over the target, three new open coasters, 992 guests, €98,351.40 in cash and no loan. The GUI reported an applied player demonstration. The same runtime was used in those two attempts.

This is evidence that the learning integration can use player experience and that the recovered AI can complete the scenario; it is **not a controlled demonstration of how much improvement was caused by learning**. The player achieved substantially more coasters and park value. We still have significant work to do. Bumbly Beach is looking encouraging in an ongoing test, but its final result has not been verified.

## What still needs work

- Reliable continued expansion without months of searching; mobile lag and planning spikes.
- Making productive use of purchased land and legal 3D volumes; native terrain, support, path and clearance problems can still reject projects.
- More consistent original coaster layouts, loops, inversions, quality, diversity and lifecycle recovery. Successful prebuilt designs are not evidence of equivalent procedural design skill.
- Better goal forecasting and earlier investment. Plenty of cash does not ensure a park-value goal, and some forecasts may be wrong.
- Broader native scenario coverage and repeated controlled benchmarks; finish-five-original-coasters is recognized but not automatically solved.
- Better player-training evidence and safe learning across versions/scenarios. Old unreliable purchase totals are ignored for quantity-based advice; their raw historic values are retained rather than falsely corrected.

The plugin remains experimental. It does not bypass native game rules, guarantee every scenario, or guarantee smooth performance on every device.

## Installation

1. Download the [latest release](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/latest) and extract the ZIP.
2. Copy the single **OpenRCT2-Autonomous-Park-AI.js** file to the OpenRCT2 plugin folder. Documentation and license are included for reference, not for the plugin folder.
3. Remove any older copies of this plugin. Back up your park saves and `plugin.store.json` before updating.
4. Restart/reload OpenRCT2 as necessary and open the plugin from the Plugins menu.

OpenRCT2 scripting API 34 or later is required; the runtime targets API 34. Single-player only. No extra plugin or JavaScript development tools are required for normal use. Prefer starting a fresh scenario when benchmarking a major version change. Continued operation of incomplete projects from withdrawn development versions is not guaranteed.

### Optional release-update check

The in-game status can check the public release version if the update service is reachable. If you choose to enable the optional network check, add `maglev.proxy.rlwy.net` to the global `allowed_hosts` in OpenRCT2's configuration (preserve existing allowed entries, comma-separated). The endpoint is a version-status service, not part of gameplay. On native runtimes without a compatible HTTPS fetch API the request uses unencrypted HTTP, disclosing the connecting IP address to the service/network and the plugin version in its User-Agent. The version response is not authenticated end-to-end. Status information is advisory, never an installer, and the request does not include park/learning data. **If you prefer no HTTP traffic, do not allow this host; use the HTTPS GitHub release page manually.** The plugin works without network access. See the [network review](docs/REVIEW-v0.41.2.md#network-update-check) for the API limitation and future direction.

## Public source and reproducible development

The complete v0.41.2 Recovery modular source is now published in [src/](src/), with the [build script](scripts/build.cjs), [motor manifest](motor-manifest.json), [regression tests](tests/regression.cjs) and required reference snapshots. The single root JavaScript file is generated from these sources; it is intended for installation, not hand editing.

Developers can reproduce and check the exact public installation JavaScript using Node.js 24:
```sh
npm run verify:release
npm run build
npm test
```

No npm dependencies or OpenRCT2 installation are needed for these mocked tests. See [development and contribution instructions](docs/DEVELOPMENT.md) and the [v0.41.2 error-handling and network review](docs/REVIEW-v0.41.2.md). The repository now provides a public source baseline for future diffs; this does not retroactively recreate private intermediate commit history. The already published release ZIP and tag remain unchanged.

## Development and verification

| Development metric | v0.28.1 | v0.41.2 Recovery |
|---|---:|---:|
| Modular motors | 156 | 168 |
| Automated regression groups | 222 | 313 standard groups |

The modular source has 168 motors. Recovery is intentionally based on v0.36.0, with selective integration rather than all intervening experiments. The current public JavaScript is the exact v0.41.2 runtime field-tested by the author; 313 standard mocked regression groups and the source isolation and ES5 audits passed before packaging. The development build additionally verified one historical-data integration test.

For useful bug reports, include plugin version, scenario, OpenRCT2 version/platform, AI mode/style/learning policy, track source, the native objective result, Monitor/Last failure and Scenario Intelligence screenshots. Park saves and relevant logs are helpful if you choose to share them; review your data before posting publicly. Back up your park: stopping automation does not automatically undo native actions, including terrain changes, spending and authorised demolition.

Prior public release: [v0.28.1](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/tag/v0.28.1). Legacy development documentation may describe systems that were deliberately rolled back.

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

### Game-mechanics research and additional references

- **Marcel Vos / LordMarcel** — [Park Value Explained](https://www.youtube.com/watch?v=y8Cieeym6Vc), [Guest Spawning and Advertising](https://www.youtube.com/watch?v=viZC2WHv8As), [Harder Guest Generation](https://www.youtube.com/watch?v=202b3XhMVW8), [Ride Ticket Prices](https://www.youtube.com/watch?v=ry3rA8ArVa4), [Intensity Preferences](https://www.youtube.com/watch?v=3-WZCyoWBg8), and [minimum ride-stat requirements](https://www.reddit.com/r/LordMarcel/comments/78maqk/rct2_table_with_the_minimum_stat_requirements_for/). Educational references for understanding game mechanics, coaster requirements and park-management decisions.
- **Deurklink** — [When and how guests spawn](https://forums.openrct2.org/topic/2861-guide-when-and-how-do-guests-spawn/) and [How to calculate park value](https://forums.openrct2.org/topic/2876-guide-how-to-calculate-park-value/). Educational references for guest generation and park valuation.
- **OpenRCT2 developers** — native [park mechanics](https://github.com/OpenRCT2/OpenRCT2/blob/v0.5.8/src/openrct2/world/Park.cpp), [ride ratings](https://github.com/OpenRCT2/OpenRCT2/blob/v0.5.8/src/openrct2/ride/RideRatings.cpp), [guest behavior](https://github.com/OpenRCT2/OpenRCT2/blob/v0.5.8/src/openrct2/entity/Guest.cpp), [land/rights purchase action](https://github.com/OpenRCT2/OpenRCT2/blob/v0.5.8/src/openrct2/actions/park/LandBuyRightsAction.cpp) and [scripting API definitions](https://github.com/OpenRCT2/OpenRCT2/blob/v0.5.8/distribution/scripting/openrct2.d.ts). Native source references for the independent planning logic and the purchase-counter correction.

These educational resources and native-source references are not additional bundled plugins. Their inclusion does not imply endorsement or that every technique has been implemented. Native game behavior remains authoritative.

### Community feedback

Thanks to @flamerunner801-tech for reporting the earlier empty-sandbox construction problem ([issue #1](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/issues/1)). Confirmation on the current Recovery release is welcome. Thanks also to the wider OpenRCT2 community for testing, feedback and suggestions.

An independent plugin for OpenRCT2, not an official product of the OpenRCT2 project or RollerCoaster Tycoon rights holders. Original game content and the supplied track designs retain their respective ownership; this repository does not grant rights to third-party content. The original plugin code is released under the MIT license (see [LICENSE](LICENSE)). Third-party track data and game content are not licensed by the plugin's MIT license.
