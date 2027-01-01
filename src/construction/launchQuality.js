/* Open-track quality uses native geometry and verified results, not a closed-
 * circuit scoring shortcut. Explicit special-purpose rides retain their rules. */
function createLaunchQualityMotor(engines,registerInitializer){
    "use strict";
    var state,rev=-1,db=null,byShape={},profiles={};
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function sequence(d){
        var tokens=[];
        engines.layoutOriginality.orderedTrack(d).forEach(function(t){
            var v=(engines.trackLibrary.stationPiece(t.type)?1:t.type)+':'+Number(!!t.lift);
            if(tokens[tokens.length-1]!==v)tokens.push(v);
        });
        return tokens;
    }
    function plainSpike(d){
        var seq=sequence(d).map(function(x){return Number(x.split(':')[0]);});
        return d.openTrack&&seq.length>=4&&seq.every(function(t){return [0,1,4,5,6,7,8,9,10,11,12,13,14,15,126,128].indexOf(t)>=0;})&&seq.indexOf(1)>=0;
    }
    function family(type,d){
        var seq=sequence(d);
        // Same geometry family across ordinary powered-launch coaster types.
        // Do not collapse purpose-built vertical towers or distinct modes.
        return (d.openTrack&&plainSpike(d)?'spike':String(type))+'|'+(d.openTrack?d.operatingMode:'c')+'|'+seq.join(',');
    }
    function cache(){
        if(rev===engines.globalMemory.revision&&db)return;
        byShape={};profiles={};db=null;
        try{db=engines.globalMemory.snapshot();Object.keys(db.layouts).forEach(function(k){
            var a=db.layouts[k],p=k.split(':'),s=p.slice(1).join(':'),x=byShape[s]||(byShape[s]={bad:{},good:false});
            if(a.good)x.good=true;
            if(a.hard&&!a.good&&Object.keys(a.fingerprints).some(function(f){var v=f.split(':').map(Number);return v.length===3&&v[0]<250&&v[1]<150;}))x.bad[p[0]]=true;
        });}catch(e){}
        rev=engines.globalMemory.revision;
    }
    function profile(type,mode){
        var result={samples:0,loop:40,speed:25};
        if(!state.globalLearning||!state.useTelemetry)return result;
        cache();
        if(!db||!db.telemetry)return result;
        var key=type+':'+mode;if(profiles[key])return profiles[key];
        var examples=[],counts={40:0,41:0};
        Object.keys(db.telemetry.records).forEach(function(k){
            var r=db.telemetry.records[k];
            if(Number(k.split(':')[0])!==type||r.mode!==mode||!r.complete||!r.ratings||
                r.ratings[0]<450||r.ratings[1]>1050||r.ratings[2]>700)return;
            examples.push(r.maxSpeed);
            [40,41].forEach(function(t){
                if(Object.keys(r.pairs||{}).some(function(p){return p.split(',').map(Number).indexOf(t)>=0;}))counts[t]++;
            });
        });
        // Explicit accepted teacher geometry is a same-type orientation hint
        // even when the exact launch mode has not yet been measured. Do not
        // transfer operation speeds between different modes.
        (db.teachings||[]).forEach(function(t){
            if(t.type!==type||t.label!=='learn'||!t.ratings||t.ratings[0]<450||t.ratings[1]>950||t.ratings[2]>700)return;
            var seq=String(t.family||'').split('|')[2]||'';
            [40,41].forEach(function(v){if(seq.split(',').some(function(k){return Number(k.split(':')[0])===v;}))counts[v]+=3;});
        });
        result.loop=counts[41]>counts[40]?41:40;
        if(examples.length){
            examples.sort(function(a,b){return a-b;});
            result.samples=examples.length;result.loop=counts[41]>counts[40]?41:40;
            // Measured peak speed is a guide, not the native operation setting.
            // Clamp to the geometric energy/head search range.
            result.speed=Math.max(24,Math.min(27,Math.round(examples[Math.floor((examples.length-1)/2)]/(2.25*1.609344))));
        }
        return profiles[key]=result;
    }
    function launched(mode){return [2,3,4,23,35,36].indexOf(mode)>=0;}
    function portfolio(){
        var v={launch:0,circuit:0};
        (map.rides||[]).forEach(function(r){
            if(r.classification!=='ride')return;
            var k=engines.inventory.catalogKind(r.type);if(!k||k.cat!=='rollercoaster')return;
            if(launched(r.mode))v.launch++;else if(Number.isInteger(r.mode))v.circuit++;
        });return v;
    }
    function varietyBias(kind,d,mix){
        if(!d||kind.cat!=='rollercoaster')return 0;
        var cap=engines.nativeCapabilities.nativeCapability(kind.type),isLaunch=!!d.openTrack||launched(d.operatingMode);
        if(!cap)return 0;
        // A purpose-built launch-only coaster remains legal and attractive.
        // Ordinary dual-mode types choose launch more sparingly when the park
        // already has many of them; no hard ratio or forced bad circuit.
        if(isLaunch&&(!cap.circuit||kind.type===90||kind.type===101))return 0;
        var surplus=Math.max(0,2*mix.launch-mix.circuit),scale=[.65,.85,1][state.profile]||1;
        if(!isLaunch)return Math.round(Math.min(65,surplus*16)*scale);
        return Math.round((mix.launch===0&&mix.circuit>=3?15:-15-Math.min(155,surplus*45))*scale);
    }
    function inversionCapable(kind){
        return [[6,40,15],[6,41,15],[58,61],[61,58]].some(function(seq){
            return engines.nativeCapabilities.nativeMacroAllowed(kind,engines.trackGeometry.macro(seq,[],'inversion',0));
        });
    }
    function evaluate(kind,d){
        if(!d||!d.openTrack||!Array.isArray(d.steps)||kind.cat!=='rollercoaster')return {score:0,reject:false};
        var c=engines.nativeCapabilities.nativeCapability(kind.type),special=c&&c.groups&&c.groups.reverseFreefall;
        if(special)return {score:0,reject:false};
        var mode=d.operatingMode,inv=d.steps.filter(function(t){return engines.trackGeometry.inversionPiece(t.type);}).length,
            bent=d.steps.filter(function(t){var x=engines.trackGeometry.descriptor(t.type);return x&&((x.endDirection&3)!==(x.beginDirection&3));}).length;
        if([2,3,23,35,36].indexOf(mode)<0)return {score:0,reject:false};
        var key=engines.globalMemory.layoutKey(kind.type,d),known=engines.globalMemory.assess(kind.type,d),safe=engines.coasterStrategy.restricted(),risk=0;
        if(state.globalLearning&&key){
            cache();var x=byShape[key.split(':').slice(1).join(':')];
            if(x&&!x.good&&Object.keys(x.bad).length>=2)risk=40;
        }
        // A measured good design remains eligible. Family rejection still goes
        // through explicit teacher context and hard native results.
        if(known.proven)return {score:35,reject:false};
        var reference=engines.coasterStrategy.reference(d);
        if(d.library&&!d.adapted&&reference&&reference[0]>=450&&reference[1]>=150&&reference[1]<=950&&reference[2]<=700)return {score:25,reject:false};
        if(!safe&&inversionCapable(kind)&&!inv)return {score:-200,reject:true,reason:'Unverified inversion-capable launch lacks inversions; seek looped / compact or circuit alternative'};
        return {score:inv*35+Math.min(3,bent)*9-(plainSpike(d)?30:0)-risk,reject:false};
    }
    return Object.freeze({sequence:sequence,plainSpike:plainSpike,family:family,profile:profile,inversionCapable:inversionCapable,evaluate:evaluate,portfolio:portfolio,varietyBias:varietyBias});
}
