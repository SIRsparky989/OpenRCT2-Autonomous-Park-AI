/* Per-ride measured customer delta; no fabricated hourly capacity. */
function createThroughputAnalysisMotor(engines,registerInitializer){
    "use strict";
    var state,records={},cursor=0,generation=-1;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function reset(){records={};cursor=0;generation=state.generation;}
    function pump(){
        if(!state.throughputAnalysis)return;if(generation!==state.generation)reset();
        try{var rides=map.rides,n=rides.length,now=date.ticksElapsed;
            for(var i=0;i<Math.min(n,8);i++){
                var r=rides[(cursor+i)%n],id=r.id,identity=[r.type,r.buildDate,r.name].join(':'),count=r.totalCustomers,price=Array.isArray(r.price)?r.price.join(':'):'';
                if(!Number.isFinite(count)||r.status!=='open'||r.brokenDown===true||engines.incidentRecovery.broken(r)||Number.isFinite(r.downtime)&&r.downtime>=20){delete records[id];continue;}
                var prev=records[id];if(!prev||prev.identity!==identity||prev.price!==price||count<prev.count||now<prev.tick){records[id]={identity:identity,name:r.name,tick:now,count:count,price:price,baseline:0,low:0,delta:null};continue;}
                var dt=now-prev.tick;if(dt<512)continue;var delta=count-prev.count,rate=delta*512/dt;
                prev.low=prev.baseline>=5&&rate<prev.baseline*.55?prev.low+1:0;
                if(!prev.low)prev.baseline=prev.baseline?prev.baseline*.75+rate*.25:rate;
                prev.tick=now;prev.count=count;prev.delta=delta;prev.dt=dt;prev.rate=rate;
            }cursor=n?(cursor+Math.min(n,8))%n:0;
            if(Object.keys(records).length>n+32){var ids={};rides.forEach(function(r){ids[r.id]=true;});Object.keys(records).forEach(function(k){if(!ids[k])delete records[k];});}
        }catch(e){}
    }
    function advice(r,slot,feedback){if(!state.throughputAnalysis||!r||slot!==0||!feedback)return false;
        var a=records[r.id],bad=r.classification==='ride'?feedback.bad:feedback.shopBad;
        return !!(a&&a.identity===[r.type,r.buildDate,r.name].join(':')&&a.price===(r.price||[]).join(':')&&a.low>=2&&date.ticksElapsed-a.tick<=2048&&bad&&bad[r.id]>=2);
    }
    function windowEstimate(r){
        if(!state.throughputAnalysis||generation!==state.generation||!r)return null;
        var a=records[r.id],now=date.ticksElapsed;
        // 9600 ticks is the native recent-customer window; this is a rate
        // extrapolation from our sampled interval, not the native history.
        return a&&a.identity===[r.type,r.buildDate,r.name].join(':')&&a.price===(r.price||[]).join(':')&&Number.isFinite(a.rate)&&now>=a.tick&&now-a.tick<=2048?Math.max(0,a.rate*9600/512):null;
    }
    function report(){if(!state.throughputAnalysis)return ['OFF'];if(generation!==state.generation)reset();return ['ON | measured cumulative customers per tick interval','Only sustained decline plus price complaints supports lower prices.'].concat(Object.keys(records).slice(0,40).map(function(k){var a=records[k];return (a.name||'#'+k)+': '+(a.delta===null?'awaiting interval':a.delta+' customers / '+a.dt+' ticks | low windows '+a.low);}));}
    return Object.freeze({reset:reset,pump:pump,advice:advice,windowEstimate:windowEstimate,report:report});
}
