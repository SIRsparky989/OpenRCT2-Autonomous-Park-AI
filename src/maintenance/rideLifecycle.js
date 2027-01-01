/* v0.23.0: closed AI-built track rides need explicit, bounded test follow-up.
 * Never reopen a crash or a player ride via this normal lifecycle. */
function createRideLifecycleMotor(engines, registerInitializer){
    "use strict";
    // Window lookup is optional (headless/older clients). We conservatively
    // defer native ride edits while any ride construction window is active.
    function editorActive(){
        if(typeof ui==='undefined'||typeof ui.getWindow!=='function')return false;
        var names=['rideconstruction','rideConstruction','ride_construction'];
        for(var i=0;i<names.length;i++)try{if(ui.getWindow(names[i]))return true;}catch(e){}
        return false;
    }
    function editorError(message){
        return /construction (window|mode)|currently constructing|being built|editing|editor|verbouw|bouwmodus|in aanbouw/i.test(String(message||''));
    }
    function testEligible(a,r,lease){
        return !!(a&&r&&r.status==='closed'&&!editorActive()&&!a.retire&&!a.repairProtected&&!a.repairJournal&&!a.failureObserved&&
            !engines.incidentRecovery.holds(r.id)&&!engines.incidentRecovery.broken(r)&&engines.rideQuality.emptyRide(r)&&
            (!a.reviewed||a.mixCounted!==true&&a.customers===0)&&((a.lifecycleTests||0)<3||lease===true&&(a.lifecycleTests||0)===3)&&engines.assetOwnership.stillOwned(a,r));
    }
    function freefallRecovery(a,r){
        return !!(a&&r&&[42,75,86].indexOf(r.type)>=0&&a.design&&a.design.openTrack&&!a.repairJournal&&!a.repairProtected&&
            engines.rideQuality.emptyRide(r)&&engines.assetOwnership.stillOwned(a,r));
    }
    return Object.freeze({testEligible:testEligible,freefallRecovery:freefallRecovery,editorActive:editorActive,editorError:editorError});
}
