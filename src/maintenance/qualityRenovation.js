/* Quality-led renovation, separate from crash recovery. A flat straight run
 * may receive a geometrically equivalent hill/drop. Preserve ride, station,
 * endpoints and all other track. Only exact verified AI-owned circuits;
 * including safe local sections of AI-placed imports. Journal each action and roll back or protect on ambiguity. */
function createQualityRenovationMotor(engines,registerInitializer){
    "use strict";
    var state;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function world(a,t){
        var p=engines.coordinates.translated(a.site.origin,engines.coordinates.rotate(t,a.site.dir));
        return {x:p.x,y:p.y,z:a.z+t.z,direction:(t.dir+a.site.dir)%4,type:t.type};
    }
    function key(t){return [t.x,t.y,t.z,t.direction,t.type].join(':');}
    function nativeElement(a,t){
        var p=world(a,t.parts[0]),es=engines.mapSurvey.rawElements(p.x,p.y),matches=es.filter(function(e){
            return e.type==='track'&&e.ride===a.id&&!e.isGhost&&e.trackType===t.type&&e.baseZ===p.z&&e.direction===(t.dir+a.site.dir)%4&&(e.sequence==null||e.sequence===0);
        });
        return matches.length===1?matches[0]:null;
    }
    function plain(a,t){
        var e=nativeElement(a,t);
        return t.type===0&&!t.lift&&!t.diagonal&&t.parts&&t.parts.length===1&&!!e&&!e.hasChainLift&&!e.hasCableLift&&!e.isInverted;
    }
    function sameEnd(n,t){
        var d=engines.trackGeometry.descriptor(t.type);
        return !!d&&n.x===t.x&&n.y===t.y&&n.d===t.dir&&n.h===t.z+d.beginZ&&n.bank===d.beginBank&&n.slope===d.beginSlope;
    }
    function quality(a,r){return a.failedRatings||engines.rideQuality.rating(r)||null;}
    function diagnosis(a,r){
        var rv=quality(a,r),data=null,key=engines.globalMemory.layoutKey(a.type,a.design);
        if(rv&&key)try{
            var rows=engines.telemetryJournal.read();
            for(var i=rows.length-1;i>=0;i--){
                var v=rows[i],m=v.data;
                if(v.rideId===a.id&&v.type===a.type&&v.layout===key&&v.tick>=a.tick&&m&&m.complete&&m.ratings&&
                    engines.rideQuality.ratingText(m.ratings)===engines.rideQuality.ratingText(rv)){data=m;break;}
            }
        }catch(e){}
        var lateral=data&&Number.isFinite(data.lateral)?data.lateral:Number.isFinite(r.maxLateralGs)?Math.abs(r.maxLateralGs):null;
        var harsh=!!rv&&(engines.rideQuality.extreme(rv)||engines.rideQuality.demanding(rv)),weak=!!rv&&(engines.rideQuality.veryWeak(a,rv)||engines.rideQuality.tooSoft(a,rv));
        var requirements=engines.rideRequirements.assess(a.type,a.design,r).filter(function(v){return v.met===false;}).map(function(v){return v.metric+' '+v.actual+'/'+v.required;});
        var airMissing=!!data&&data.gTicks>0&&data.airTicks===0, slow=!!data&&data.maxSpeed>0&&data.avgSpeed/data.maxSpeed<.4;
        return {ratings:rv,telemetry:!!data,lateG:lateral,lateralHigh:lateral!==null&&lateral>1.8,harsh:harsh,weak:weak,airMissing:airMissing,slow:slow,
            pairs:data&&data.pairs||{},summary:(data?'verified complete run':'native ratings / G fallback')+' | lateral '+(lateral===null?'unknown':lateral)+' | '+(airMissing?'no airtime; ':'')+(slow?'low average speed; ':'')+(harsh?'calm excessive forces':weak?'improve measured excitement':'operating review')+(requirements.length?' | rating deficits: '+requirements.join(', '):'')};
    }
    function repairNeeded(a,r){
        if(!a||!r||a.cat!=='rollercoaster'||!a.design||!state.autoRepair||!state.selfReview)return false;
        var rv=quality(a,r);
        return !!rv&&(engines.rideQuality.qualityFailure(a,rv)||engines.rideQuality.tooSoft(a,rv)||engines.rideQuality.demanding(rv)||a.soft>=2||a.harsh>=2);
    }
    function compatible(a,r){
        return !!(repairNeeded(a,r)&&a.design.steps&&a.site&&!a.design.openTrack&&!a.repairProtected&&!a.repairJournal&&!a.repairAwait&&
            (!a.design.stationGroups||a.design.stationGroups.length===1)&&!engines.incidentRecovery.holds(a.id)&&!engines.incidentRecovery.broken(r)&&
            r.mode===1&&(a.qualityAttempts||0)+(a.repairAttempts||0)<3&&engines.assetOwnership.stillOwned(a,r));
    }
    function nativeOriginal(a,t,allowLift){
        var e=t.parts&&t.parts.length&&nativeElement(a,t);
        return !!e&&!engines.trackLibrary.stationPiece(t.type)&&(!t.lift||allowLift)&&!t.diagonal&&!(t.flags&2)&&!!e.hasChainLift===!!t.lift&&!e.hasCableLift&&!e.isInverted&&
            engines.verification.stepMatches(a.site,a.z,a.id,t);
    }
    function rebuildFoot(d,previous){
        var ds={},by={},list=[];
        (previous||[]).forEach(function(f){if(f.ds&&f.ds.length)ds[f.x+','+f.y]=f.ds;});
        d.steps.forEach(function(t){t.parts.forEach(function(f){
            var k=f.x+','+f.y,v=by[k];
            if(!v){v=by[k]={x:f.x,y:f.y,z:f.z,ds:(ds[k]||[]).slice()};list.push(v);}
            else v.z=Math.min(v.z,f.z);
        });});
        return list;
    }
    function redesign(a,r,kind,diag){
        var open=!!a.design.openTrack;
        if(r.status!=='closed'||open&&a.design.library||!engines.runtimeJobs.slicedRuntime)return null;
        if(open){
            // Both forward and pass-through launches keep the original
            // station and mode; the rear and front geometry are verified.
            // Other shuttle/crash types and control pieces stay protected.
            if([35,3].indexOf(r.mode)<0||a.design.operatingMode!==r.mode||
                !Number.isInteger(a.design.frontCount)||a.design.frontCount>a.design.steps.length||
                (r.mode===35 ? a.design.frontCount!==a.design.steps.length : a.design.frontCount>=a.design.steps.length)||
                !Number.isInteger(a.design.launchSpeed)||a.design.launchSpeed<1||a.design.launchSpeed>60)return null;
        }else if(!compatible(a,r))return null;
        var steps=a.design.steps,n=0;
        while(n<steps.length&&engines.trackLibrary.stationPiece(steps[n].type))n++;
        if(!n||n===steps.length||steps.slice(n).some(function(t){return engines.trackLibrary.stationPiece(t.type)||engines.trackControls.control(t.type)||!nativeOriginal(a,t,true);}))return null;
        var old=steps.slice(n),originalParts={};
        old.forEach(function(t){t.parts.forEach(function(f){var q=world(a,f),id=[q.x,q.y,q.z].join(':');(originalParts[id]||(originalParts[id]=[])).push({type:t.type,dir:(t.dir+a.site.dir)%4});});});
        var job=open?{items:engines.launchDesign.launchAlternatives(kind,n)}:engines.designCache.repairDesigns(kind,n,a.id,a.design.signature),base=engines.coasterEngineering.estimate(kind,a.design).score;
        var deferred=null;
        for(var j=0;j<job.items.length;j++){
            var d=job.items[j],ident='redesign:'+d.signature;
            if((a.qualityTried||{})[ident]||d.steps.length<=n||!!d.openTrack!==open||open&&(d.operatingMode!==r.mode||!Number.isInteger(d.frontCount)||(r.mode===35?d.frontCount!==d.steps.length:d.frontCount>=d.steps.length)||!Number.isInteger(d.launchSpeed))||d.steps.length>180||d.steps.slice(n).some(function(t){return engines.trackLibrary.stationPiece(t.type);}))continue;
            if(!steps.slice(0,n).every(function(t,i){var u=d.steps[i];return u&&engines.trackLibrary.stationPiece(u.type)&&u.x===t.x&&u.y===t.y&&u.z===t.z&&u.dir===t.dir;}))continue;
            var fresh=d.steps.slice(n),target=Object.assign({},a.design,d,{steps:steps.slice(0,n).concat(fresh),library:false});
            target.foot=rebuildFoot(target,a.design.foot);delete target.metrics;delete target.physics;
            var eng=engines.coasterEngineering.estimate(kind,target);
            if(eng.reject||target.signature===a.design.signature||
                (eng.score<base+5&&!diag.weak&&!diag.harsh)||engines.globalMemory.assess(a.type,target).reject)continue;
            if(open&&(engines.launchQuality.plainSpike(target)||!engines.nativeCapabilities.nativeDesignAllowed(kind,target)))continue;
            if(!fresh.every(function(t){return !t.diagonal&&!(t.flags&2)&&!engines.trackControls.control(t.type)&&t.parts.every(function(f){
                var q=world(a,f),es=engines.mapSurvey.rawElements(q.x,q.y).filter(function(e){
                    var v=originalParts[[q.x,q.y,e.baseZ].join(':')];return !(e.type==='track'&&e.ride===a.id&&!e.isGhost&&v&&v.some(function(o){return o.type===e.trackType&&o.dir===e.direction;}));
                });
                return engines.buildVolume.trackPartFree({x:q.x,y:q.y},q.z,es,kind);
            });}))continue;
            var option={index:n,ident:ident,name:open?'station-preserving launch redesign':'station-preserving course redesign',role:'redesign',diagnosis:diag.summary,old:old,next:fresh,design:target,before:diag.ratings.slice()};
            if(affordable(a,option))return option;
            if(!deferred||reserveFor(a,option)<reserveFor(a,deferred))deferred=option;
        }
        return deferred;
    }
    // Estimate exactly the changed pieces, including provision to restore the
    // old section. No fixed 10k or second full-ride purchase. Native queries
    // remain authoritative before any irreversible action.
    function reserveFor(a,c){
        var kind=engines.inventory.catalogKind(a.type);
        if(!kind)return Infinity;
        function sum(steps){return steps.reduce(function(total,t){
            return total+engines.constructionCosts.trackPieceEstimate(kind,t,engines.constructionCosts.supportAt(t,a.site,a.z));
        },0);}
        return Math.ceil((sum(c.old)+sum(c.next))*1.15);
    }
    function affordable(a,c){return park.getFlag('noMoney')||park.cash-engines.reserves.cashReserve()>=reserveFor(a,c);}
    function candidate(a,r){
        // Intact weak forward launches may receive a station-preserving
        // course replacement; crash-specific height repair stays separate.
        if(a&&r&&!engines.rideLifecycle.editorActive()&&a.design&&a.design.openTrack&&repairNeeded(a,r)&&r.status==='closed'&&!a.repairProtected&&!a.repairJournal&&!a.repairAwait&&
            !engines.incidentRecovery.holds(a.id)&&!engines.incidentRecovery.broken(r)&&engines.assetOwnership.stillOwned(a,r)&&(a.qualityAttempts||0)+(a.repairAttempts||0)<3){
            // More unused spike height cannot improve a weak run which
            // already completed its rollback. Try a full verified redesign.
            var k=engines.inventory.catalogKind(a.type);
            return k?redesign(a,r,k,diagnosis(a,r)):null;
        }
        if(!compatible(a,r)||engines.rideLifecycle.editorActive())return null;
        var diag=diagnosis(a,r),rv=diag.ratings,kind=engines.inventory.catalogKind(a.type),steps=a.design.steps,ph0=engines.physics.coasterPhysics(a.design),tried=a.qualityTried||{},count=0;
        if(!kind)return null;
        var preferred=engines.rideQuality.veryWeak(a,rv)?redesign(a,r,kind,diag):null;
        if(preferred&&affordable(a,preferred))return preferred;
        var recipes=[],gentle=engines.scenario.guestPreference().gentle,deferred=null;
        function add(m,pattern,role){if(m)recipes.push({macro:m,pattern:pattern,role:role});}
        function banks(){
            [[16,18,44,20],[17,19,45,21],[42,18,22,20],[43,19,23,21]].forEach(function(v){
                add(engines.trackGeometry.macro(v.slice(1),[],'banked curve '+v[0],0),[0,v[0],0],'bank');
            });
        }
        function hills(){
            if(gentle)return;
            [1,2].forEach(function(h){
                var m=engines.trackMacros.airtimeMacro(h);add(m,Array(m.seq.length).fill(0),'airtime');
                // A slow train may need a supported lift/drop instead of a crest
                // which it cannot reach. Never remove the original main lift.
                m=engines.trackMacros.hillMacro(h);add(m,Array(m.seq.length).fill(0),'energy');
            });
        }
        function calming(){
            [2,1].forEach(function(h){
                var v=engines.trackMacros.airtimeMacro(h),m=engines.trackGeometry.macro(Array(v.seq.length).fill(0),[],'lower unpowered hill '+h,0);
                add(m,v.seq,'lower');
            });
            add(engines.trackGeometry.macro([99],[],'trim brake before curve',0),[0],'brake');
        }
        if(diag.weak&&!diag.harsh&&!gentle){
            // A genuine main-lift upgrade: replace a straight, level-to-level
            // span containing its chain lift, not another tiny hill after it.
            // Endpoints and native ownership must still match.
            for(var h=16;h>=3;h--){
                var steep=engines.trackMacros.steepHill(h),normal=engines.trackMacros.hillMacro(h);
                [steep,normal].forEach(function(m){if(m)add(m,null,'lift');});
            }
        }
        if(diag.lateralHigh||diag.harsh)banks();
        if(diag.harsh)calming();
        else if(diag.weak){hills();if(!diag.lateralHigh)banks();if(diag.lateralHigh)calming();
            if(!gentle){
                var target=engines.coasterEngineering.profile(a.type),top=Math.min(8,Math.max(3,Math.ceil(target.drop/16)));
                for(var h=top;h>=2;h--){
                    var hill=engines.trackMacros.steepHill(h),air=engines.trackMacros.airtimeMacro(h),lift=engines.trackMacros.hillMacro(h);
                    [hill,air,lift].forEach(function(m){if(!m)return;
                        // A steep or banked sequence may occupy a different number
                        // of tiles than track pieces. Try exact endpoint matches.
                        for(var delta=-4;delta<=4;delta++)if(m.seq.length+delta>=3&&m.seq.length+delta<=30)
                            add(m,Array(m.seq.length+delta).fill(0),'section');
                    });
                }
            }
        }
        for(var m=0;m<recipes.length;m++){
            var recipe=recipes[m],macro=recipe.macro,len=recipe.pattern&&recipe.pattern.length;
            if(!engines.nativeCapabilities.nativeMacroAllowed(kind,macro))continue;
            var order=[];
            if(recipe.role==='lift'){
                for(var i=1;i<steps.length-2;i++){
                    if(!steps[i].lift||steps[i].type!==6)continue;
                    var peak=steps[i].z,end=i+1;
                    while(end<steps.length-1&&end-i<48&&steps[end].dir===steps[i].dir&&[0,4,5,6,7,8,9,10,11,12,13,14,15,16].indexOf(steps[end].type)>=0){
                        peak=Math.max(peak,steps[end].z);
                        if(end>i+4&&sameEnd({x:steps[end].x,y:steps[end].y,d:steps[end].dir,h:steps[i].z+engines.trackGeometry.descriptor(steps[i].type).beginZ,bank:0,slope:0},steps[end])){
                            var probe=engines.trackGeometry.nextTrack({x:steps[i].x,y:steps[i].y,h:steps[i].z+engines.trackGeometry.descriptor(steps[i].type).beginZ,d:steps[i].dir,bank:0,slope:0,energy:64,floor:-2032,used:{},steps:[],foot:[],names:[],value:0},macro);
                            if(probe&&sameEnd(probe,steps[end])&&Math.max.apply(null,probe.steps.map(function(t){return t.z;}))>peak)order.push({i:i,len:end-i});
                        }
                        end++;
                    }
                }
            }else for(var i=1;i+len<steps.length;i++){
                if(recipe.pattern.every(function(t,j){return steps[i+j].type===t;}))order.push(i);
            }
            // Pair-level evidence is a type signal, not exact track position.
            // Prefer eligible turns matching measured high-G pair types.
            if(recipe.role==='bank'||recipe.role==='brake')order.sort(function(i,j){
                function evidence(k){var p=diag.pairs[steps[k].type+','+steps[k+1].type];return p&&p.n?p.high/p.n:0;}
                return evidence(j)-evidence(i)||i-j;
            });
            for(var oi=0;oi<order.length&&count<160;oi++){
                var i=recipe.role==='lift'?order[oi].i:order[oi];if(recipe.role==='lift')len=order[oi].len;
                var ident=i+':'+macro.name,old=steps.slice(i,i+len),start=old[0],desc=engines.trackGeometry.descriptor(start.type);
                if(tried[ident]||!desc||desc.beginBank||desc.beginSlope)continue;
                if(recipe.role==='brake'&&[16,17,42,43,50,51].indexOf(steps[i+1].type)<0)continue;
                if(recipe.role==='brake'&&steps.slice(i+1).some(function(t){return engines.trackGeometry.inversionPiece(t.type);}))continue;
                count++;
                if(!old.every(function(t){return nativeOriginal(a,t,recipe.role==='lift');}))continue;
                var n=engines.trackGeometry.nextTrack({x:start.x,y:start.y,h:start.z+desc.beginZ,d:start.dir,bank:0,slope:0,energy:64,floor:-2032,used:{},steps:[],foot:[],names:[],value:0},macro);
                if(!n||!sameEnd(n,steps[i+len]))continue;
                n.steps.forEach(function(t,j){var e=nativeElement(a,old[Math.min(j,old.length-1)]);t.colour=e.colourScheme||0;t.seatRotation=e.seatRotation==null?4:e.seatRotation;t.flags=t.lift?1:0;});
                if(recipe.role==='brake')n.steps[0].brakeSpeed=Math.max(8,18-(a.qualityAttempts||0)*3);
                // Only exact identified old track may be removed from the virtual
                // volume. All new parts must fit the shared support + XYZ policy.
                var oldParts={};
                old.forEach(function(t){t.parts.forEach(function(f){var q=world(a,f),id=[q.x,q.y,q.z].join(':');(oldParts[id]||(oldParts[id]=[])).push({type:t.type,dir:(t.dir+a.site.dir)%4});});});
                if(!n.steps.every(function(t){return t.parts.every(function(f){
                    var q=world(a,f),es=engines.mapSurvey.rawElements(q.x,q.y).filter(function(e){
                        var k=[q.x,q.y,e.baseZ].join(':'),v=oldParts[k];return !(e.type==='track'&&!e.isGhost&&e.ride===a.id&&v&&v.some(function(o){return o.type===e.trackType&&o.dir===e.direction;}));
                    });
                    return engines.buildVolume.trackPartFree({x:q.x,y:q.y},q.z,es,kind);
                });}))continue;
                var d=Object.assign({},a.design,{steps:steps.slice(0,i).concat(n.steps,steps.slice(i+len))});
                d.foot=rebuildFoot(d,a.design.foot);
                if(!d.foot.length)continue;
                var minZ=Infinity,maxZ=-Infinity;d.steps.forEach(function(t){t.parts.forEach(function(f){minZ=Math.min(minZ,f.z);maxZ=Math.max(maxZ,f.z);});});d.height=maxZ;
                d.hill=Math.max(1,Math.round((maxZ-minZ)/16));
                d.signature=engines.layoutOriginality.trackSignature(a.type,d.steps);d.features=(d.features||[]).concat(['quality renovation: '+macro.name]);
                if(d.library)d.adapted=true;
                delete d.metrics;delete d.physics;
                var ph=engines.physics.coasterPhysics(d);
                if(engines.globalMemory.assess(a.type,d).reject||engines.trainingAcademy.assess(a.type,d).reject||d.signature===a.design.signature)continue;
                var option={index:i,ident:ident,name:macro.name,role:recipe.role,diagnosis:diag.summary,old:old,next:n.steps,design:d,before:rv.slice()};
                if(affordable(a,option))return option;
                if(!deferred||reserveFor(a,option)<reserveFor(a,deferred))deferred=option;
            }
        }
        var whole=preferred||redesign(a,r,kind,diag);
        return whole&&(!deferred||affordable(a,whole)||reserveFor(a,whole)<reserveFor(a,deferred))?whole:deferred;
    }
    function run(plan){
        var a=plan.asset,r=engines.assetOwnership.findRide(a.id),c=candidate(a,r),round=engines.roundMonitor.latestRound(),gen=state.generation,ep=state.epoch;
        if(!c||!r||r.status!=='closed'||!engines.rideEditSafety.safe(r)){
            state.decision='Quality renovation no longer eligible';engines.lifecycle.finish();return;
        }
        var original=a.design,site=a.site,fingerprint=a.fingerprint,identity=engines.incidentRecovery.identity(r),journal,removed=[],added=[],finished=false;
        state.busy=true;
        function alive(){
            var v=engines.assetOwnership.findRide(a.id),id=v&&engines.incidentRecovery.identity(v);
            if(gen!==state.generation||ep!==state.epoch||!state.running||state.dry||!state.autoRepair||context.paused||!engines.lifecycle.supported()||
                !v||!id||!identity||engines.rideLifecycle.editorActive()||v.status!=='closed'||!engines.rideEditSafety.safe(v)||engines.incidentRecovery.holds(v.id)||engines.incidentRecovery.broken(v)||!engines.assetOwnership.openingIdentity(a,v))return false;
            var x=JSON.parse(identity),y=JSON.parse(id);return x[0]===y[0]&&x[2]===y[2]&&JSON.stringify(x[3])===JSON.stringify(y[3]);
        }
        function save(){
            if(gen!==state.generation||!state.storageLoaded)return false;
            engines.parkStorage.persistPark();return !state.storageError;
        }
        function finish(ok,msg){
            if(finished||gen!==state.generation)return;
            finished=true;state.decision=msg;engines.roundMonitor.event(round,ok?'RENOVATION OK':'RENOVATION DEFERRED',msg);
            engines.roundMonitor.outcome(round,ok?'Completed':'Deferred');engines.roundMonitor.log(msg);engines.lifecycle.finish();
        }
        function protect(msg){
            if(gen!==state.generation)return;
            a.repairProtected=true;save();finish(false,msg+'; journal retained for inspection');
        }
        function placeArgs(t,element){
            var p=world(a,t),w={x:p.x*32,y:p.y*32,z:p.z,direction:p.direction};
            var args=engines.rideImprovement.placement(r,w,t.type,element,t.brakeSpeed||0);
            args.trackPlaceFlags=t.lift?1:0;return args;
        }
        function removeArgs(t){
            var p=world(a,t.parts[0]);return engines.rideImprovement.removal({x:p.x*32,y:p.y*32,z:p.z,direction:(t.dir+a.site.dir)%4},t.type);
        }
        function operation(action,args,pre,post,done){
            if(!alive())return protect('Renovation interrupted');
            if(!pre())return protect('Renovation live geometry changed');
            try{context.queryAction(action,args,function(q){
                if(!alive())return protect('Renovation interrupted');
                if(!pre())return protect('Renovation geometry changed during quote');
                if(!engines.actionGateway.validResult(q)||(!park.getFlag('noMoney')&&(!Number.isSafeInteger(q.cost)||park.cash-Math.max(0,q.cost)<engines.reserves.cashReserve())))return done(false);
                context.executeAction(action,args,function(res){
                    engines.mapSurvey.tileCache=null;
                    if(!alive())return protect('Renovation interrupted after native action');
                    if(engines.actionGateway.validResult(res)&&post()){state.actions++;return done(true);}
                    if(!engines.actionGateway.validResult(res)&&pre())return done(false);
                    protect('Renovation native result ambiguous');
                });
            });}catch(e){protect('Renovation native error: '+String(e));}
        }
        function verified(design,fp){
            var old=site.design;site.design=design;engines.mapSurvey.tileCache=null;
            var ok=false;try{ok=engines.verification.verifyCircuit(site,a.z,a.id)&&design.steps.every(function(t){return engines.verification.stepMatches(site,a.z,a.id,t);})&&(!fp||engines.assetOwnership.rideFingerprint(site,a.id)===fp);}catch(e){}
            site.design=old;return ok;
        }
        function remove(t,args,cb){operation('trackremove',args,function(){return !!nativeElement(a,t);},function(){return !nativeElement(a,t);},cb);}
        function place(t,args,cb,restoring){operation('trackplace',args,function(){
            return !nativeElement(a,t)&&t.parts.every(function(f){var p=world(a,f);return engines.buildVolume.trackPartFree({x:p.x,y:p.y},p.z,engines.mapSurvey.rawElements(p.x,p.y),restoring?undefined:{type:a.type});});
        },function(){return !!nativeElement(a,t)&&engines.verification.stepMatches(site,a.z,a.id,t);},cb);}
        function advance(fn){if(engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation=fn;else fn();}
        function persistStage(){journal.removed=removed.slice();journal.added=added.slice();return save();}
        function rollback(msg){
            if(!alive())return protect(msg+'; interrupted');
            if(added.length){var j=added[added.length-1];return remove(c.next[j],journal.undo[j],function(ok){if(!ok)return protect(msg+'; replacement removal failed');added.pop();if(!persistStage())return protect('Rollback journal write failed');advance(function(){rollback(msg);});});}
            if(removed.length){var k=removed[removed.length-1];return place(c.old[k],journal.original[k],function(ok){if(!ok)return protect(msg+'; original placement failed');removed.pop();if(!persistStage())return protect('Rollback journal write failed');advance(function(){rollback(msg);});},true);}
            if(!verified(original,fingerprint))return protect(msg+'; original circuit not verified');
            delete a.repairJournal;if(!save())return protect('Restored circuit but journal write failed');
            finish(false,msg+'; original circuit restored');
        }
        function commit(){
            if(!verified(c.design,null))return journal.launch&&journal.launch.stage==='applied'?protect('Launch setting applied but geometry ambiguous'):rollback('Replacement circuit failed verification');
            site.design=c.design;a.design=c.design;a.fingerprint=engines.assetOwnership.rideFingerprint(site,a.id);
            a.retire=false;a.reviewed=false;a.weakLearned=false;a.capLearned=false;a.failureLearned=false;a.soft=0;a.poor=0;a.lifecycleTests=0;delete a.qualityHoldRecorded;delete a.testStartError;
            delete a.failureObserved;delete a.qualityFailure;delete a.failedRatings;delete a.retestUnavailable;
            a.repairAwait={before:c.before,started:null,kind:'quality',testAttempts:0,solution:c.name,diagnosis:c.diagnosis,priorSignature:original.signature};delete a.qualityHold;
            a.watch={last:-1,heads:{},warnings:engines.rideQuality.warningSnapshot(a.id)};
            // Keep the journal until all updated ownership metadata is durable.
            engines.assetOwnership.refreshVerifiedIdentity(a,engines.assetOwnership.findRide(a.id));
            if(!save())return protect('New circuit verified but ownership update failed');
            delete a.repairJournal;if(!save()){a.repairJournal=journal;return protect('New circuit verified but journal finalisation failed');}
            engines.layoutOriginality.rememberLayout(a.type,c.design);save();
            finish(true,'Quality renovation '+c.name+' verified; same ride and station, fresh retest queued');
        }
        function finishTrack(){
            if(!verified(c.design,null))return rollback('Replacement track failed verification');
            if(!c.design.openTrack||c.design.launchSpeed===original.launchSpeed)return commit();
            if(!Number.isInteger(original.launchSpeed)||!Number.isInteger(c.design.launchSpeed))return rollback('Unknown launch setting');
            // Native action success is authoritative when the scripting API
            // does not expose the operation option. Never infer test ratings.
            journal.launch={before:original.launchSpeed,after:c.design.launchSpeed,stage:'pending'};
            if(!save())return protect('Launch-setting journal write failed');
            operation('ridesetsetting',{ride:a.id,setting:4,value:c.design.launchSpeed},
                function(){return !!engines.assetOwnership.findRide(a.id)&&verified(c.design,null);},
                function(){return verified(c.design,null);},
                function(ok){
                    if(!ok)return rollback('Native launch setting rejected');
                    journal.launch.stage='applied';
                    if(!save())return protect('Launch-setting result not persisted');
                    commit();
                });
        }
        function addNext(i){
            if(i===c.next.length)return finishTrack();
            place(c.next[i],journal.replacement[i],function(ok){if(!ok)return rollback('Replacement placement rejected');added.push(i);if(!persistStage())return protect('Renovation journal write failed');advance(function(){addNext(i+1);});});
        }
        function removeNext(i){
            if(i===c.old.length)return addNext(0);
            remove(c.old[i],journal.remove[i],function(ok){if(!ok)return rollback('Original removal rejected');removed.push(i);if(!persistStage())return protect('Renovation journal write failed');advance(function(){removeNext(i+1);});});
        }
        if(!alive()||!verified(original,fingerprint))return finish(false,'Quality renovation preflight no longer valid');
        if(!affordable(a,c))return finish(false,'Quality renovation waiting for replacement and rollback reserve');
        journal={kind:'quality',candidate:c.ident,fingerprint:fingerprint,original:c.old.map(function(t){return placeArgs(t,nativeElement(a,t));}),replacement:c.next.map(function(t,i){return placeArgs(t,c.old.length?nativeElement(a,c.old[Math.min(i,c.old.length-1)]):null);}),remove:c.old.map(removeArgs),undo:c.next.map(removeArgs),removed:[],added:[]};
        a.qualityAttempts=(a.qualityAttempts||0)+1;(a.qualityTried||(a.qualityTried={}))[c.ident]=true;a.repairJournal=journal;
        if(!save()){delete a.repairJournal;return finish(false,'Quality renovation blocked: rollback journal could not be saved');}
        removeNext(0);
    }
    return Object.freeze({candidate:candidate,compatible:compatible,run:run,sameEnd:sameEnd,quality:quality,diagnosis:diagnosis,repairNeeded:repairNeeded,reserveFor:reserveFor,affordable:affordable});
}
