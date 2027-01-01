/*
 * Autonomous Park AI v0.22.0 – core/backgroundScheduler
 * Owns background scheduler responsibilities.
 * Explicit dependencies: designCache, landSearchState, libraryJobs, roundMonitor, runtimeJobs
 * Private variables and functions remain in this motor closure.
 */
function createBackgroundSchedulerMotor(engines, registerInitializer) {
    "use strict";

    var backgroundTurn;
    var planningBackgroundCount;
    var backgroundCursor;
    var state, generation=-1,epoch=-1,lastRun={},debt=0,lastYield=-99999;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function sync(){
        if(generation!==state.generation||epoch!==state.epoch){
            generation=state.generation;epoch=state.epoch;lastRun={};debt=0;lastYield=-99999;
        }
    }
    function activeLanes(){
        return [
            {id:0,on:engines.runtimeJobs.slicedRuntime&&engines.landSearchState.backgroundPending()},
            {id:1,on:engines.runtimeJobs.slicedRuntime&&!!engines.designCache.designJob},
            {id:2,on:!!engines.libraryJobs.libraryJobs.length}
        ].filter(function(a){return a.on;});
    }
    // Allocate cooperative work according to the number of active jobs and
    // observed slice cost, rather than a fixed profile/land-specific modulo.
    // Always give foreground at least one slice between background yields.
    function shouldYield(){
        sync();var n=activeLanes().length,now=date.ticksElapsed;
        if(!n){debt=0;return false;}
        var penalty=engines.workScheduler.perf.last>8?.65:1;
        debt=Math.min(2,debt+n/(n+2)*penalty);
        if(debt<1||now-lastYield<=1)return false;
        debt-=1;lastYield=now;return true;
    }

    function backgroundPending(){
        return !!(engines.libraryJobs.libraryJobs.length || engines.runtimeJobs.slicedRuntime && (engines.designCache.designJob||engines.landSearchState.backgroundPending()));
    }

    function pumpBackground(){
        sync();var active=activeLanes();
        if(!active.length)return;
        // Oldest waiting eligible lane first; rotate ties. Completed or disabled
        // lanes use no slice at all. No priority based on ownership or mode.
        var off=backgroundCursor++%3;
        active.sort(function(a,b){
            return (lastRun[a.id]===undefined?-Infinity:lastRun[a.id])-(lastRun[b.id]===undefined?-Infinity:lastRun[b.id])||
                (a.id-off+3)%3-(b.id-off+3)%3;
        });
        var turn=active[0].id;lastRun[turn]=date.ticksElapsed;
        if(turn===0){engines.landSearchState.pump();return;}
        if(turn===1){
            try{engines.designCache.pumpDesign();}
            catch(e){engines.designCache.designJob=null;engines.roundMonitor.log('Design search error: '+String(e));}
            return;
        }
        try{engines.libraryJobs.pumpLibrary();}
        catch(e){engines.libraryJobs.clearLibraryJobs();engines.roundMonitor.log('Library indexing error: '+String(e));}

    }

    registerInitializer(589, function () {
        backgroundTurn = false;
    });

    registerInitializer(590, function () {
        planningBackgroundCount = 0;
    });

    registerInitializer(591, function () {
        backgroundCursor = 0;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        backgroundPending: backgroundPending,
        get backgroundTurn() { return backgroundTurn; },
        set backgroundTurn(value) { backgroundTurn = value; },
        get planningBackgroundCount() { return planningBackgroundCount; },
        set planningBackgroundCount(value) { planningBackgroundCount = value; },
        pumpBackground: pumpBackground,
        shouldYield: shouldYield
    });
}
