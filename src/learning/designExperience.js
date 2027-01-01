/*
 * Autonomous Park AI v0.22.0 – learning/designExperience
 * Owns design experience responsibilities.
 * Explicit dependencies: layoutOriginality, parkState
 * Private variables and functions remain in this motor closure.
 */
function createDesignExperienceMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function designStats(type, design){
        return state.designs[type + ':' + design.signature] || {n:0, sum:0, fail:0};
    }

    function learn(type, design, score, failed, ride){
        if (!design)return;
        var k = type + ':' + design.signature, v = designStats(type, design);
        v.n++;
        v.sum += score;
        if (failed)v.fail++;
        if (ride && typeof ride.maxLateralGs === 'number' && isFinite(ride.maxLateralGs)){
            var g = Math.abs(ride.maxLateralGs);
            v.lateral = g;
            if (v.lateral > 1.8)state.bankFeedback[type] = true;
        }
        if (ride){
            var f = state.physicsFeedback[type] || (state.physicsFeedback[type] = {});
            if (typeof ride.maxPositiveVerticalGs === 'number' && isFinite(ride.maxPositiveVerticalGs)){
                v.vertical = ride.maxPositiveVerticalGs;
                f.highVertical = v.vertical > 4.5;
            }
            if (typeof ride.maxNegativeVerticalGs === 'number' && isFinite(ride.maxNegativeVerticalGs))v.negative = ride.maxNegativeVerticalGs;
            if (typeof ride.maxSpeed === 'number' && isFinite(ride.maxSpeed))v.speed = ride.maxSpeed;
            if (typeof ride.totalAirTime === 'number' && isFinite(ride.totalAirTime)){
                v.airtime = ride.totalAirTime;
                f.lowAir = ([52, 68, 91, 92].indexOf(type) >= 0) && v.airtime < 1;
            }
        }
        state.designs[k] = v;
        // Only native measured ratings enter global knowledge, never profit or local site failure.
        if(ride){var rv=engines.rideQuality.rating(ride);if(rv){engines.learningTrace.result(state.ownedRides[ride.id],design,rv,false);engines.globalMemory.record(type,design,rv,{source:'ai'});}}
    }

    function goalMatch(d, g){
        if (!g)return true;
        var n = d.inversions || 0, old = g.inversions || 0;
        if (g.direction === 'different'){
            var m = engines.layoutOriginality.layoutMetrics(d);
            return d.hill >= (g.hill || 0) + 2 || d.steps.length >= (g.length || 0) * 1.25 && d.steps.length >= (g.length || 0) + 6 || m.complexity >= (g.complexity || 0) + 8 || m.peaks > (g.peaks || 0) || d.terrainCreative && !g.terrain;
        }
        if (g.direction === 'higher')return g.severe ? d.hill >= Math.min(state.profile === 2 ? 28:10, g.hill + 2) || d.hill >= g.hill && n > old:d.hill > g.hill || n > old;
        if (g.direction === 'lower')return n < old || (n === old && d.hill < g.hill);
        return true;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        designStats: designStats,
        goalMatch: goalMatch,
        learn: learn
    });
}
