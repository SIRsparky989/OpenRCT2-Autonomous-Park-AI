/*
 * Autonomous Park AI v0.22.0 – core/workScheduler
 * Time sliced work, continuations and performance counters.
 * Explicit dependencies: coordinates, designCache, mapSurvey, parkState
 * Private variables and functions remain in this motor closure.
 */
function createWorkSchedulerMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var buildContinuation;
    var planningContinuation;
    var PLAN_PENDING;
    var WORK_YIELD;
    var planningWork;
    var perf;

    function schedulePlanning(fn){
        planningContinuation = {fn:fn, epoch:state.epoch, generation:state.generation};
        state.busy = true;
        engines.progressWatchdog.scheduled();
    }

    function cancelPlanning(){
        if (planningContinuation || engines.progressWatchdog.planningOwned()){
            planningContinuation = null;
            if(!buildContinuation)state.busy = false;
            engines.mapSurvey.tileCache = null;
            engines.designCache.activeDesign = null;
        }
        engines.progressWatchdog.completed();
    }

    function workCell(k){
        if (!planningWork)return {};
        var m = planningWork.memo;
        k = (planningWork.prefix || "") + k;
        if (!m[k]){
            workCheck();
            m[k] = {};
        }
        return m[k];
    }

    function workCheck(){
        // Replaying the prefix of a resumed search can already cost 4 ms on a
        // phone. Guarantee ONE new unit per slice instead of yielding forever
        // at the exact same checkpoint. Remaining work stays time-bounded.
        if (planningWork){
            if (planningWork.units >= 32 || planningWork.units > 0 && Date.now() - planningWork.started >= 4)throw WORK_YIELD;
            planningWork.units++;
        }
    }

    function workOnce(k, fn){
        if (!planningWork)return fn();
        var v = workCell(k);
        if (!v.done){
            v.value = fn();
            v.done = true;
        }
        return v.value;
    }

    function startWork(){
        return {memo:Object.create(null), units:0, started:0};
    }

    function resumeWork(w, phase, fn){
        var before = Date.now();
        w.started = before;
        w.units = 0;
        w.terrainTick = null;
        planningWork = w;
        try{
            return {done:true, value:fn()};
        }catch (e){
            if (e !== WORK_YIELD)throw e;
            return {done:false};
        }finally{
            planningWork = null;
            perf.slices++;
            perf.last = Date.now() - before;
            perf.peak = Math.max(perf.peak, perf.last);
            if (perf.last > 8)perf.over++;
            perf.phase = phase;
        }
    }

    function tileListKey(a){
        return a.map(engines.coordinates.key).join(';');
    }

    registerInitializer(334, function () {
        buildContinuation = null;
    });

    registerInitializer(336, function () {
        planningContinuation = null;
    });

    registerInitializer(350, function () {
        PLAN_PENDING = {};
    });

    registerInitializer(351, function () {
        WORK_YIELD = {};
    });

    registerInitializer(352, function () {
        planningWork = null;
    });

    registerInitializer(353, function () {
        perf = {slices:0,peak:0,last:0,over:0,phase:'idle'};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        get buildContinuation() { return buildContinuation; },
        set buildContinuation(value) { buildContinuation = value; },
        cancelPlanning: cancelPlanning,
        get perf() { return perf; },
        set perf(value) { perf = value; },
        get PLAN_PENDING() { return PLAN_PENDING; },
        get planningContinuation() { return planningContinuation; },
        set planningContinuation(value) { planningContinuation = value; },
        get planningWork() { return planningWork; },
        set planningWork(value) { planningWork = value; },
        resumeWork: resumeWork,
        schedulePlanning: schedulePlanning,
        startWork: startWork,
        tileListKey: tileListKey,
        get WORK_YIELD() { return WORK_YIELD; },
        workCell: workCell,
        workCheck: workCheck,
        workOnce: workOnce
    });
}
