# 🎢 Autonomous Park AI for OpenRCT2

**Want to play RollerCoaster Tycoon without actually playing it? Curious to see how a fully autonomous theme park would develop on its own?**

Sit back, relax, and watch the AI take control. Come and see for yourself!

Autonomous Park AI is an experimental single-player OpenRCT2 plugin that builds, manages and develops your park. Watch it make decisions, invest in new attractions, build roller coasters piece by piece and discover how differently a park can grow without your help.

The plugin includes **493 integrated track design candidates**, procedural coaster generation and three AI playstyles. It can manage an entire park or act as a standalone finance, pricing or ATM helper.

**Latest release: [v0.20.17 — Autonomous Growth & Smart Park Management](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/latest)**

> New to the plugin? Read the [complete User Guide](USER-GUIDE.md) for all modules, playstyles, track sources and troubleshooting.

## What's new in v0.20.17

This is a major cumulative update from the first public release, v0.20.3.

- **Modular automation:** independently select park building, staff, research, ride recovery, loans, ride/shop/admission pricing, ATMs, land purchases, marketing and scenario priorities.
- **Smarter finance:** project-based borrowing and profit-gated loan repayment, including profitable first-year parks.
- **Dynamic pricing:** adapt to ride demand, popularity, guest feedback, weather and scenario pricing rules.
- **Scenario-aware growth:** consider objective deadlines, guest growth, rating protection and guest intensity preferences without unnecessarily suppressing coasters.
- **Strategic park expansion:** start near existing paths or the entrance, then seek usable ground for new districts. Plan slopes, bridges and tunnels when needed; buy eligible land or construction rights when justified.
- **Attraction diversity:** prefer different ride types, avoid endless duplicates and let well-performing coasters expand when there is genuine demand.
- **Faster startup and mobile improvements:** gradually admit newly available rides, index tracks in batches, bound expensive searches and navigate compact, paged windows.
- **Advisory update checker:** check the latest release once per park load where the runtime supports it.

See the [User Guide](USER-GUIDE.md) for all settings and the [Release Notes](RELEASE-NOTES.md) for the full update summary.

## Installation

1. Download the plugin ZIP from the [latest GitHub release](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/latest). Use the release ZIP rather than the repository's source-code ZIP.
2. Extract **OpenRCT2-Autonomous-Park-AI.js** into your OpenRCT2 plugin directory.
3. Restart OpenRCT2, then open a single-player park.
4. Open **Autonomous Park AI** from the in-game plugin menu.
5. Choose an AI style, review **Modules** and **Decisions / R&D**, then press **Start automation**.

To update an existing installation, stop automation, save a backup of your park, and replace the old JavaScript file. Do not retain multiple versions in your plugin directory.

The plugin declares OpenRCT2 scripting API 34 as its minimum and targets single-player use. No extra plugin, API key, external AI service or separate track import is required for autonomous management.

## Track sources

| Mode | Behaviour |
| --- | --- |
| Mixed (default) | Use integrated designs and supported AI-generated layouts. |
| Prebuilt only | Use the integrated library for tracked rides, without procedural fallback. |
| Adaptive | Allow supported adaptations of integrated layouts alongside procedural layouts. |
| Procedural only | Generate supported layouts without using the integrated library. |

Flat rides, shops and ordinary path construction are not restricted by the track source. The 493 embedded design candidates are unchanged from v0.20.3. Usability depends on researched rides and vehicles, required objects, budget, terrain, track support and native game validation; not every design can be built in every park.

## 🚧 Active development

This is the second public experimental release. The plugin is still actively developed, with regular updates planned. Expect occasional unexpected decisions, construction failures and performance limitations. Native scenario and construction rules remain authoritative; winning every scenario is not guaranteed.

The developer has confirmed the latest fix during Android gameplay. The v0.20.17 code also passed 155 selected JavaScript mock regression checks, which are not a substitute for testing the full plugin in the real game.

### Community feedback

Thank you to @flamerunner801-tech for reporting the empty-sandbox construction problem ([issue #1](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/issues/1)). The new entrance-access and bounded site-search changes address the reproduced problem; confirmation from the original reporter is still welcome.

### Reporting issues

Please include your OpenRCT2 and plugin versions, platform/device, scenario, AI style, track source, relevant module settings, and a screenshot of **Live monitor → Last construction failure** or **Show execution**. A small reproducible save is particularly useful. [Report an issue](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/issues).

Back up your park before experimenting. The AI can modify terrain, spend park funds and remove its own failed rides when authorised. In-game actions are not automatically undone when automation stops.

## Credits and content

Created by Sebastian Meijer (SIRsparky989).

### Reuse and contributions

Other developers are welcome to use, modify, fork and redistribute Autonomous Park AI, or incorporate parts of its original source code into their own projects, under the [MIT license](LICENSE).

When distributing copies or substantial portions of the original code, retain the original copyright notice (`Copyright (c) 2026 SIRsparky989`) and the MIT license notice. Linking back to this repository or acknowledging Autonomous Park AI in your project's credits is also appreciated, but is not an additional license requirement.

This permission covers our original plugin code and documentation, not third-party tracks or other game assets, which retain their respective rights and licenses.

Bug reports, suggestions and contributions are always welcome!

### Acknowledgements and references

Special thanks to the creators and maintainers of the following open-source projects:

- **[OpenRCT2 Price Manager](https://github.com/Sadret/openrct2-price-manager) — Sadret.** Functional inspiration for automatic ride, shop and admission pricing, including weather-sensitive pricing.
- **[Ride Price Manager](https://github.com/mgovea/openrct2-ride-price-manager) — mgovea.** The original Ride Price Manager project, also acknowledged by Sadret.
- **[OpenRCT2](https://github.com/OpenRCT2/OpenRCT2) — the OpenRCT2 developers and contributors.** The scripting API and [v0.5.8 game-engine source](https://github.com/OpenRCT2/OpenRCT2/tree/v0.5.8) were consulted to understand native pricing, guest and ride mechanics, track placement, terrain clearance and footpath connections.

The pricing logic in Autonomous Park AI was implemented for this plugin using the OpenRCT2 API and native game mechanics; the two Price Manager plugins are credited as inspiration and references, not as bundled dependencies. The cited projects retain their own licenses and copyright notices.

Thanks also to the OpenRCT2 community for testing, feedback and bug reports.

An independent plugin for OpenRCT2, not an official product of the OpenRCT2 project or RollerCoaster Tycoon rights holders. Original game content and the supplied track designs retain their respective ownership; this repository does not grant rights to third-party content. The original plugin code is released under the MIT license (see [LICENSE](LICENSE)). Third-party track data and game content are not licensed by the plugin's MIT license.
