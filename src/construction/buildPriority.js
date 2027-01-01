/*
 * Autonomous Park AI v0.22.0 – construction/buildPriority
 * Owns build priority responsibilities.
 * Explicit dependencies: config, nativeCapabilities, parkState, rideDemand, scenario
 * Private variables and functions remain in this motor closure.
 */
function createBuildPriorityMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Coaster tiers are a soft preference, not new ride eligibility rules.
    // Virginia Reel retains its native gentle category in the catalog.
    function coasterTier(k){
        if (k.cat !== 'rollercoaster')return - 1;
        var c = engines.nativeCapabilities.nativeCapability(k.type);
        if (!c)return 1;
        return c.heartline || c.tight && !c.wide || c.support <= 15 ? 0:c.inversions || c.vertical || c.support >= 30 ? 2:1;
    }

    function styleBias(k){
        var sc = engines.scenario.scenarioBuildBias(k)+engines.scenarioLearning.bias(k);
        if (state.profile === 2){
            var tier = coasterTier(k), extra = tier >= 0 && engines.scenario.scenarioBuildPriority(k, false) === null ? [0, 4, 8][tier]:0;
            return sc + ({rollercoaster:100, thrill:55, water:25, gentle: - 25, shop:0}[k.cat] || 0) + extra;
        }
        return sc + (k.cat === 'thrill' || k.advanced ? engines.config.PROFILES[state.profile].thrillBias:0);
    }

    function buildPriority(kind, essential){
        if (essential && engines.scenario.ratingRisk())return 6;
        var sc = engines.scenario.scenarioBuildPriority(kind, essential);
        if (sc !== null)return sc;
        if (state.profile !== 2)return 0;
        if (essential)return 5;
        if (kind.cat === 'rollercoaster')return 4;
        return {thrill:3, water:2, gentle:1}[kind.cat] || 0;
    }

    function varietyPriority(kind, count, base){
        return engines.rideDemand.flexibleTrack(kind) ? base + (count === 0 ? .8:count === 1 ? .4:Math.max( - .25, - .05 * (count - 2))):kind.flat && count > 0 ? - 1:base;
    }

    function compareBuild(a, b){
        return (b.priority || 0) - (a.priority || 0) || b.score - a.score;
    }

    function preferCourseSite(candidate, best){
        if (!best)return true;
        // A rotating experimental lane can actually win, not just appear in
        // the search list. Never jump ahead of a different ride priority,
        // important services or a different type's scenario preference.
        if(candidate.kind&&best.kind&&candidate.kind.cat==='rollercoaster'&&candidate.kind.type===best.kind.type&&candidate.priority===best.priority&&state.placementPass%3!==0&&!!candidate.experiment!==!!best.experiment)return !!candidate.experiment;
        // The estimated course score is already in the normal score. Do not
        // veto the experiment again through a higher-ranked shape threshold.
        return compareBuild(candidate, best) < 0;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        buildPriority: buildPriority,
        coasterTier: coasterTier,
        compareBuild: compareBuild,
        preferCourseSite: preferCourseSite,
        styleBias: styleBias,
        varietyPriority: varietyPriority
    });
}
