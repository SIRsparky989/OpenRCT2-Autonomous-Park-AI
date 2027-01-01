/*
 * Autonomous Park AI v0.22.0 – observation/roundMonitor
 * Observation and logging of decisions, alternatives and results.
 * Explicit dependencies: config, mainWindow, monitorWindow, panelFramework, parkState, runtimeJobs
 * Private variables and functions remain in this motor closure.
 */
function createRoundMonitorMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Observer: records actual rule inputs, alternatives, selections and engine callbacks.
    // No observer action changes the park or the ranking of candidates.
    function beginRound(s, manual) {
        var r = {id:state.cycles, tick:date.ticksElapsed, mode:manual || state.dry ? 'ANALYSE':'LIVE',
            profile:engines.config.PROFILES[state.profile].name, decision:[], events:[], outcome:'Evaluating', choice:'Pending'};
        state.history.push(r);
        if (state.history.length > 40)state.history.shift();
        if (state.follow){
            state.viewedRound = r.id;
            state.monitorPage = 0;
        }
        return r;
    }

    function latestRound(){
        return state.history.length ? state.history[state.history.length - 1]:null;
    }

    function event(r, phase, msg){
        if (!r)return;
        r.events.push(phase + ': ' + String(msg));
        if (r.events.length > 400)r.events.shift();
        if (!engines.runtimeJobs.slicedRuntime || !state.busy || date.ticksElapsed % 12 === 0 && r._monitorTick !== date.ticksElapsed){
            r._monitorTick = date.ticksElapsed;
            if (state.monitor && state.follow && state.monitorMode === 1 && r === latestRound())state.monitorPage = Math.max(0, Math.ceil(engines.monitorWindow.wrapMonitor(r.events).length / engines.panelFramework.monitorRows) - 1);
            engines.monitorWindow.refreshMonitor();
        }
    }

    function outcome(r, value){
        if (r){
            r.outcome = value;
            engines.monitorWindow.refreshMonitor();
        }
    }

    function position(args){
        return typeof args.x === 'number' && typeof args.y === 'number' ? ' at tile ' + args.x / 32 + ',' + args.y / 32:'';
    }

    function quoteText(q){
        return q && typeof q.cost === 'number' ? engines.config.money(q.cost):'cost not reported';
    }

    function log(s) {
        state.log.unshift(String(s));
        if (state.log.length > 30) state.log.pop();
        console.log('[Park AI] ' + s);
        engines.mainWindow.refresh();
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        beginRound: beginRound,
        event: event,
        latestRound: latestRound,
        log: log,
        outcome: outcome,
        position: position,
        quoteText: quoteText
    });
}
