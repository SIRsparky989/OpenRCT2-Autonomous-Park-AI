/*
 * Autonomous Park AI v0.22.0 – paths/corridorState
 * Owns corridor state responsibilities.
 * Explicit dependencies: buildVolume, landSearchState, parkState, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createCorridorStateMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var corridorPending;
    var growthNote;

    function corridorPurpose(items){
        if (items.length && items.every(function(a){
            return engines.buildVolume.waterOnlyTrack(a.kind);
        }))return 'water-only';
        return items.some(function(a){
            return !a.kind.flat;
        }) ? 'facilities':items.some(function(a){
            return a.kind.cat === 'rollercoaster';
        }) ? 'coasters':'rides';
    }

    function resetCorridor(preserveLand){
        corridorPending = null;
        if(!preserveLand)engines.landSearchState.resetSearch();
        growthNote = '';
    }

    function corridorWork(items){
        var purpose = corridorPurpose(items);
        if (!corridorPending || corridorPending.epoch !== state.epoch || corridorPending.generation !== state.generation ||
        corridorPending.profile !== state.profile || corridorPending.purpose !== purpose || state.cycles - corridorPending.cycle > 24){
            corridorPending = {work:engines.workScheduler.startWork(), epoch:state.epoch, generation:state.generation, profile:state.profile, purpose:purpose, cycle:state.cycles};
        }
        return corridorPending.work;
    }

    registerInitializer(430, function () {
        corridorPending = null;
    });

    registerInitializer(431, function () {
        growthNote = '';
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        get corridorPending() { return corridorPending; },
        set corridorPending(value) { corridorPending = value; },
        corridorWork: corridorWork,
        get growthNote() { return growthNote; },
        set growthNote(value) { growthNote = value; },
        resetCorridor: resetCorridor
    });
}
