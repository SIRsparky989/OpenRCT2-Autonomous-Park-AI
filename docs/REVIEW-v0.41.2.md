# v0.41.2 Recovery — follow-up to external code review

**Scope:** source audit of the published v0.41.2 runtime and its modular inputs. This is a review, not a new game build. No runtime changes, no new release, and no claim that any issue listed below has been fixed. The reviewer found 32 empty catch blocks; using a parser rather than a text search on this exact source snapshot, we count **210 catch clauses, of which 45 have no executable statements** (39 whitespace-only, 6 comment-only). These are not 45 proven bugs.

The important distinction is between intentionally tolerating optional game APIs or cleanup failures, and silently masking unexpected errors that can affect persistence, build verification, training, or planning. Some existing verification catches already fail closed and trigger rollback; removing catches blindly would weaken rather than improve safety. The recommended change in a future separately tested build is bounded, deduplicated diagnostics (motor, operation and safe exception information), without executing new native actions or flooding the game tick with logs. Storage/verification failures should preserve existing safeguards and be observable. No personal data should be uploaded.

## Empty catch inventory

Line numbers are in the released modular sources. Priority is a review judgement, not a measured severity or proof of malfunction.

| Source location | Operation | Priority and recommendation |
|---|---|---|
| [src/construction/coasterEngineering.js:50](../src/construction/coasterEngineering.js#L50) | rebuild | P2 — Missing or malformed renovation lessons; keep fallback but report once per knowledge revision. |
| [src/construction/coasterEngineering.js:62](../src/construction/coasterEngineering.js#L62) | rebuild | P2 — Native stat evidence read failed; report once per revision, preserve conservative design fallback. |
| [src/construction/constructionExecutor.js:293](../src/construction/constructionExecutor.js#L293) | runConstruction → failure | P1 — Native construction verification throws; remains false and existing failure path runs. Preserve fail-closed handling and record exception context. |
| [src/construction/constructionPlanner.js:363](../src/construction/constructionPlanner.js#L363) | constructionPlan → afterCatalog | P3 — Optional viewport seed; retain ordinary search fallback, optionally log once if supported but fails. |
| [src/construction/launchQuality.js:32](../src/construction/launchQuality.js#L32) | cache | P2 — Layout knowledge cache unavailable or partially read; report once per revision and validate cache. |
| [src/core/bootstrap.js:24](../src/core/bootstrap.js#L24) | main | P3 — Optional ride breakdown hook; retain polling fallback, expose capability state once. |
| [src/core/bootstrap.js:25](../src/core/bootstrap.js#L25) | main | P3 — Optional vehicle-crash hook; retain polling fallback, expose capability state once. |
| [src/core/bootstrap.js:26](../src/core/bootstrap.js#L26) | main | P3 — Optional rating hook; retain polling fallback, expose capability state once. |
| [src/core/bootstrap.js:67](../src/core/bootstrap.js#L67) | main | P2 — Map-change hook registration; report capability/backup-startup limitations once. |
| [src/core/centralEngine.js:165](../src/core/centralEngine.js#L165) | tick | P3 — Optional training window rendering; do not interrupt central scheduling, rate-limit diagnostics. |
| [src/core/lifecycle.js:54](../src/core/lifecycle.js#L54) | stop | P1 — Final scenario sample on stop; surface failure without blocking safe cancellation. |
| [src/core/lifecycle.js:88](../src/core/lifecycle.js#L88) | resetPark | P1 — Scenario reset on park change; report failure and guard cross-park state without blocking cleanup. |
| [src/core/updateCheck.js:40](../src/core/updateCheck.js#L40) | closeUpdateSocket | P3 — Socket cleanup; retain safe best-effort close, optionally record once. |
| [src/core/updateCheck.js:49](../src/core/updateCheck.js#L49) | clearUpdateTimer | P3 — Timer cleanup; retain best-effort cancellation and sequence guard. |
| [src/finance/pricing.js:22](../src/finance/pricing.js#L22) | weatherNow | P3 — Optional climate read; retain default weather/temperature. |
| [src/finance/reserves.js:45](../src/finance/reserves.js#L45) | operatingCosts | P2 — Monthly expenditure read skipped; record unknown financial evidence, do not confuse unavailable with proven zero. |
| [src/learning/learningTrace.js:45](../src/learning/learningTrace.js#L45) | observe | P3 — Optional trace observation; preserve isolation and bounded diagnostic. |
| [src/learning/learningTrace.js:101](../src/learning/learningTrace.js#L101) | complete | P3 — Optional trace completion; preserve construction/ownership independence. |
| [src/learning/learningTrace.js:116](../src/learning/learningTrace.js#L116) | result | P3 — Optional trace result; preserve review/demolition independence. |
| [src/learning/scenarioLearning.js:42](../src/learning/scenarioLearning.js#L42) | identity | P2 — Scenario identity lookup; report inaccessible identity and avoid treating missing name as strong matching evidence. |
| [src/learning/telemetryJournal.js:27](../src/learning/telemetryJournal.js#L27) | freshFor | P2 — Telemetry journal read; preserve unknown measurement, make storage failures distinguishable. |
| [src/learning/trainingAcademy.js:14](../src/learning/trainingAcademy.js#L14) | active | P1 — Training session load; report storage errors and do not silently treat unreadable session as absent. |
| [src/learning/trainingAcademy.js:128](../src/learning/trainingAcademy.js#L128) | pump | P1 — Training session save during clearing/editing; preserve existing safety, expose failed persistence and retry appropriately. |
| [src/maintenance/qualityRenovation.js:38](../src/maintenance/qualityRenovation.js#L38) | diagnosis | P2 — Quality diagnosis telemetry unavailable; report fallback to other evidence once. |
| [src/maintenance/qualityRenovation.js:305](../src/maintenance/qualityRenovation.js#L305) | run → verified | P1 — Renovation circuit verification; already fails closed, keep rollback/protection and capture exception. |
| [src/maintenance/rideImprovement.js:139](../src/maintenance/rideImprovement.js#L139) | run → clear | P1 — Persistent ride identity update parse; do not silently lose provenance during edit recovery. |
| [src/maintenance/rideImprovement.js:162](../src/maintenance/rideImprovement.js#L162) | run → commit | P1 — Ride edit verification; already rolls back if false, retain protection and exception context. |
| [src/maintenance/rideLifecycle.js:10](../src/maintenance/rideLifecycle.js#L10) | editorActive | P1 — Ride editor lookup failure; ensure a future change does not mistake unknown editor state for safe absence. |
| [src/observation/gameMechanics.js:19](../src/observation/gameMechanics.js#L19) | bonus | P3 — Optional native bonus value; retain documented reference-data fallback. |
| [src/observation/guestAwareness.js:53](../src/observation/guestAwareness.js#L53) | survey | P3 — Guest survey API unavailable; retain ordinary capacity policy. |
| [src/observation/guestStatistics.js:19](../src/observation/guestStatistics.js#L19) | survey | P2 — Guest statistics survey interrupted; mark partial/unknown and avoid overconfidence. |
| [src/observation/parkHeatmap.js:28](../src/observation/parkHeatmap.js#L28) | survey | P2 — Guest heatmap interrupted; mark partial/unknown and bound repeated logging. |
| [src/observation/parkHeatmap.js:29](../src/observation/parkHeatmap.js#L29) | survey | P3 — Optional litter survey interrupted; retain other data, mark missing litter evidence. |
| [src/observation/proximityAnalysis.js:23](../src/observation/proximityAnalysis.js#L23) | measure | P3 — Proximity scan failed; retain sample-based behavior and report partial results if useful. |
| [src/observation/renovationLearning.js:14](../src/observation/renovationLearning.js#L14) | load | P1 — Renovation state load; do not silently turn an unreadable stored journal into empty state. |
| [src/observation/renovationLearning.js:97](../src/observation/renovationLearning.js#L97) | before | P2 — Before-action renovation observation; record missed evidence without preventing the player's action. |
| [src/observation/renovationLearning.js:117](../src/observation/renovationLearning.js#L117) | after | P2 — After-action renovation observation; surface missed transition rather than treating it as verified. |
| [src/observation/renovationLearning.js:208](../src/observation/renovationLearning.js#L208) | pump | P2 — Renovation pump interrupted; report once/rate-limited without blocking other engines. |
| [src/observation/throughputAnalysis.js:20](../src/observation/throughputAnalysis.js#L20) | pump | P3 — Optional throughput observations; preserve last verified evidence and expire stale data. |
| [src/paths/adaptiveQueue.js:151](../src/paths/adaptiveQueue.js#L151) | plan | P2 — Queue planning failed; preserve no-plan fallback, record reason without retry storm. |
| [src/paths/pathNetworkAnalysis.js:28](../src/paths/pathNetworkAnalysis.js#L28) | inspect | P2 — Path graph observation failed; distinguish unknown graph from calculated result. |
| [src/research/inventory.js:110](../src/research/inventory.js#L110) | rideObjectsIndex | P2 — Ride object index incomplete; diagnose missing catalog API/data and retry under existing budget. |
| [src/terrain/acquisitionAvailability.js:26](../src/terrain/acquisitionAvailability.js#L26) | purchaseObserved | P3 — Acquisition observation failed; next atlas sweep rechecks, retain fallback. |
| [src/terrain/clearance.js:47](../src/terrain/clearance.js#L47) | treeMetadata | P2 — Tree metadata lookup failed; retain native validation, distinguish unavailable metadata. |
| [src/ui/mainWindow.js:27](../src/ui/mainWindow.js#L27) | refresh | P3 — Optional scenario window refresh; preserve central engine isolation, rate-limit UI error reporting. |

## Network update check

The exact [update-check motor](../src/core/updateCheck.js) has two transports:

- When the runtime provides a compatible global `fetch`, it prefers the GitHub Releases API using HTTPS. It reads a public version tag and ignores draft/prerelease results. Failure ends that check; it does not fall back to HTTP after a failed HTTPS fetch.
- Native runtime fallback uses `network.createSocket()` to make an HTTP/1.0 GET to the author-operated Railway TCP gateway. The source sends `User-Agent: AutonomousParkAI/<plugin version>`, not a park, save, learning store or credential. The remote service and network can see the connection IP address and version; plaintext HTTP cannot authenticate the response or protect its confidentiality in transit. One bounded retry and strict response limits reduce the scope, but do not add TLS.
- The response is parsed as a numeric version string and affects only advisory update status. The plugin does not execute or install downloaded code and the authoritative release download remains on GitHub over HTTPS.
- On a standard installation, the native host must be explicitly permitted in OpenRCT2's allowed-host configuration. **Do not add the gateway host if you want to avoid plaintext update traffic.** The park automation works without this permission; users can check GitHub manually.

Native API verification: the public OpenRCT2 [v0.5.8 scripting definitions](https://github.com/OpenRCT2/OpenRCT2/blob/v0.5.8/distribution/scripting/openrct2.d.ts) and [develop scripting definitions](https://github.com/OpenRCT2/OpenRCT2/blob/develop/distribution/scripting/openrct2.d.ts) expose a TCP Socket with connect/write/data/error methods but no native documented TLS/HTTPS socket or global fetch. This does not prove that no custom runtime can offer HTTPS; it does establish that simply changing the native fallback URL to https:// or switching to port 443 is not a valid TLS implementation. The existing conditional fetch support is retained. No actual TLS handshake or mobile-runtime network test was performed during this review.

Recommended future change: a separately tested HTTPS-only update policy (use supported HTTPS transport or display "check manually"; disable insecure fallback by default, preferably remove it). Direct HTTPS may need an upstream scripting API improvement in standard builds. Do not silently downgrade HTTPS or add a new proxy/handwritten TLS implementation merely to preserve a convenience feature. Existing v0.41.2 behavior is unchanged by this source publication.

## Release and repository changes

The source, build and public mocked regression tests are now available so third parties can inspect, reproduce and contribute. No private benchmark save, personal training store, or private fixture is part of the publication. Historical internal commits were not fabricated or retroactively published. Future updates should use the current public source baseline and keep exact build integrity and test evidence in sync.
