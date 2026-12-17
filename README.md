# 🎢 Autonomous Park AI for OpenRCT2

**Want to play RollerCoaster Tycoon without actually playing it? Curious to see how a fully autonomous theme park would develop on its own?**

Sit back, relax, and watch the AI take control!

Autonomous Park AI is an experimental OpenRCT2 plugin that independently builds, manages, and develops your theme park. Watch it make decisions, invest in new attractions, build roller coasters piece by piece, and discover how differently a park can grow without your help.

With **493 integrated track designs**, procedural coaster generation, and three different AI playstyles, there is plenty to discover.

> **New to Autonomous Park AI?** Read the [complete User Guide](USER-GUIDE.md) for all settings, AI profiles, track sources, the Live Monitor and troubleshooting.

## Features

- **Autonomous park management:** build rides, shops, paths, entrances, exits and queues.
- **Integrated track library:** 493 unique track design candidates are included in the plugin. No separate track import or setup is required to use this library.
- **Procedural coaster generation:** the AI can also attempt to design and build its own layouts.
- **Three AI playstyles:** Conservative, Balanced and Aggressive.
- **Construction and terrain preparation:** watch tracked rides being constructed piece by piece, with terrain adjustments and recovery where possible.
- **Ride testing and self-review:** the AI evaluates its own rides and can attempt repairs or remove failed projects.
- **Staffing, research and finances:** automatic staffing, research funding and priorities, loan repayment and park opening/closing controls.
- **AI Live Monitor:** follow decisions, construction actions, failures and recent history as they happen.
- **Analyse-only mode:** inspect decisions without applying changes to the park.

## Installation

1. Download the ZIP from the repository's Releases page.
2. Extract **OpenRCT2-Autonomous-Park-AI.js** into your OpenRCT2 plugin directory.
3. Restart OpenRCT2, then open a single-player park.
4. Open **Autonomous Park AI** from the in-game plugin menu.
5. Choose an AI style, review the settings, and press **Start AI**.

If you already use an earlier version, stop the AI, back up your saved park and replace the old JavaScript file. Do not install multiple versions at the same time.

This plugin requires OpenRCT2 scripting API version 34 or later and is designed for single-player parks. No additional plugin or separate track importer is needed to get started.

## Track source

Open **AI decisions / R&D** to select a track source:

| Mode | Behaviour |
| --- | --- |
| Mixed (default) | Use both integrated designs and AI-generated layouts where supported. |
| Prebuilt only | Use the integrated track library for tracked rides, without procedural fallback. |
| Adaptive | Allow supported adaptations of integrated layouts alongside procedural layouts. |
| Procedural only | Generate supported tracked layouts without using the integrated library. |

Flat rides, shops and other essential park construction are not restricted by this setting.

The library contains 493 unique design candidates, drawn from the supplied track collection. Their availability depends on the park's researched ride types and vehicle objects, location, land, budget, native game validation and the installed OpenRCT2 version. A design being present in the library does not guarantee that it will be built successfully in every park.

## 🚧 Active development

This is the first public experimental release. The plugin is still under active development. Expect occasional bugs, unexpected decisions, construction failures and performance issues.

Regular updates are planned, introducing new features, smarter decision-making, improved construction logic and more advanced park management.

Planned improvements include delayed first-year loan repayment, strategic borrowing, automatic land and construction-rights purchases, and further improvements to construction and performance. These are roadmap items, not features of v0.20.3.

Feedback, suggestions and bug reports are always welcome!

### Reporting a problem

Please include your OpenRCT2 version, device/platform, plugin version, AI style and track source. A screenshot from **AI Live Monitor → Last construction failure** is especially useful, along with the ride/design name and the full native error if available.

Start with a copied or backed-up park while experimenting. The AI changes the park and can remove its own failed rides; keep regular backups.

## Release status

The v0.20.3 station-handling and path-recovery changes passed seven targeted checks, with 92 selected mock/regression checks passing in the development run. A legacy test for unsupported ride types also failed in the previous version. Mock tests do not replace native OpenRCT2 or Android testing.

## Credits and content

Created by Sebastian Meijer (SIRsparky989).

An independent plugin for OpenRCT2, not an official product of the OpenRCT2 project or RollerCoaster Tycoon rights holders. Original game content and the supplied track designs retain their respective ownership; this repository does not grant rights to third-party content. The original plugin code is released under the MIT license (see [LICENSE](LICENSE)). Third-party track data and game content are not licensed by the plugin's MIT license.

**How far can the AI take your park without your help? Come and find out for yourself!**
