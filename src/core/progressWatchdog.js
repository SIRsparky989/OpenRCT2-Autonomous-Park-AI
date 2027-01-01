/* Proposal ownership and orphan recovery. Never release an unacknowledged
 * native action, construction or rollback merely because a timer expired. */
function createProgressWatchdogMotor(engines,registerInitializer){
    "use strict";
    var state,lease=null,nativeWait=null,note='';
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function reset(){lease=null;nativeWait=null;note='';}
    function planningOwned(){return !!(lease&&lease.epoch===state.epoch&&lease.generation===state.generation);}
    function scheduled(){
        if(!planningOwned())lease={epoch:state.epoch,generation:state.generation,round:state.cycles};
        nativeWait=null;
    }
    function completed(){lease=null;nativeWait=null;}
    function pump(){
        if(!engines.lifecycle.supported())return;
        if(lease&&!planningOwned())lease=null;
        if(planningOwned()&&state.busy&&!engines.workScheduler.planningContinuation&&
            !engines.workScheduler.buildContinuation&&!engines.workScheduler.planningWork){
            var r=engines.roundMonitor.latestRound();
            // The async proposal was abandoned before the native dispatcher.
            // No native action or rollback is owned by this lease.
            engines.workScheduler.cancelPlanning();
            if(r&&r.id===state.cycles&&r.choice==='Pending'){
                r.choice='Deferred orphaned proposal';
                r.decision=['Planner did not return a result or continuation; no action executed.'];
                engines.roundMonitor.event(r,'WATCHDOG','Orphaned proposal safely released');
                engines.roundMonitor.outcome(r,'Planning recovered');
            }
            state.lastTick=date.ticksElapsed;
            state.decision=note='Watchdog: orphaned proposal recovered';
            engines.roundMonitor.log(note);
            return;
        }
        if(!state.busy){if(!engines.workScheduler.planningContinuation)lease=null;nativeWait=null;return;}
        if(planningOwned()){nativeWait=null;return;}
        // Native callback or journal might still complete later. Warn, do not
        // clear busy or permit another native transaction to overlap it.
        var now=date.ticksElapsed;
        if(!nativeWait||nativeWait.generation!==state.generation||nativeWait.round!==state.cycles||now<nativeWait.tick)
            nativeWait={generation:state.generation,round:state.cycles,tick:now,warned:false};
        if(!context.paused&&!nativeWait.warned&&now-nativeWait.tick>=4096){
            nativeWait.warned=true;note='Watchdog: native work prolonged; protected, not unlocked';
            engines.roundMonitor.event(engines.roundMonitor.latestRound(),'WATCHDOG',note);
            engines.roundMonitor.log(note);
        }
    }
    function status(){return note;}
    return Object.freeze({reset:reset,planningOwned:planningOwned,scheduled:scheduled,completed:completed,pump:pump,status:status});
}
