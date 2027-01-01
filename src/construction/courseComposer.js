/* Autonomous Park AI v0.26.0 – courseComposer.
 * Section-oriented gravity circuit engineering using native track segments.
 * No predetermined footprint or fixed layout; solve closure from segment geometry.
 * All outputs retain native geometry and explicit teaching safeguards; quality is measured after building.
 */
function createCourseComposerMotor(engines,registerInitializer){
    "use strict";
    var state,cache={};
    registerInitializer(7.5,function(){state=engines.parkState.state;});

    function wooden(kind){return [52,99,102].indexOf(kind.type)>=0;}
    function limited(){return engines.scenario.guestPreference().gentle||park.getFlag('forbidHighConstruction');}
    // h is the number of constant 25-degree pieces. Calculate actual height
    // from native descriptors, including slope transitions, not a guessed tile count.
    function slopeDelta(seq){
        var z=0;
        for(var i=0;i<seq.length;i++){
            var d=engines.trackGeometry.descriptor(seq[i]);
            if(!d)return null;
            z+=d.endZ-d.beginZ;
        }
        return z;
    }
    function climb(h){return [6].concat(Array(h).fill(4),[9]);}
    function descent(h){return [12].concat(Array(h).fill(10),[15]);}
    function ambitions(kind,seed){
        var p=engines.coasterEngineering.profile(kind.type),cap=engines.nativeCapabilities.nativeCapability(kind.type),gentle=engines.scenario.guestPreference().gentle;
        var support=cap&&cap.support>0?cap.support:16;
        var req=engines.rideRequirements.targets(kind.type), minDrop=state.rideStatRequirements?Math.ceil(req.drop/.09375/16)*16:0;
        var base=p.small?64:engines.trackGeometry.coasterHeightRange(kind.type===99?52:kind.type)[0]*16,branch=seed%4;
        if(wooden(kind))base=Math.max(112,base);
        if(!gentle&&!limited())base=Math.max(base,minDrop+16);
        // Keep a branch independent of learned scale, another interpolated,
        // and larger exploratory variants within native support.
        var wish=branch===0?base:branch===1?Math.round((base+p.drop)/2):branch===2?p.drop:Math.max(p.drop,Math.round(base*(wooden(kind)?1.35:1.10)));
        var target=gentle?32:limited()?Math.min(96,wish):Math.max(wooden(kind)?112:48,wish);
        if(state.profile!==2&&!gentle&&!limited())target=Math.max(wooden(kind)?112:48,minDrop+8,Math.round(target*(state.profile===0?.80:.92)));
        // Avoid a single huge hill both on small rides and when native supports
        // suggest a lower envelope. Actual world support/height checks are later.
        var max=Math.min(wooden(kind)||!p.small?28:12,Math.max(1,support-1));
        var h=1;
        while(h<max&&slopeDelta(climb(h))!==null&&slopeDelta(climb(h))<target)h++;
        return {h:h,target:target,second:gentle?16:branch===0?(p.small?24:48):Math.max(24,p.second),small:p.small,restricted:limited(),minimumDrop:minDrop,lengthTarget:state.rideStatRequirements?req.length:0};
    }
    function initial(d,h){return {x:0,y:0,d:d||0,h:h||0,used:{},steps:[],foot:[],names:[],value:0,energy:1000,floor:-320};}
    function straight(n){return engines.trackGeometry.macro(Array(n).fill(0),[],'contour connector',0);}
    function powered(h){var seq=climb(h);return engines.trackGeometry.macro(seq,seq.map(function(_,i){return i;}),'primary lift '+h,12+h);}
    function down(h){return engines.trackGeometry.macro(descent(h),[],'staged drop '+h,10+h);}
    function dropSection(kind,h,steep){
        var normal=down(h),want=slopeDelta(normal.seq);
        if(!steep||h<3||want===null)return normal;
        // Exact 60-degree and 25-degree pieces, if present in this ride's own
        // vocabulary, can achieve the same elevation with a different footprint.
        var fixed=slopeDelta([12,13,14,15]),steepZ=slopeDelta([11]),gentleZ=slopeDelta([10]);
        if(fixed===null||steepZ===null||gentleZ===null||steepZ>=0||gentleZ>=0)return normal;
        for(var v=h;v>=1;v--){
            var u=(want-fixed-v*steepZ)/gentleZ;
            if(u<0||u>h||u%1)continue;
            var seq=[12,13].concat(Array(v).fill(11),[14],Array(u).fill(10),[15]);
            var m=engines.trackGeometry.macro(seq,[],'steeper descent '+h,15+h);
            if(engines.nativeCapabilities.nativeMacroAllowed(kind,m)&&add(kind,initial(0,128),m))return m;
        }
        return normal;
    }
    function learnedSection(kind,seed){
        var pr=engines.trackGeometry.trackProfile(kind.type),ms=engines.trackCreativity.observedMacros(pr),valid=[];
        ms.forEach(function(m){
            // Reuse a short proven *element combination*, never an entire
            // taught layout. Its geometry must close on the original heading
            // and level; real candidate energy/clearance are checked again.
            var q=add(kind,initial(),m);
            if(q&&q.h===0&&q.d===0&&!q.bank&&!q.slope)valid.push(m);
        });
        return valid.length?valid[seed%valid.length]:null;
    }
    function add(kind,n,m){
        return n&&m&&engines.nativeCapabilities.nativeMacroAllowed(kind,m)?engines.trackGeometry.nextTrack(n,m):null;
    }
    function turns(kind,hand,seed,side,high){
        var a=engines.nativeCapabilities.nativeTurns(kind,true),b=engines.nativeCapabilities.nativeTurns(kind,false),list=[],pr=engines.trackGeometry.trackProfile(kind.type);
        if(!a||!b)return [];
        function put(m){if(engines.nativeCapabilities.nativeMacroAllowed(kind,m)&&!list.some(function(q){return q.seq.join(',')===m.seq.join(',');}))list.push(m);}
        if(pr.bank){
            var bank=engines.trackGeometry.macro(hand?[19,45,21]:[18,44,20],[],'banked contour turn',8);
            var wide=engines.trackGeometry.macro(hand?[19,23,21]:[18,22,20],[],'wide banked contour turn',8);
            if((seed+side)%3===1)put(wide);put(bank);put(wide);
        }
        var first=((seed+side)%3===0&&!high)||pr.mouse?a:b;
        put(engines.trackGeometry.macro([first[hand]],[],'native contour turn',2));
        put(engines.trackGeometry.macro([a[hand]],[],'tight contour turn',2));
        put(engines.trackGeometry.macro([b[hand]],[],'wide contour turn',2));
        // Some trials intentionally use mixed banked/plain corners, but the
        // energetic parts prefer native banking when available.
        if(!high&&seed%3===2&&list.length>1){var plain=list.filter(function(m){return m.seq.length===1;})[0];if(plain){list.splice(list.indexOf(plain),1);list.unshift(plain);}}
        return list;
    }
    // Generate turn sequences; six turns give one counter-turn, eight two.
    // Seed varies where the counter-turns occur, mirroring and leg length.
    function hands(seed,count){
        var base=seed%2,other=1-base,out=[],need=(count-4)/2;
        for(var i=0;i<count;i++)out.push(base);
        var at=1+Math.floor(seed/2)%(count-2);
        for(i=0;i<need;i++){out[at]=other;at=(at+2+seed%2)%count;while(out[at]===other&&i+1<need)at=(at+1)%count;}
        return out;
    }
    function footprint(foot){
        var by={},out=[];
        foot.forEach(function(f){
            var k=engines.coordinates.key(f),old=by[k];
            if(!old){old={x:f.x,y:f.y,z:f.z,ds:f.ds.slice()};by[k]=old;out.push(old);}
            else{old.z=Math.min(old.z,f.z);f.ds.forEach(function(d){if(old.ds.indexOf(d)<0)old.ds.push(d);});}
        });
        return out;
    }
    function compose(kind,seed,variant,configured){
        var cap=engines.nativeCapabilities.nativeCapability(kind.type);
        if(!cap||!cap.circuit||kind.cat!=='rollercoaster'||state.trackSource===1)return null;
        var a=configured||ambitions(kind,seed),h=a.h,count=seed%9===8&&!a.small?10:(seed%4===3||a.lengthTarget>=300&&seed%3===2)?8:6,hs=hands(seed,count),leg=[],i,base=initial();
        var station=a.station||2+(seed%3===0?1:0), liftLeg=seed%4===2?1:0, first=liftLeg+1, second=first+1;
        // Try immediate lift-to-drop on the same heading; no mandatory flat crest.
        if(seed%3===1&&!a.restricted){first=liftLeg;second=first+1;}
        for(i=0;i<count;i++)leg.push([]);
        leg[0].push(engines.trackGeometry.macro(Array(station).fill(1),[],'station',0));
        leg[liftLeg].push(powered(h));
        // Either descend on two different headings, or descend in one piece
        // after turning at the crest. Separate elevation changes permit a
        // folded route without a mandatory rectangle or second chain lift.
        var pr=engines.trackGeometry.trackProfile(kind.type);
        var wantsInversion=!a.restricted&&pr.preferInversions&&variant===0&&seed%3!==0&&slopeDelta(climb(h))*.09375>=22;
        var split=!wantsInversion&&h>=4&&seed%3!==0,part=Math.max(1,Math.floor((h-1)*(seed%2?.60:.45)));
        if(split&&Math.max(-slopeDelta(descent(part)),-slopeDelta(descent(h-1-part)))>=(a.minimumDrop||0)&&slopeDelta(climb(h))===-(slopeDelta(descent(part))||0)-(slopeDelta(descent(h-1-part))||0)){
            leg[first].push(dropSection(kind,part,!a.restricted&&seed%4===1));leg[second].push(dropSection(kind,h-1-part,!a.restricted&&seed%4===2));
        }else{split=false;leg[first].push(dropSection(kind,h,!a.restricted&&seed%4>=2));second=first;}
        if(wantsInversion){
            // A legal, flat-to-flat native loop/corkscrew section after the
            // principal drop, never an arbitrary inversion at the lift crest.
            var macros=engines.trackMacros.freeMacros(pr).filter(function(m){
                return m.seq.some(engines.trackGeometry.inversionPiece)&&engines.nativeCapabilities.nativeMacroAllowed(kind,m);
            });
            var start=macros.length?seed%macros.length:0;
            for(var k=0;k<macros.length;k++){
                var m=macros[(start+k)%macros.length],q=add(kind,initial(),m);
                if(q&&q.h===0&&q.d===0&&!q.bank&&!q.slope){leg[second].push(m);break;}
            }
        }
        var airLeg=Math.min(count-2,second+1),airHeight=Math.max(1,Math.min(a.small?2:5,Math.round(a.second/16)-1+(seed%5===4?1:0),Math.floor(h*.55)));
        leg[airLeg].push(engines.trackMacros.airtimeMacro(airHeight));
        if(count>=8&&h>=5&&airLeg+1<count-1)leg[airLeg+1].push(engines.trackMacros.airtimeMacro(Math.max(1,airHeight-1)));
        if(!a.restricted&&seed%3===2&&variant===0){
            var taught=learnedSection(kind,seed);
            if(taught)leg[Math.min(count-1,airLeg+1)].push(taught);
        }
        var dirs=[],corners=[],altitudes=[],dx=0,dy=0,z=0,d=0;
        // Solve exact displacement of the chosen macros independently before
        // laying out the complete course. No assumed tile dimensions or turns.
        for(i=0;i<count;i++){
            dirs.push(d);
            for(var j=0;j<leg[i].length;j++){
                var v=add(kind,initial(d,z),leg[i][j]);if(!v)return null;
                dx+=v.x;dy+=v.y;z=v.h;d=v.d;
            }
            altitudes.push(z);
            var options=turns(kind,hs[i],seed,i,z>16||i>=first&&i<=airLeg);
            if(!options.length)return null;
            var corner=options[(variant===1&&i===((seed+2)%count))?Math.min(1,options.length-1):0],q=add(kind,initial(d,z),corner);
            if(!q||q.h!==z)return null;
            corners.push(corner);dx+=q.x;dy+=q.y;d=q.d;
        }
        if(d!==0||z!==0)return null;
        var lengths=dirs.map(function(){return 0;});
        function solve(delta,axis){
            if(!delta)return true;
            var target=delta>0?-1:1,slots=[];
            dirs.forEach(function(dir,j){if(engines.config.DIRS[dir][axis]===target)slots.push(j);});
            if(!slots.length)return false;
            // Prefer lower connectors to a long flat straight at the lift crest.
            var low=Math.min.apply(null,slots.map(function(j){return altitudes[j];}));
            if(variant!==2)slots=slots.filter(function(j){return altitudes[j]<=low+32;});
            var n=Math.abs(delta),off=(seed+variant+axis)%slots.length;
            if(n%1)return false;
            // Allocate among available legs, not just one long straight.
            for(var j=0;j<n;j++)lengths[slots[(j+off)%slots.length]]++;
            return true;
        }
        if(!solve(dx,0)||!solve(dy,1))return null;
        // Equal opposite slack changes geometry without changing closure;
        // use it sparingly to avoid self-intersection and long station runs.
        if(variant>0){
            var axis=variant%2,plus=dirs.indexOf(axis===0?2:1),minus=dirs.indexOf(axis===0?0:3);
            if(plus>=0&&minus>=0){lengths[plus]+=variant;lengths[minus]+=variant;}
        }
        if(!a.restricted&&a.lengthTarget>=170&&seed%3===2&&variant<2){
            var proto=[];
            for(i=0;i<count;i++){
                leg[i].forEach(function(m){m.seq.forEach(function(t){proto.push({type:t});});});
                corners[i].seq.forEach(function(t){proto.push({type:t});});
                for(j=0;j<lengths[i];j++)proto.push({type:0});
            }
            var approx=engines.rideRequirements.approxLength({steps:proto});
            if(approx!==null&&approx<a.lengthTarget){
                // Add only a bounded pair of opposing connectors after the main
                // drop; alternate directions. Geometry and predicted energy
                // are rechecked below. Variant 2 preserves compact fallback.
                var pairs=Math.min(8,Math.ceil((a.lengthTarget-approx)/8.5));
                for(j=0;j<pairs;j++){
                    var axis=(j+seed)%2,plus=axis===0?2:1,minus=axis===0?0:3;
                    var lowSlot=function(direction){
                        var options=dirs.map(function(d,k){return {d:d,k:k};}).filter(function(v){return v.d===direction&&v.k>=first&&altitudes[v.k]<=32;});
                        options.sort(function(x,y){return lengths[x.k]-lengths[y.k];});
                        return options.length?options[0].k:-1;
                    };
                    var pl=lowSlot(plus),mi=lowSlot(minus);
                    if(pl>=0&&mi>=0&&lengths[pl]<12&&lengths[mi]<12){lengths[pl]++;lengths[mi]++;}
                }
            }
        }
        base.energy=0;
        for(i=0;i<count&&base;i++){
            for(j=0;j<leg[i].length&&base;j++)base=add(kind,base,leg[i][j]);
            if(base&&lengths[i])base=add(kind,base,straight(lengths[i]));
            if(base)base=add(kind,base,corners[i]);
        }
        if(!base||base.x||base.y||base.h||base.d||base.bank||base.slope||!base.steps.length)return null;
        var design={signature:engines.layoutOriginality.trackSignature(kind.type,base.steps),steps:base.steps,foot:footprint(base.foot),station:station,hill:h,
            height:Math.max.apply(null,base.foot.map(function(f){return f.z;})),free:true,form:1,a:0,b:0,wide:true,special:0,inversions:0,
            decor:[],compactCreative:true,engineeringCreative:true,composedCourse:true,features:base.names,searchStates:1};
        var ph=engines.physics.coasterPhysics(design);if(!ph.ok)return null;
        var course=engines.courseQuality.coasterCourseQuality(kind,design);
        design.inversions=course.course.inversions;delete design.metrics;
        // Geometry is closed; the measured native ride is the quality test.
        design.experimentSeed=seed;design.physics=ph;design.banked=course.course.bankedTurns;design.metrics=engines.layoutOriginality.layoutMetrics(design);
        return design;
    }
    function options(kind,budget){
        if(!kind||!engines.compactDesign.compactProceduralAllowed(kind))return [];
        var out=[],seen={},batch=engines.workScheduler.workOnce('course-batch:'+kind.type,function(){
            var start=((Math.max(1,state.cycles)-1)*7)%96,targets=[];
            for(var i=0;i<9;i++)targets.push(ambitions(kind,(i+start)%96));
            return {start:start,targets:targets,revision:state.trackCreativity&&state.globalLearning?engines.globalMemory.revision:0};
        });
        // Bounded per-type attempts. Each candidate is a cooperative work unit
        // and cached by geometry/settings, so later rounds do not replay work.
        for(var i=0;i<9&&out.length<(engines.workScheduler.planningWork?3:5);i++){
            var seed=(i+batch.start)%96,a=batch.targets[i],key=[kind.type,state.profile,a.restricted,a.h,a.second,seed,batch.revision].join(':');
            var d=null;
            for(var variant=0;variant<3&&!d;variant++){
                var id=key+':'+variant;
                d=engines.workScheduler.workOnce('course-compose:'+id,function(){
                    if(!Object.prototype.hasOwnProperty.call(cache,id)){
                        cache[id]=compose(kind,seed,variant,a);
                        var keys=Object.keys(cache);if(keys.length>768)keys.slice(0,128).forEach(function(k){delete cache[k];});
                    }
                    return cache[id];
                });
            }
            if(d&&!seen[d.signature]&&engines.constructionCosts.estimate(kind,d)<=budget){seen[d.signature]=true;out.push(d);}
        }
        return out;
    }
    return Object.freeze({ambitions:ambitions,compose:compose,options:options});
}
