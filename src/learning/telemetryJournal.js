/* Park-local identity for accepted measurements only. No names added to global memory. */
function createTelemetryJournalMotor(engines,registerInitializer){
    "use strict";
    var KEY='autonomousParkAI.telemetryJournal.v1';
    function store(){return context.getParkStorage('Autonomous Park AI');}
    function read(){var v=store().get(KEY);if(v==null)return [];if(v.schema!==1||!Array.isArray(v.runs))throw new Error('Unsupported local measurement journal');return JSON.parse(JSON.stringify(v.runs.slice(-32)));}
    function record(r,d,row){
        try{
            var runs=read();
            var layout=engines.globalMemory.layoutKey(r.type,d);
            if(runs.some(function(v){return v.rideId===r.id&&v.layout===layout&&v.tick===date.ticksElapsed&&v.data.complete===row.complete;}))return true;
            runs.push({ride:String(r.name||''),rideId:r.id,type:r.type,layout:layout,tick:date.ticksElapsed,data:row});
            store().set(KEY,{schema:1,runs:runs.slice(-32)});return true;
        }catch(e){engines.roundMonitor.log('Local measurement journal not saved: '+String(e));}
    }
    function freshFor(r,d,started,rv){
        if(!r||!d||!Number.isFinite(started)||!rv)return null;
        var layout=engines.globalMemory.layoutKey(r.type,d);
        if(!layout)return null;
        try{
            var rows=read();
            for(var i=rows.length-1;i>=0;i--){
                var v=rows[i],m=v.data;
                if(v.rideId===r.id&&v.type===r.type&&v.layout===layout&&v.tick>=started&&v.tick<=date.ticksElapsed&&m&&m.complete&&m.mode===r.mode&&
                    Array.isArray(m.ratings)&&m.ratings.join(':')===rv.join(':'))return v;
            }
        }catch(e){}
        return null;
    }
    return Object.freeze({read:read,record:record,freshFor:freshFor});
}
