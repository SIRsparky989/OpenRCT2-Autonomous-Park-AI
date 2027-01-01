/* Identify player-created/edited tracks without ever taking their ownership.
 * New native actions during an AI transaction are deliberately ambiguous.
 */
function createPlayerTrackObserverMotor(engines, registerInitializer) {
    "use strict";
    var state, generation=-1, initial={}, edits={}, revision=0, unknownRevision=0, changed={}, initialized=false;
    registerInitializer(7.5,function(){state=engines.parkState.state;});

    function reset(){
        generation=state.generation; initial={}; edits={}; initialized=false; revision=0; unknownRevision=0; changed={};
    }
    function snapshot(){
        if(generation!==state.generation)reset();
        if(initialized || !engines.lifecycle.supported())return;
        map.rides.forEach(function(r){initial[r.id]=true;});initialized=true;
    }
    function observe(e){
        if(!engines.lifecycle.supported()||state.dry||!e||e.isClientOnly===true||!engines.actionGateway.validResult(e.result))return;
        if(generation!==state.generation)reset();
        snapshot();
        var action=e.action,args=e.args||{},id=action==='ridecreate'&&e.result?e.result.ride:args.ride;
        if(['ridecreate','trackplace','trackremove','tracksetbrakespeed','trackrepair','ridesetsetting','ridesetvehicle','ridevehicle','ridedemolish','rideentranceexitplace','rideentranceexitremove'].indexOf(action)<0)return;
        var rev=++revision;
        // An unknown ride ID must invalidate in-flight geometry rather than
        // silently allow a mixture of pre/post-edit segments.
        if(!Number.isInteger(id)){unknownRevision=rev;return;}
        changed[id]={revision:rev,tick:date.ticksElapsed};
        if(action==='ridedemolish'){delete edits[id];delete initial[id];return;}
        if(!state.observeTracks||!engines.learningAccess.playerAction(engines.assetOwnership.findRide(id)))return;
        if(['ridecreate','trackplace','trackremove'].indexOf(action)>=0)edits[id]={revision:rev,tick:date.ticksElapsed};
    }
    function info(id){
        snapshot();
        var e=edits[id],c=changed[id];
        return {source:e?'player':initial[id]?'existing':'unclassified',
            revision:Math.max(c?c.revision:0,unknownRevision), tick:c?c.tick:-999999};
    }
    return Object.freeze({reset:reset,snapshot:snapshot,observe:observe,info:info});
}
