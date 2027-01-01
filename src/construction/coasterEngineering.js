/* Translate verified native design evidence into construction targets.
 * Exact ratings remain authoritative; geometry/telemetry statistics are
 * descriptive targets, NOT predicted native excitement scores. */
function createCoasterEngineeringMotor(engines,registerInitializer){
    "use strict";
    var state,revision=-1,generation=-1,index={},profiles={},featureCache=[],feedback=null;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function features(d){
        if(!d||!d.steps||!d.steps.length||d.openTrack)return null;
        for(var i=0;i<featureCache.length;i++)if(featureCache[i].d===d&&featureCache[i].steps===d.steps)return featureCache[i].f;
        var c=engines.courseQuality.courseStats(d.steps);
        if(c.missing)return null;
        var drops=c.dropUnits.slice().sort(function(a,b){return b-a;});
        // native Z units, not absolute world height; 16 units = 1.5 m.
        var f=[c.maxDrop,drops[1]||0,c.drops,c.gravityRises,Math.round(c.flatRatio*1000),d.steps.length,c.bankedTurns];
        featureCache.push({d:d,steps:d.steps,f:f});if(featureCache.length>64)featureCache.shift();return f;
    }
    function good(rv,type){return rv&&rv[0]>=([4,87,95].indexOf(type)>=0?400:550)&&rv[1]<=950&&rv[2]<=700;}
    function median(xs){if(!xs.length)return 0;xs=xs.slice().sort(function(a,b){return a-b;});return xs[Math.floor((xs.length-1)/2)];}
    function family(type){return type===99?52:type;}
    function rebuild(){
        index={};profiles={};
        if(!state.globalLearning)return;
        var db;try{db=engines.globalMemory.snapshot();}catch(e){return;}
        var endorsements={},lessonContext=engines.trainingAcademy.environment();
        (db.teachings||[]).forEach(function(t){if(t.context===lessonContext&&t.label==='learn'&&t.ratings&&!engines.globalMemory.ratingEvidence(t.ratings,false).hard)endorsements[t.layout]=true;});
        function entry(type){return index[type]||(index[type]={good:[],bad:[],weak:[],runs:[],layouts:{},legacy:{},nativeDrops:[],nativeCounts:[]});}
        Object.keys(db.layouts).forEach(function(k){
            var row=db.layouts[k],type=Number(k.split(':')[0]),e=entry(type);
            if(!row.geometry)return;
            var scores=Object.keys(row.fingerprints).filter(function(s){return s!=='physics'&&s.indexOf('terrain:')!==0;}).map(function(s){return s.split(':').map(Number);});
            if(scores.some(function(rv){return good(rv,type);})&&row.good>0||endorsements[k])e.good.push(row.geometry);
            else if(row.bad>0){e.bad.push(row.geometry);if(scores.some(function(rv){return rv[0]<400&&rv[1]<950;}))e.weak.push(row.geometry);}
        });
        // The existing player renovation journal retains actual track sequence
        // geometry. Its older canonical format does not preserve chain flags:
        // use known drops and piece counts, never infer unpowered airtime.
        try{
            var lessons=context.sharedStorage.get('autonomousParkAI.renovationLessons.v1');
            (lessons&&lessons.schema===1&&Array.isArray(lessons.lessons)?lessons.lessons.slice(-80):[]).forEach(function(l){
                var v=l.after;if(!l.verifiedFreshRatings||!v||v.openTrack||v.mode!==1||!good(v.rating,v.rideType)||typeof v.track!=='string')return;
                var e=entry(v.rideType);if(e.legacy[v.track])return;e.legacy[v.track]=true;
                var rows=v.track.split('|');if(rows.length<8||rows.length>1600)return;
                var steps=rows.map(function(t){var a=t.split(':').map(Number);return a.length===5&&a.every(Number.isFinite)?{type:a[4],lift:false}:null;});
                if(steps.some(function(t){return !t;}))return;
                var start=steps.findIndex(function(t){return engines.trackLibrary.stationPiece(t.type);});if(start>=0)steps=steps.slice(start).concat(steps.slice(0,start));
                var g=features({steps:steps});if(!g)return;g=g.slice();g[3]=0;
                if(!e.good.some(function(f){return f[0]===g[0]&&f[1]===g[1]&&f[5]===g[5];}))e.good.push(g);
            });
        }catch(e){}
        // Native stat observations from earlier versions already carry measured
        // highest drop and drop count. Join by layout, not observation count.
        try{
            var seen={};engines.intelligenceEvidence.read().rows.forEach(function(r){
                if(!good(r.rating,r.type)||seen[r.layout])return;seen[r.layout]=true;var e=entry(r.type);
                (r.requirements||[]).forEach(function(v){
                    if(v.state!=='measured'||!Number.isFinite(v.actual)||v.actual<0)return;
                    if(v.metric==='highest_drop_height'&&v.actual<=200)e.nativeDrops.push(v.actual/.09375);
                    if(v.metric==='number_of_drops'&&v.actual<=100)e.nativeCounts.push(v.actual);
                });
            });
        }catch(e){}
        if(state.useTelemetry&&db.telemetry)Object.keys(db.telemetry.records).forEach(function(k){
            var row=db.telemetry.records[k],e=entry(Number(k.split(':')[0])),id=k.split(':').slice(0,4).join(':');
            if(!row.complete||!good(row.ratings,Number(k.split(':')[0]))||row.gTicks<row.ticks*.75||e.layouts[id])return;
            e.layouts[id]=true;e.runs.push(row);
        });
    }
    function profile(type){
        if(state.globalLearning&&(generation!==state.generation||revision!==engines.globalMemory.revision||feedback!==state.useTelemetry+':'+engines.trainingAcademy.environment())){
            // load() may initialise the storage but does not increment its revision.
            rebuild();generation=state.generation;revision=engines.globalMemory.revision;feedback=state.useTelemetry+':'+engines.trainingAcademy.environment();
        }
        if(state.globalLearning&&profiles[type])return profiles[type];
        var a=state.globalLearning&&index[type], fallback=state.globalLearning&&index[type===99?52:type===52?99:-1], examples=a&&a.good.length?a.good:fallback&&fallback.good||[], runs=a&&a.runs.length?a.runs:fallback&&fallback.runs||[];
        var range=engines.trackGeometry.coasterHeightRange(family(type)),pr=engines.trackGeometry.trackProfile(type);
        var cap=engines.nativeCapabilities.nativeCapability(type),small=!!(pr.mouse||[4,54,94,95].indexOf(type)>=0||cap&&cap.support<=10);
        var drop=Math.max(median(examples.map(function(f){return f[0];})),median(a&&a.nativeDrops||[])),second=median(examples.map(function(f){return f[1];}));
        var pieces=median(examples.map(function(f){return f[5];})),measuredPieces=median(runs.map(function(r){return r.distinct;}));
        // Historical telemetry can guide scale immediately, but it does not
        // contain vertical geometry; never infer a precise drop from speed.
        var result={samples:examples.length,contextSamples:a?a.nativeDrops.length:0,telemetry:runs.length,small:small,drop:Math.max(small?64:range[0]*16,Math.round(drop*.78)),second:Math.max(small?24:48,Math.round(second*.70)),
            pieces:Math.max(small?18:32,Math.min(140,Math.round(Math.max(pieces*.75,measuredPieces*.7)))),flat:examples.length?Math.min(650,median(examples.map(function(f){return f[4];}))+100):550,
            rises:Math.max(1,Math.min(4,median(examples.map(function(f){return f[3];})))),
            dropsTarget:Math.max(2,Math.min(5,Math.round(median(a&&a.nativeCounts||[])*.7))),weak:a?a.weak.slice(-12):[],speed:median(runs.map(function(r){return r.maxSpeed;})),air:median(runs.map(function(r){return r.airTicks/Math.max(1,r.moving);})),bad:a?a.bad.length:0};
        if(state.globalLearning)profiles[type]=result;return result;
    }
    function liftTarget(kind,h,seed){
        if(kind.cat!=='rollercoaster'||state.profile!==2||engines.scenario.guestPreference().gentle||park.getFlag('forbidHighConstruction'))return h;
        var p=profile(kind.type),cap=engines.nativeCapabilities.nativeCapability(kind.type);
        var desired=Math.ceil(p.drop/16)+(seed%3);
        // Legal per-piece support is evaluated by the site/terrain motors, not
        // treated as an excitement target. Keep a smaller search branch.
        if(seed%4===3)desired=h;
        return Math.max(h,Math.min(cap&&cap.support?Math.max(h,cap.support-3):28,28,desired));
    }
    function estimate(kind,d){
        if(!d||kind.cat!=='rollercoaster')return {score:0,known:false,reject:false};
        var a=engines.globalMemory.assess(kind.type,d),p=profile(kind.type),f=features(d),rv=engines.coasterStrategy.reference(d);
        if(a.reject)return {score:-200,reject:true,known:false,reason:'measured rejected layout'};
        var teacher=engines.trainingAcademy.assess(kind.type,d);
        if(teacher.reject)return {score:-200,reject:true,known:false,reason:teacher.reason};
        var launch=engines.launchQuality.evaluate(kind,d);
        if(launch.reject)return {score:-200,reject:true,known:false,reason:launch.reason};
        if(!f)return {score:launch.score+teacher.score,reject:false,known:a.proven===true,profile:p};
        var refGood=engines.coasterStrategy.referenceEligible(kind,d);
        // Measured layouts which were repeatedly poor get a comparable-scale
        // penalty. A novel course is still allowed to explore.
        var scale=Math.min(1.25,f[0]/p.drop),secondary=Math.min(1.2,f[1]/p.second),length=Math.min(1.1,f[5]/p.pieces);
        var val=scale*65+secondary*38+length*22+Math.min(f[3],p.rises)*7-Math.max(0,f[4]-p.flat)*.14;
        if(f[0]<p.drop*.5&&f[1]<p.second*.8)val-=40;
        if(p.air>.025&&f[3]===0)val-=25;
        if(f[2]<p.dropsTarget)val-=12*(p.dropsTarget-f[2]);
        if(!a.proven&&p.weak.some(function(w){return f[0]<=w[0]&&f[1]<=w[1]&&f[5]<=w[5];}))val-=15;
        return {score:Math.round((val-75)*[.35,.65,1][state.profile])+teacher.score,reject:false,known:refGood||a.proven===true,features:f,profile:p};
    }
    function siteGate(kind,d,site,z,budget,cost,context){
        var e=estimate(kind,d);
        if(e.reject)return {ok:false,reason:e.reason,score:e.score};
        if(!e.features||state.profile!==2||engines.scenario.guestPreference().gentle||park.getFlag('forbidHighConstruction'))return {ok:true,score:e.score,reason:'special / restricted / other style'};
        var p=e.profile,f=e.features;if(e.known)return {ok:true,score:e.score,reason:'positive reference or measured evidence'};
        var roomy=context&&context.sampled&&context.room>=17&&context.relief<64;
        if(!roomy&&site&&site.origin&&Number.isFinite(z)){
            // XYZ reach, including raised/sunken opportunities. Keep reads bounded.
            var space=engines.constructionSpace.opportunity({origin:site.origin,dir:site.dir||0,z:z});
            roomy=space.blocked<=1&&space.level>=5;
        }
        var funded=park.getFlag('noMoney')||Number.isFinite(budget)&&Number.isFinite(cost)&&budget>=Math.max(cost*2,40000);
        var ambitious=roomy&&funded&&!p.small;
        if(ambitious&&[52,99,102].indexOf(kind.type)>=0&&!d.library){
            var rise=0,primary=0;
            d.steps.forEach(function(t){
                var seg=engines.trackGeometry.descriptor(t.type);
                if(t.lift&&seg){rise+=Math.max(0,seg.endZ-seg.beginZ);primary=Math.max(primary,rise);}else rise=0;
            });
            if(primary<Math.max(112,p.drop*.65)){e.score-=25;engines.learningDecisionAudit.note(kind.type,d,'penalty','wooden lift below learned ambition; native test allowed');}
        }
        // Reward more substantial courses when land and funding allow it.
        // These are estimated rating deficits, not native legality checks.
        var needs=engines.rideRequirements.assess(kind.type,d,null);
        var belowNative=needs.some(function(r){return (r.metric==='highest_drop_height'||r.metric==='number_of_drops')&&r.met===false;});
        if(ambitious&&belowNative){e.score-=25;engines.learningDecisionAudit.note(kind.type,d,'penalty','estimated native rating requirement not met; native test allowed');}
        if(f[0]<p.drop*.72||f[1]<p.second*.65||f[5]<p.pieces*.70||f[4]>Math.max(700,p.flat+160)){
            engines.learningDecisionAudit.note(kind.type,d,'penalty','below learned size preference (still eligible)');
            return {ok:true,score:e.score-20,reason:'below learned size preference; alternative allowed',features:f,profile:p};
        }
        return {ok:true,score:e.score,reason:ambitious?'learned ambition met':'contextual compact exploration',features:f,profile:p};
    }
    function summary(type){var p=profile(type);return 'Engineering '+type+' | '+p.samples+' native geometric examples | '+p.contextSamples+' measured drop records | '+p.telemetry+' verified runs | target drop '+(p.drop*.09375).toFixed(1)+'m | second '+(p.second*.09375).toFixed(1)+'m | '+p.pieces+' pieces';}
    return Object.freeze({features:features,profile:profile,liftTarget:liftTarget,estimate:estimate,siteGate:siteGate,summary:summary});
}
