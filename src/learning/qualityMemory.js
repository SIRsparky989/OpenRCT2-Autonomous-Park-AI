/*
 * Autonomous Park AI v0.22.0 – learning/qualityMemory
 * Owns quality memory responsibilities.
 * Explicit dependencies: failedFamilies, growthPolicy, layoutOriginality, parkState, parkStorage
 * Private variables and functions remain in this motor closure.
 */
function createQualityMemoryMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function qualityHeld(k){
        var h = k && state.qualityHistory[k.type];
        return !!(k && k.cat !== 'rollercoaster' && h && date.monthsElapsed < h.untilMonth);
    }

    function qualityHoldText(k){
        var h = state.qualityHistory[k.type];
        return h ? h.count + ' recent rejected tests; alternate coaster layouts remain eligible' : 'no recent quality rejection';
    }

    function recordQualityRejection(a, reason){
        if (!a || a.cat !== 'rollercoaster' || a.qualityHoldRecorded)return;
        a.qualityHoldRecorded = true;
        var m = date.monthsElapsed, h = state.qualityHistory[a.type], count = h && m - h.lastMonth <= 6 ? Math.min(3, (h.count || 0) + 1):1;
        state.qualityHistory[a.type] = {count:count, lastMonth:m, untilMonth:m, lastReason:String(reason), signature:a.design && a.design.signature || ''};
        state.alternativeChecks = {};
        if (a.design && a.design.steps && !a.design.openTrack)engines.failedFamilies.rememberFailedFamily(a.type, a.design.signature, engines.layoutOriginality.layoutMetrics(a.design));
        engines.growthPolicy.markGrowthRecovery();
        state.trace.push('QUALITY EXPLORE ' + a.type + ' | ' + qualityHoldText({type:a.type}));
        engines.parkStorage.persistPark();
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        qualityHeld: qualityHeld,
        qualityHoldText: qualityHoldText,
        recordQualityRejection: recordQualityRejection
    });
}
