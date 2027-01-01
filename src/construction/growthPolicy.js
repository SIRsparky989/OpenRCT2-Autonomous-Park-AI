/*
 * Autonomous Park AI v0.22.0 – construction/growthPolicy
 * Owns growth policy responsibilities.
 * Explicit dependencies: buildPriority, coordinates, designShortlist, parkState, parkStorage, scenario
 * Private variables and functions remain in this motor closure.
 */
function createGrowthPolicyMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // A bridge, land purchase, preparation or a proposed ride is not a completed
    // attraction. Keep recovery active until a ride actually opens/starts testing.
    function notePlacementRound(plan, items){
        if (!plan || !plan.construction)state.noSiteRounds = Math.min(1000, state.noSiteRounds + 1);
        if (!state.dry) {
            // Every completed placement pass without a completed attraction
            // increases pressure, including an empty/filtered catalog.
            state.rideDryRounds = Math.min(1000, state.rideDryRounds + 1);
            if (state.rideDryRounds >= 3 && !state.growthRecoveryPending) {
                state.growthRecoveryPending = true;
                engines.parkStorage.persistPark();
            }
        }
    }

    // A built/tested-but-rejected ride must not reset the search pressure for
    // weeks of game time. Keep a persisted debt until another ride is placed.
    function markGrowthRecovery(){
        state.growthRecoveryPending = true;
        state.rideDryRounds = Math.max(2, state.rideDryRounds);
        state.noSiteRounds = Math.max(1, state.noSiteRounds);
        state.constructionMisses = Math.max(1, state.constructionMisses);
    }

    function noteBuiltPlacement(kind,opened){
        state.noSiteRounds = 0;
        state.districtsSinceBuild = 0;
        state.spaceMisses = 0;
        state.constructionMisses = 0;
        if (kind.flat){
            state.rideDryRounds = 0;
            state.growthRecoveryPending = false;
            state.lastRideMonth = date.monthsElapsed;
        }
        if (kind.cat === 'rollercoaster' && opened!==false){
            state.coasterSearchRounds = 0;
            state.lastCoasterMonth = date.monthsElapsed;
        }
    }

    // Opening phase is a soft growth target, never a new scenario constraint or quota.
    // Use placement passes only: maintenance, pricing and research rounds must not
    // accidentally consume the alternating ride/extended-search turn.
    function growthRideTurn(s, hasEligibleRide){
        var o = engines.scenario.scenarioObjective();
        return o.type !== 'monthlyFoodIncome' && state.profile === 2 && hasEligibleRide && s.openRides > 0 && state.placementPass > 0 && state.placementPass % 2 === 0 && (s.month >= 1 || state.placementPass >= 4) && engines.scenario.ratingRisk() !== 2;
    }

    function fastRecoveryRound(starter, atmOnly){
        return !starter && !atmOnly && state.placementPass > 0 &&
            state.placementPass % 2 === (state.recoveryStartsFirst ? 1:0) &&
            (state.growthRecoveryPending || state.rideDryRounds >= 2 || state.noSiteRounds >= 2 ||
                state.profile === 2 && (date.monthsElapsed < 3 || state.constructionMisses >= 1 || state.coasterSearchRounds >= 1));
    }

    function noteCoasterSearch(possible, allowed){
        if (possible && allowed)state.coasterSearchRounds = Math.min(1000, state.coasterSearchRounds + 1);
    }

    function rideGrowthPriority(build){
        return !!(build && build.construction && build.kind.flat && (build.recoveryPriority || state.profile === 2 && state.placementPass % 3 !== 0 && (state.rideDryRounds >= 2 || state.coasterSearchRounds >= 2 || date.monthsElapsed < 3 && build.kind.cat === 'rollercoaster')));
    }

    function growthCadenceText(){
        return 'Growth: placement pass ' + state.placementPass + ' | ride search misses ' + state.rideDryRounds + ' | coaster searches since build ' + state.coasterSearchRounds + ' | failed-growth recovery ' + (state.growthRecoveryPending ? 'pending':'clear') + ' | layout seed ' + (state.layoutSeed || 'not started') + ' | last AI attraction ' + (state.lastRideMonth === null ? 'none this session':'month ' + (state.lastRideMonth + 1)) + ' | last AI coaster ' + (state.lastCoasterMonth === null ? 'none this session':'month ' + (state.lastCoasterMonth + 1));
    }

    // Stable random preferences, not fresh randomness per scoring call. The
    // seed belongs to this park; reloading it keeps the same personality.
    function ensureLayoutSeed(){
        if (!state.layoutSeed && !state.dry){
            state.layoutSeed = 1 + Math.floor(Math.random() * 4294967295);
            engines.parkStorage.persistPark();
        }
        return state.layoutSeed;
    }

    function hashMultiply(a, b){
        return ((a & 65535) * (b & 65535) + (((a >>> 16) * (b & 65535) + (a & 65535) * (b >>> 16)) << 16)) | 0;
    }

    function layoutNoise(seed, label){
        if (!seed)return 0;
        var h = seed >>> 0;
        label = String(label);
        for (var i = 0; i < label.length; i++)h = hashMultiply(h ^ label.charCodeAt(i), 16777619) >>> 0;
        h ^= h >>> 16;
        h = hashMultiply(h, 0x7feb352d);
        h ^= h >>> 15;
        h = hashMultiply(h, 0x846ca68b);
        h ^= h >>> 16;
        return (h >>> 0) / 4294967295 * 2 - 1;
    }

    function flatVarietyBias(k, pass, seed){
        return k.flat && !k.tracked ? layoutNoise(seed, 'type:' + k.type + ':' + pass) * 26:0;
    }

    function flatSiteVariety(k, site, z, pass, seed){
        return k.flat && !k.tracked ? layoutNoise(seed, 'site:' + k.type + ':' + engines.coordinates.key(site.origin) + ':' + site.dir + ':' + z + ':' + pass) * 12:0;
    }

    function flatDirection(root, pass, seed){
        return seed ? Math.min(3, Math.floor((layoutNoise(seed, 'direction:' + engines.coordinates.key(root) + ':' + pass) + 1) * 2)):0;
    }

    function flatRecoveryChoices(items, pass, seed){
        return items.filter(function(it){
            return it.kind.flat && !it.kind.tracked && it.priority < 5;
        }).sort(function(a, b){
            // Mix similarly practical footprints; don't make one fixed cheapest
            // attraction the only option whenever a recovery pass is necessary.
            var aa = engines.designShortlist.footprintArea(a.kind, a.design), ba = engines.designShortlist.footprintArea(b.kind, b.design);
            return (b.priority || 0) - (a.priority || 0) || Math.floor(aa / 8) - Math.floor(ba / 8) || engines.buildPriority.compareBuild(a, b) || flatVarietyBias(b.kind, pass, seed) - flatVarietyBias(a.kind, pass, seed);
        }).slice(0, 6);
    }

    function recoveryNeedsFlat(s, starter, atmOnly){
        return fastRecoveryRound(starter, atmOnly) && (state.growthRecoveryPending || state.rideDryRounds >= 2 || state.noSiteRounds >= 2 || state.constructionMisses >= 1 || s.month > 0 && (state.lastRideMonth === null || s.month > state.lastRideMonth));
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        ensureLayoutSeed: ensureLayoutSeed,
        fastRecoveryRound: fastRecoveryRound,
        flatDirection: flatDirection,
        flatRecoveryChoices: flatRecoveryChoices,
        flatSiteVariety: flatSiteVariety,
        flatVarietyBias: flatVarietyBias,
        growthCadenceText: growthCadenceText,
        growthRideTurn: growthRideTurn,
        layoutNoise: layoutNoise,
        markGrowthRecovery: markGrowthRecovery,
        noteBuiltPlacement: noteBuiltPlacement,
        noteCoasterSearch: noteCoasterSearch,
        notePlacementRound: notePlacementRound,
        recoveryNeedsFlat: recoveryNeedsFlat,
        rideGrowthPriority: rideGrowthPriority
    });
}
