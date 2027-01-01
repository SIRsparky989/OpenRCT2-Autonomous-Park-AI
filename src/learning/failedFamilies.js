/*
 * Autonomous Park AI v0.22.0 – learning/failedFamilies
 * Owns failed families responsibilities.
 * Explicit dependencies: courseQuality, parkState
 * Private variables and functions remain in this motor closure.
 */
function createFailedFamiliesMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var failedFamilyRevision;

    function rememberFailedFamily(type, signature, m, c){
        c = c || engines.courseQuality.courseFromMetrics(m);
        if (!c || c.missing || !c.drops && !c.actualTurns && !c.inversions)return;
        var key = type + ':' + signature;
        if (state.failedFamilies[key])return;
        state.failedFamilies[key] = {type:type, signature:signature, course:c};
        failedFamilyRevision++;
        var keys = Object.keys(state.failedFamilies);
        if (keys.length > 96)delete state.failedFamilies[keys[0]];
    }

    function migrateFailedFamilies(){
        Object.keys(state.designArchive).forEach(function(t){
            var r = state.rejectedLayouts[t] || {};
            (state.designArchive[t] || []).forEach(function(a){
                if (a.metrics && (r[a.signature] || r[a.metrics.canonical]))rememberFailedFamily( + t, a.signature, a.metrics);
            });
        });
    }

    function failedFamilyMatch(type, d, m){
        if (d.openTrack)return false;
        var c = m.course || (m.course = engines.courseQuality.courseStats(d.steps));
        if (c.missing)return false;
        return Object.keys(state.failedFamilies).some(function(k){
            var r = state.failedFamilies[k], o = r.course;
            if (!o || r.type !== type)return false;
            if (o.perimeter && c.perimeter && o.drops <= 1 && c.drops <= 1 && !o.inversions && !c.inversions)return true;
            if (c.substantial > o.substantial || c.drops > o.drops || c.gravityRises > o.gravityRises || c.inversions > o.inversions)return false;
            return c.turnKey === o.turnKey && c.drops === o.drops && c.inversions === o.inversions && (c.eventKey === o.eventKey || r.type === type && c.gravityRises === o.gravityRises);
        });
    }

    // A lifetime failed-family registry survives calendar changes, demolition,
    // type changes and reloads. Failed exact IDs are preserved separately.
    registerInitializer(290, function () {
        failedFamilyRevision = 0;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        failedFamilyMatch: failedFamilyMatch,
        get failedFamilyRevision() { return failedFamilyRevision; },
        set failedFamilyRevision(value) { failedFamilyRevision = value; },
        migrateFailedFamilies: migrateFailedFamilies,
        rememberFailedFamily: rememberFailedFamily
    });
}
