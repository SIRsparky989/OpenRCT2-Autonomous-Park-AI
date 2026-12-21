# 🎢 Autonomous Park AI for OpenRCT2

**Want to play RollerCoaster Tycoon without actually playing it? Curious to see how a fully autonomous theme park would develop on its own?**

Sit back, relax, and watch the AI take control. Come and see for yourself!

Autonomous Park AI is an experimental single-player OpenRCT2 plugin that builds, manages and develops your park. Watch it make decisions, invest in new attractions, build roller coasters piece by piece and discover how differently a park can grow without your help.

The plugin includes **493 integrated track design candidates**, procedural coaster generation and three AI playstyles. It can manage an entire park or act as a standalone finance, pricing or ATM helper.

**Latest release: [v0.22.2 — Modular Architecture, Global Learning & Terrain Recovery](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/tag/v0.22.2)**

[**Download the installation ZIP**](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/download/v0.22.2/OpenRCT2-Autonomous-Park-AI-v0.22.2-Public-Release.zip)

> New to the plugin? Start with the installation instructions below. The [User Guide](USER-GUIDE.md) covers the earlier automation settings; the new learning and terrain recovery features are explained on this page.

## What's new in v0.22.2

This is the first public release of the rebuilt v0.22 architecture. The project is no longer developed as a single monolithic engine: it is divided into **111 dedicated modular engines across 12 functional domains**, working together through central orchestration. The installation still consists of a single self-contained JavaScript plugin.

### An AI that remembers and learns

- **Persistent global learning:** keeps measured coaster outcomes and confirmed design failures across parks and game restarts on the same OpenRCT2 installation. Temporary placement, budget and terrain failures are not treated as globally bad designs.
- **Existing coaster observation:** reads supported, rated closed-circuit coasters already present in scenarios.
- **Player-built coaster observation:** learns from supported rated designs created or edited by the player, including track geometry, underground portions and measured excitement, intensity and nausea. Observation does not take ownership of or modify those rides.
- **Creative track generation:** uses compatible learned track combinations and encourages elevation changes, drops, banking, mixed turn directions, crossings and terrain integration instead of repetitive flat circuits. The learned preferences influence procedural design selection; improved ratings are not guaranteed.
- **Knowledge backup and transfer:** preserve compatible learning data through plugin upgrades, create local backups and export/import knowledge between installations using a saved park.

### A more aware park manager

- **Guest awareness:** samples hunger, thirst and toilet needs, considers the available capacity and distribution of facilities, and prioritises additional services when demand justifies them. Native construction rules, research, budgets and other limits still apply.
- **Persistent terrain recovery:** records original heights and slopes changed by eligible AI track construction. If an AI ride is subsequently demolished and removal is verified, recovery can restore its recorded terrain, including after saving and reloading the park. Temporarily blocked tiles can be retried; newer terrain changes and existing infrastructure are protected where identifiable.

### What the modular rebuild means

The separate motors cover responsibilities such as park observation, planning, finance, research, guest needs, construction, terrain, maintenance, learning and the interface. Clearer responsibilities and targeted regression tests make it easier to improve a motor without unintentionally breaking unrelated behaviour.

The rebuild is designed to preserve existing functionality while providing a more maintainable foundation for future development.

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

See the [User Guide](USER-GUIDE.md) for all settings and the [Release Notes](RELEASE-NOTES.md) for the full update summary.

## Installation

1. Download the plugin ZIP from the [latest GitHub release](https://github.com/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/latest). Use the release ZIP rather than the repository's source-code ZIP.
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

The checker uses an author-operated, read-only Railway endpoint to retrieve the latest public GitHub version. It retries once on eligible temporary failures. The native connection is plain HTTP and the response is **advisory only**; always verify and download releases from GitHub over HTTPS. Nothing is installed automatically, and no credentials are required. If the checker is unavailable, the AI continues to operate normally. Free-tier limits and cold starts can affect the endpoint's availability.

## Learning & awareness

Open **Modules → Learning & awareness** to configure global track learning, observation of existing/player tracks, guest needs and creative course preferences. These four options are enabled by default. You can enable observation independently of automatic construction; the observer can learn while automation is stopped, provided observation is enabled and Analyse only is off.

### Back up or transfer your AI knowledge

1. Stop automation and turn off Analyse only.
2. Open **Modules → Learning & awareness → AI knowledge backup / transfer**.
3. Choose **Create local backup** for a local knowledge checkpoint, or **Export to current park** for a portable snapshot.
4. Save the exported park as a separate `.park` file using OpenRCT2's normal save menu.
5. On another installation, open that park and select **Import from current park** to merge the stored knowledge with existing knowledge.

Imports deduplicate exact measured results rather than counting them twice. Existing compatible knowledge is checkpointed before an upgrade and before an import. Local backups are stored in the same shared storage file, so a separate exported park is useful for device migration and disaster recovery. Anyone you share an exported park with can receive its learning snapshot.

The current observer supports rated closed circuits, not incomplete or open-ended shuttle tracks. Whole-ride ratings show associations between design features and results, not the isolated effect of each track piece. Player attribution and post-edit rating freshness still have limitations.

### Terrain recovery

Recovery is limited to recorded land edits linked to verified AI construction and demolition or eligible construction rollback. It does not reconstruct unknown terrain from older rides, undo all independent landscaping, or automatically restore land after manual demolition. Pending and protected tiles are reported in the live monitor.

## Track sources

| Mode | Behaviour |
| --- | --- |
| Mixed (default) | Use integrated designs and supported AI-generated layouts. |
| Prebuilt only | Use the integrated library for tracked rides, without procedural fallback. |
| Adaptive | Allow supported adaptations of integrated layouts alongside procedural layouts. |
| Procedural only | Generate supported layouts without using the integrated library. |

Flat rides, shops and ordinary path construction are not restricted by the track source. The 493 embedded design candidates are unchanged from v0.20.3. Usability depends on researched rides and vehicles, required objects, budget, terrain, track support and native game validation; not every design can be built in every park.

## 🚧 Active development

This is an experimental public release. The plugin is still actively developed, with regular updates planned. Expect occasional unexpected decisions, construction failures and performance limitations. Native scenario and construction rules remain authoritative; winning every scenario is not guaranteed.

The current v0.22.2 development build passed **39 automated JavaScript regression test groups**, including compatibility, learning, knowledge transfer and terrain recovery checks. Initial real-game testing has confirmed that global learning records and observations of player-built coasters are being collected.

These checks do not replace native OpenRCT2 testing. Terrain recovery after demolition and save/reload, coaster generation across ride types, rating freshness, water expansion, mobile performance and long-running stability remain under active field testing.

The optional update checker was previously confirmed in actual Android gameplay.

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
