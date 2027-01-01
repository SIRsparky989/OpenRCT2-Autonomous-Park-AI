/* Read-only learning is independent of park planning. Protect the actual
 * target of a live native transaction (including recovery and queue work). */
function createLearningAccessMotor(engines,registerInitializer){
    "use strict";
    var state,job=null;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function begin(plan){
        var id=plan.args&&plan.args.ride;
        if(!Number.isInteger(id)&&plan.asset)id=plan.asset.id;
        if(!Number.isInteger(id)&&plan.incident)id=plan.incident.id;
        if(!Number.isInteger(id)&&plan.queueResize)id=plan.id;
        // Pricing never changes the track; one unrelated ride is safe too.
        job={generation:state.generation,id:Number.isInteger(id)?id:null};
    }
    function finish(){job=null;}
    function known(){return !!(job&&job.generation===state.generation);}
    function blocked(r){
        if(!r)return true;
        var a=state.ownedRides[r.id];
        if(state.incomplete===r.id||a&&(a.repairProtected||a.repairJournal)||engines.incidentRecovery.holds(r.id))return true;
        if(!state.busy)return false;
        if(engines.progressWatchdog.planningOwned())return false;
        // Unknown native work (e.g. direct executor) is not presumed safe.
        return !known()||job.id===r.id;
    }
    function playerAction(r){
        if(!r)return false;
        if(!state.busy||engines.progressWatchdog.planningOwned())return !blocked(r);
        // Only clearly unrelated actions can be attributed to the player.
        return known()&&job.id!==r.id&&!blocked(r);
    }
    return Object.freeze({begin:begin,finish:finish,blocked:blocked,playerAction:playerAction});
}
