/* Preventive maintenance: native inspection settings, actual breakdown flags,
 * and mechanic workload. Do not repair rides with a cheat or rewrite flags. */
function createPreventiveMaintenanceMotor(engines,registerInitializer){
    "use strict";
    var state, retry={},gen=-1;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function reset(){retry={};gen=state.generation;}
    function activeRides(){return map.rides.filter(function(r){return r.classification==='ride'&&(r.status==='open'||r.status==='testing'||engines.incidentRecovery.broken(r)||engines.incidentRecovery.holds(r.id));});}
    function mechanicTarget(s,base){
        if(!state.preventiveMaintenance||!state.selfReview)return base;
        var rides=activeRides(),known=rides.filter(function(r){return typeof r.reliability==='number'||typeof r.flags==='number';});
        if(!known.length)return base;
        var broken=known.filter(engines.incidentRecovery.broken).length,due=known.filter(function(r){return engines.incidentRecovery.flag(r,8);}).length,
            fragile=known.filter(function(r){return typeof r.reliability==='number'&&r.reliability<70;}).length;
        return Math.max(base,Math.ceil(rides.length/5),Math.ceil(broken+due/2+fragile/4));
    }
    function target(r){
        if(typeof r.inspectionInterval!=='number'||typeof r.reliability!=='number')return null;
        if(engines.incidentRecovery.broken(r)||engines.incidentRecovery.holds(r.id))return 0;
        var risk=(100-r.reliability)+Math.max(0,Number(r.downtime)||0)*1.5+(engines.incidentRecovery.flag(r,8)?10:0);
        if(Number.isFinite(r.rideTime))risk+=Math.min(10,r.rideTime/30);
        if(risk>=35)return 0;
        if(risk>=18)return 1;
        if(risk>=10)return 2;
        return null; // respect player settings for healthy rides
    }
    function plan(){
        if(!state.preventiveMaintenance||!state.autonomous||!state.selfReview||!state.staffing||state.dry)return null;
        if(gen!==state.generation)reset();
        var rides=activeRides();
        for(var i=0;i<rides.length;i++){
            var r=rides[i],t=target(r);
            if(t===null||r.inspectionInterval<=t||retry[r.id]>date.ticksElapsed)continue;
            return {preventive:true,action:'ridesetsetting',args:{ride:r.id,setting:5,value:t},rideType:r.type,built:r.buildDate,
                label:'Preventive inspection: '+r.name+' every '+([10,20,30][t])+' min',score:255,reason:'Reliability '+r.reliability+'% | downtime '+r.downtime+'% | native repair workload'};
        }
        return null;
    }
    function run(p){
        var gen0=state.generation,ep=state.epoch,round=engines.roundMonitor.latestRound();
        state.busy=true;
        function alive(){return gen0===state.generation&&ep===state.epoch&&state.running&&state.preventiveMaintenance&&state.autonomous&&state.selfReview&&state.staffing&&!state.dry&&engines.lifecycle.supported()&&!context.paused;}
        function valid(){var r=engines.assetOwnership.findRide(p.args.ride),t=r&&target(r);return r&&r.type===p.rideType&&r.buildDate===p.built&&t!==null&&t===p.args.value&&r.inspectionInterval>t;}
        function done(ok,msg){if(gen0!==state.generation)return;if(ep!==state.epoch){engines.lifecycle.finish();return;}
            retry[p.args.ride]=date.ticksElapsed+(ok?1024:256);state.decision=msg;engines.roundMonitor.event(round,ok?'INSPECTION OK':'INSPECTION DEFERRED',msg);engines.roundMonitor.outcome(round,ok?'Completed':'Deferred');engines.lifecycle.finish();}
        if(!alive()||!valid()){done(false,'Inspection target changed');return;}
        try{context.queryAction(p.action,p.args,function(q){
            if(!alive()){done(false,'Inspection interrupted');return;}
            if(!valid()||!engines.actionGateway.validResult(q)||(!park.getFlag('noMoney')&&(!Number.isSafeInteger(q.cost)||q.cost>0&&park.cash-q.cost<engines.reserves.cashReserve()))){done(false,'Inspection quote rejected');return;}
            context.executeAction(p.action,p.args,function(res){
                if(!alive()){done(false,'Inspection interrupted');return;}
                var r=engines.assetOwnership.findRide(p.args.ride),ok=engines.actionGateway.validResult(res)&&r&&r.inspectionInterval===p.args.value;
                if(ok)state.actions++;done(ok,ok?p.label:'Inspection modification not verified');
            });
        });}catch(e){done(false,String(e));}
    }
    return Object.freeze({mechanicTarget:mechanicTarget,plan:plan,run:run});
}
