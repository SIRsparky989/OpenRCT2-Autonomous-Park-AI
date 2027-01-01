/*
 * Autonomous Park AI v0.22.0 – management/parkControl
 * Owns park control responsibilities.
 * Explicit dependencies: parkState, scenario
 * Private variables and functions remain in this motor closure.
 */
function createParkControlMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function parkPlan(s){
        if (!state.autonomous || !state.parkControl)return null;
        var goal = engines.scenario.scenarioObjective();
        if (goal.status === 'failed')return null;
        if (!s.open && s.openRides > 0 && ((goal.type === 'guestsBy' || goal.type === 'guestsAndRating') && engines.scenario.ratingRisk(goal) < 2 || map.rides.some(function(r){
            return (r.classification === 'stall' || r.classification === 'facility') && r.status === 'open';
        })))return {action:'parksetparameter', args:{parameter:1, value:0}, score:150, label:'Open park: ride and shop ready'};
        if (s.open && s.openRides === 0 && s.guests === 0 && goal.type !== 'guestsBy' && goal.type !== 'guestsAndRating')return {action:'parksetparameter', args:{parameter:0, value:0}, score:150, label:'Close empty park: prepare attractions'};
        return null;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        parkPlan: parkPlan
    });
}
