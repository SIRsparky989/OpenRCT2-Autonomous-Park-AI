/*
 * v0.22.3 – learning trace. Audit only: never consumed by planning or ratings.
 * A separate local store, independent from the persistent learning database.
 */
function createLearningTraceMotor(engines, registerInitializer) {
    "use strict";
    var state, KEY='autonomousParkAI.learningTrace.v1', MAX_BUILDS=120, MAX_ORIGINS=2000;
    registerInitializer(7.5,function(){state=engines.parkState.state;});

    function active(){
        return state.globalLearning && !state.dry && engines.lifecycle.supported();
    }
    function load(){
        var v=context.sharedStorage.get(KEY);
        if(v===undefined||v===null)return {schema:1,next:0,origins:{},builds:[]};
        if(v.schema!==1||!v.origins||typeof v.origins!=='object'||Array.isArray(v.origins)||
            !Array.isArray(v.builds)||!Number.isInteger(v.next)||v.next<0||v.next>=9007199254740991)throw new Error('Unsupported trace format');
        // Never mutate objects owned by the native storage API.
        return JSON.parse(JSON.stringify(v));
    }
    function save(v){context.sharedStorage.set(KEY,v);}
    function originKey(type,seq){return type+':'+seq;}
    function knownOrigins(v,type,seq){
        var a=v.origins[originKey(type,seq)];
        return a&&Array.isArray(a.sources)?a.sources.slice():[];
    }
    // Called with only motifs actually considered by the existing learning motor.
    // Prior versions/imports did not retain per-layout attribution: unknown remains unknown.
    function observe(type,layout,keys,source){
        try{
            if(!active()||!keys.length||['player','existing','ai','ai-native'].indexOf(source)<0)return;
            var v=load(),changed=false;
            keys.forEach(function(k){
                var id=originKey(type,k), row=v.origins[id]||(v.origins[id]={sources:[],examples:[]});
                if(row.sources.indexOf(source)<0){row.sources.push(source);changed=true;}
                if(!row.examples.some(function(x){return x.layout===layout&&x.source===source;})){
                    row.examples.push({layout:layout,source:source});
                    if(row.examples.length>8)row.examples.shift();
                    changed=true;
                }
            });
            var all=Object.keys(v.origins);
            if(all.length>MAX_ORIGINS){all.slice(0,all.length-MAX_ORIGINS).forEach(function(k){delete v.origins[k];});changed=true;}
            if(changed)save(v);
        }catch(e){/* diagnostics must never interfere with learning */}
    }

    function contains(steps,seq){
        for(var i=0;i+seq.length<=steps.length;i++){
            var ok=true;
            for(var j=0;j<seq.length;j++)if(steps[i+j].lift||steps[i+j].type!==seq[j]){ok=false;break;}
            if(ok)return true;
        }
        return false;
    }
    function capture(kind,design,stage){
        try{
            if(!active()||!kind||kind.cat!=='rollercoaster'||!design||!Array.isArray(design.steps))return null;
            var v=load(),matches=[],bias=engines.globalMemory.motifBias(kind.type,design.steps,matches);
            function evidence(m){
                var id=originKey(kind.type,m.seq), o=v.origins[id];
                return {seq:m.seq,quality:m.quality,samples:m.samples,bias:m.bias,start:m.start,
                    knownSources:knownOrigins(v,kind.type,m.seq),examples:o&&Array.isArray(o.examples)?o.examples.slice():[]};
            }
            var declared=[],features=Array.isArray(design.features)?design.features:[];
            features.forEach(function(name){
                if(typeof name!=='string'||!/^observed course [0-9]+(?:-[0-9]+){2,7}$/.test(name))return;
                var seq=name.slice(16).split('-').map(Number), k=seq.join(',');
                if(contains(design.steps,seq)&&!declared.some(function(a){return a.seq===k;}))
                    declared.push({seq:k,knownSources:knownOrigins(v,kind.type,k)});
            });
            var eligible=state.trackCreativity&&!engines.scenario.guestPreference().gentle;
            return {stage:stage||'construction-start',type:kind.type,layout:engines.globalMemory.layoutKey(kind.type,design),
                signature:String(design.signature||''),park:String(park.name||''),capturedAt:Date.now(),tick:date.ticksElapsed,
                profile:state.profile,imported:!!design.nativeImport,creativeScoringEnabled:!!eligible,
                // Recomputed now, not claimed to be the original comparative planner score.
                liveTelemetryBias:engines.globalMemory.telemetryScore(kind.type,design),
                ratingRequirementBias:engines.rideRequirements.score(kind,design),
                rawMotifBias:bias,scaledMotifBias:eligible?bias*[.18,.55,1][state.profile]:0,
                selectedGeneratorMacros:declared.slice(0,32),matchCount:matches.length,
                scoringMatches:matches.slice(0,32).map(evidence),
                originCoverage:'Observed since trace was introduced; earlier/imported origins may be unknown'};
        }catch(e){return null;}
    }
    function complete(initial,kind,asset){
        try{
            if(!active()||!asset||!asset.design||!initial)return;
            var d=asset.design,layout=engines.globalMemory.layoutKey(asset.type,d);
            var row=initial;
            if(layout!==initial.layout||String(d.signature||'')!==initial.signature){
                row=capture(kind,d,'completion-recheck-after-design-change');
                if(!row)return;
            }
            var v=load(), id=String(Date.now())+':'+String(++v.next)+':'+row.layout;
            row.id=id;row.rideId=asset.id;row.rideName=String(asset.name||'');row.built=asset.built;
            row.completedAt=Date.now();row.results=[];
            v.builds.push(row);
            if(v.builds.length>MAX_BUILDS)v.builds.splice(0,v.builds.length-MAX_BUILDS);
            save(v);
            asset.learningTraceId=id;
        }catch(e){/* ownership and construction always remain independent */}
    }
    function result(asset,design,rv,physics){
        try{
            if(!active()||!asset||!asset.learningTraceId||!design)return;
            if(!physics&&(!Array.isArray(rv)||rv.length!==3||rv.some(function(x){return !Number.isFinite(x)||x<0||x>=32767;})))return;
            var v=load(),row=v.builds.filter(function(x){return x.id===asset.learningTraceId;})[0];
            if(!row||row.rideId!==asset.id||row.type!==asset.type||row.built!==asset.built||
                row.layout!==engines.globalMemory.layoutKey(asset.type,design))return;
            var key=physics?'physics':rv.join(':');
            if(row.results.some(function(r){return r.key===key;}))return;
            var e=engines.globalMemory.ratingEvidence(rv,physics,false,asset.type);
            row.results.push({key:key,ratings:physics?null:rv.slice(),physics:!!physics,bad:e.bad,hard:e.hard,score:e.score,at:Date.now()});
            if(row.results.length>32)row.results.shift();
            save(v);
        }catch(e){/* trace errors can never change a review or demolition */}
    }
    return Object.freeze({observe:observe,capture:capture,complete:complete,result:result});
}
