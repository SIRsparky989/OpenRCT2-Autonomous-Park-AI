/* Anonymous contextual observations. Separate bounded journal; never replaces track learning. */
function createIntelligenceEvidenceMotor(engines,registerInitializer){
    "use strict";
    var state,KEY='autonomousParkAI.intelligence.v1';
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function read(){var v=context.sharedStorage.get(KEY);if(v===undefined||v===null)return {schema:1,rows:[]};if(v.schema!==1||!Array.isArray(v.rows))throw new Error('Unsupported intelligence journal');return JSON.parse(JSON.stringify(v));}
    function observe(r,d,steps,source){
        if(!state.globalLearning||state.dry||!engines.lifecycle.supported()||!r||!d||!engines.nativeTrackReader.freshMeasurement(r)||(!state.rideStatRequirements&&!state.proximityAnalysis))return false;
        try{
            var rating=engines.rideQuality.rating(r);if(!rating||rating[0]<=0||rating[1]<=0)return false;
            var req=state.rideStatRequirements?engines.rideRequirements.assess(r.type,d,r):[],prox=state.proximityAnalysis?engines.proximityAnalysis.observe(steps,r.id):null;
            if(state.rideStatRequirements)engines.rideRequirements.observe(r.type,d,r);
            if(!req.length&&!prox)return false;
            var row={type:r.type,layout:engines.globalMemory.layoutKey(r.type,d),mode:r.mode,source:source,rating:rating,requirements:req,proximity:prox};
            var v=read(),key=JSON.stringify(row);
            if(v.rows.some(function(x){return JSON.stringify(x)===key;}))return false;
            v.rows.push(row);if(v.rows.length>160)v.rows.splice(0,v.rows.length-160);
            context.sharedStorage.set(KEY,v);return true;
        }catch(e){return false;}
    }
    function report(){try{var v=read();return ['Retained contextual observations: '+v.rows.length+' / 160','Anonymous verified rating context; correlation, not causation.','Journal is separate from the existing portable track-learning backup.'].concat(v.rows.slice(-12).reverse().map(function(x){return 'Type '+x.type+' | '+x.source+' | E/I/N '+x.rating.map(function(n){return (n/100).toFixed(2);}).join('/')+' | requirements '+(x.requirements||[]).filter(function(q){return q.met===true;}).length+'/'+(x.requirements||[]).length+(x.proximity?' | surroundings: track '+x.proximity.track+' water '+x.proximity.water+' scenery '+x.proximity.scenery:'');}));}catch(e){return ['Context journal unavailable: '+String(e)];}}
    return Object.freeze({read:read,observe:observe,report:report});
}
