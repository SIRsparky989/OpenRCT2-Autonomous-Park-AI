/* One-tile station relocation, preserving ride ID and complete circuit geometry.
 * Requires equivalent single-tile pieces, one contiguous station, flat next
 * segment, and independently verifiable entrance/exit access. Journaled edits. */
function createStationRelocationMotor(engines, registerInitializer){
    "use strict";
    var state;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function station(t){return t===1||t===2||t===3;}
    function pos(p){return [p.x,p.y,p.z,p.direction&3].join(':');}
    function pt(p){return {x:p.x/32,y:p.y/32};}
    function same(p,q){return !!p&&!!q&&p.x===q.x&&p.y===q.y&&p.z===q.z&&(p.direction===undefined||q.direction===undefined||p.direction===q.direction);}
    function copy(v){return JSON.parse(JSON.stringify(v));}
    function mutable(r){return r&&r.status==='closed'&&engines.rideEditSafety.safe(r)&&r.vehicles.length===0&&!engines.incidentRecovery.broken(r)&&![10,14,15].some(function(b){return engines.incidentRecovery.flag(r,b);});}
    function stable(r){return [r.id,r.type,r.name,r.object&&r.object.identifier||''].join('|');}
    function canonical(rows){
        if(!rows||!rows.length)return null;
        var a=rows.map(function(p){return pos(p)+':'+(station(p.type)?1:p.type);}),i=0;
        for(var j=1;j<a.length;j++)if(a[j]<a[i])i=j;
        return a.slice(i).concat(a.slice(0,i)).join('|');
    }
    function shifted(p,d){var t=engines.coordinates.add(pt(p),d);return {x:t.x*32,y:t.y*32,z:p.z,direction:p.direction};}
    function elements(p){return engines.mapSurvey.inside(p.x/32,p.y/32)?map.getTile(p.x/32,p.y/32).elements:[];}
    function exact(p,id,t){return elements(p).filter(function(e){return e.type==='track'&&e.ride===id&&!e.isGhost&&e.baseZ===p.z&&e.direction===p.direction&&(station(t)?station(e.trackType):e.trackType===t);})[0];}
    function portal(p,id,i){return p&&elements(p).some(function(e){return e.type==='entrance'&&e.ride===id&&e.station===i&&e.direction===p.direction&&e.baseZ===p.z&&!e.isGhost;});}
    function surface(p){return elements(p).filter(function(e){return e.type==='surface';})[0];}
    function matchesJournal(x,r){
        var j=x.journal;if(!j||j.kind!=='shift station for approach brake'||stable(r)!==j.stable)return false;
        var live=(r.stations||[]).filter(function(s){return s&&s.length>0;});
        return live.length===1&&j.stationTiles.some(function(p){return same(p,live[0].start);})&&live[0].length>=j.length-1&&live[0].length<=j.length+1;
    }
    function allowed(p){var g=surface(p);return g&&g.hasOwnership&&!g.waterHeight;}
    function operation(action,args,undo,undoArgs,verify,undoVerify){return {action:action,args:args,undo:undo,undoArgs:undoArgs,verify:verify,undoVerify:undoVerify};}
    function candidate(x,r){
        if(!mutable(r)||x.breakdown!=='brakes_failure'||!engines.nativeCapabilities.nativePieceAllowed({type:r.type},99,false))return null;
        try{
            var active=(r.stations||[]).map(function(s,i){return {s:s,i:i};}).filter(function(a){return a.s&&a.s.length>0;});
            if(active.length!==1||active[0].s.length<2)return null;
            var si=active[0].i,st=active[0].s,rows=engines.rideImprovement.circuit(r);
            if(!rows||!engines.rideImprovement.equivalent(engines.trackGeometry.descriptor(0),engines.trackGeometry.descriptor(99))||!engines.rideImprovement.equivalent(engines.trackGeometry.descriptor(0),engines.trackGeometry.descriptor(1)))return null;
            var n=rows.length,firstIndex=-1;
            for(var k=0;k<n;k++)if(station(rows[k].type)&&!station(rows[(k+n-1)%n].type)){if(firstIndex>=0)return null;firstIndex=k;}
            if(firstIndex<0)return null;
            for(var back=1;back<=4;back++){
                var approach=rows[(firstIndex+n-back)%n];
                if(station(approach.type))break;
                if(engines.trackControls.control(approach.type))return null;
            }
            var first=rows[firstIndex],forward=first.direction,group=[],last=first;
            if(forward<0||forward>3)return null;
            while(group.length<n&&station(rows[(firstIndex+group.length)%n].type)){
                var at=rows[(firstIndex+group.length)%n];
                if(at.direction!==forward||at.z!==first.z||group.length&&!same(shifted(last,forward),at))return null;
                group.push(at);last=at;
            }
            if(group.length!==st.length)return null;
            var next=rows[(firstIndex+group.length)%n],fe=exact(first,r.id,1),ne=exact(next,r.id,0);
            if(next.type!==0||!same(shifted(last,forward),next)||!fe||!ne||ne.hasChainLift||ne.hasCableLift||ne.isInverted||fe.isInverted||!allowed(first)||!allowed(next))return null;
            var q=engines.adaptiveQueue.inspect(r,si);if(!q)return null;
            var ports=[],pads=[];
            for(var j=0;j<2;j++){
                var old=copy(j?st.exit:st.entrance),side=old.direction;
                if(!portal(old,r.id,si)||old.z!==first.z||side===forward||side===engines.coordinates.rev(forward))return null;
                var adjacent=shifted(old,side),linked=group.some(function(p){return p.x===adjacent.x&&p.y===adjacent.y&&p.z===adjacent.z;});
                if(!linked)return null;
                var move=adjacent.x===first.x&&adjacent.y===first.y, dest=move?shifted(old,forward):old;
                var oldPad=shifted(old,engines.coordinates.rev(side)),newPad=shifted(dest,engines.coordinates.rev(side));
                var pe=engines.adaptiveQueue.path(pt(oldPad),old.z);
                if(!pe||pe.slopeDirection!=null||!!pe.isQueue===!!j||!j&&(pe.ride!==r.id||pe.station!==si))return null;
                if(!(pe.edges&(1<<side)))return null;
                if(j&&!engines.config.DIRS.some(function(_,d){
                    var n=shifted(oldPad,d),e=engines.adaptiveQueue.path(pt(n),old.z);
                    return d!==side&&e&&!e.isQueue&&(pe.edges&(1<<d))&&(e.edges&(1<<engines.coordinates.rev(d)));
                }))return null;
                if(move){
                    if(!engines.buildVolume.portalSpace(pt(dest),dest.z,!!j)||!engines.pathGeometry.empty(pt(newPad),newPad.z)||!allowed(dest)||!allowed(newPad)||!engines.adaptiveQueue.safeTile(pt(oldPad),old.z)||!engines.adaptiveQueue.safeTile(pt(newPad),newPad.z))return null;
                    // New access tile may touch only its old access tile and its new portal.
                    for(var d=0;d<4;d++){
                        var nb=shifted(newPad,d);
                        if(nb.x===oldPad.x&&nb.y===oldPad.y||nb.x===dest.x&&nb.y===dest.y)continue;
                        if(elements(nb).some(function(e){return !e.isGhost&&(e.type==='footpath'||e.type==='entrance')&&Math.abs(e.baseZ-newPad.z)<16;}))return null;
                    }
                    var mat=engines.adaptiveQueue.material(pe);if(!mat)return null;
                    pads.push({p:newPad,old:oldPad,material:mat,exit:!!j});
                }
                ports.push({old:old,next:dest,exit:!!j,move:move});
            }
            // Prevent new queue and exit from touching each other.
            if(pads.length===2&&engines.coordinates.dist(pt(pads[0].p),pt(pads[1].p))<=1)return null;
            var a=state.ownedRides[r.id],asset=null;
            if(a){
                if(!engines.assetOwnership.stillOwned(a,r)||a.repairProtected||a.repairJournal)return null;
                // Keep the original local coordinate system; exact circuit verifier
                // accepts a non-station origin. Rebuild the saved station metadata.
                asset=copy(a.site);
                var design=asset.design,oldStep=-1,newStep=-1;
                design.steps.forEach(function(t,i){
                    var p=engines.coordinates.translated(asset.origin,engines.coordinates.rotate(t,asset.dir));
                    if(p.x*32===first.x&&p.y*32===first.y&&a.z+t.z===first.z)oldStep=i;
                    if(p.x*32===next.x&&p.y*32===next.y&&a.z+t.z===next.z)newStep=i;
                });
                if(oldStep<0||newStep<0||!station(design.steps[oldStep].type)||design.steps[newStep].type!==0)return null;
                design.steps[oldStep].type=99;design.steps[oldStep].brakeSpeed=12;design.steps[newStep].type=1;
                // Only support a simple non-imported single station in owned designs;
                // imported station groups carry additional native design metadata.
                if(design.nativeImport||design.library||design.stationGroups&&design.stationGroups.length>1)return null;
                if(design.stationGroups)delete design.stationGroups;
                design.signature=engines.layoutOriginality.trackSignature(a.type,design.steps);delete design.metrics;delete design.physics;
                asset.en=pt(ports[0].next);asset.ex=pt(ports[1].next);
                if(asset.portals){if(asset.portals.length!==1)return null;asset.portals[0].en=asset.en;asset.portals[0].ex=asset.ex;}
                pads.forEach(function(v){if(v.exit)asset.exit=pt(v.p);else asset.queue=pt(v.p);});
            }
            var after=copy(rows);after[firstIndex].type=99;after[(firstIndex+group.length)%n].type=1;
            return {kind:'shift station for approach brake',examples:engines.renovationLearning.stationEvidence(r.type),stable:stable(r),before:rows,after:after,stationTiles:group.concat([next]),length:group.length,index:si,first:first,next:next,
                firstOriginal:engines.rideImprovement.placement(r,first,1,fe,0),brake:engines.rideImprovement.placement(r,first,99,fe,12),
                nextOriginal:engines.rideImprovement.placement(r,next,0,ne,0),newStation:engines.rideImprovement.placement(r,next,1,ne,0),ports:ports,pads:pads,asset:asset,queueLength:q.chain.length};
        }catch(e){return null;}
    }
    function run(x,r,c,alive,persist,done){
        var ops=[],finished=false,progress=[],gen=state.generation;
        function current(){return engines.assetOwnership.findRide(r.id);}
        function active(){return alive()&&mutable(current())&&stable(current())===c.stable;}
        function finish(ok,msg,clear){
            if(finished)return;finished=true;
            if(gen!==state.generation)return;
            if(clear){x.identity=engines.incidentRecovery.identity(current());delete x.journal;}
            else{x.stage='manual';x.note=msg;}
            persist();done(ok,msg);
        }
        function add(action,args,undo,uargs,verify,uverify){ops.push(operation(action,args,undo,uargs,verify,uverify));}
        function removal(p,t){return engines.rideImprovement.removal(p,t);}
        function portalArgs(p,v){return {x:p.x,y:p.y,direction:p.direction,ride:r.id,station:c.index,isExit:v.exit};}
        function portalRemove(p,v){return {x:p.x,y:p.y,ride:r.id,station:c.index,isExit:v.exit};}
        function verifyPortal(p,v){var st=current().stations[c.index];return !!st&&same(st[v.exit?'exit':'entrance'],p)&&portal(p,r.id,c.index);}
        // Remove both portals before native station renumbering, even if they can
        // stay on their original tiles; only relocate the ones on the removed tile.
        c.ports.forEach(function(v){add('rideentranceexitremove',portalRemove(v.old,v),'rideentranceexitplace',portalArgs(v.old,v),function(){return !portal(v.old,r.id,c.index);},function(){return verifyPortal(v.old,v);});});
        add('trackremove',removal(c.next,0),'trackplace',c.nextOriginal,function(){return !exact(c.next,r.id,0);},function(){return !!exact(c.next,r.id,0);});
        add('trackplace',c.newStation,'trackremove',removal(c.next,1),function(){return !!exact(c.next,r.id,1);},function(){return !exact(c.next,r.id,1);});
        add('trackremove',removal(c.first,1),'trackplace',c.firstOriginal,function(){return !exact(c.first,r.id,1);},function(){return !!exact(c.first,r.id,1);});
        add('trackplace',c.brake,'trackremove',removal(c.first,99),function(){return !!exact(c.first,r.id,99);},function(){return !exact(c.first,r.id,99);});
        c.ports.forEach(function(v){add('rideentranceexitplace',portalArgs(v.next,v),'rideentranceexitremove',portalRemove(v.next,v),function(){return verifyPortal(v.next,v);},function(){return !portal(v.next,r.id,c.index);});});
        c.pads.forEach(function(v){add('footpathplace',engines.pathGeometry.pathArgs(pt(v.p),v.p.z,v.material),'footpathremove',{x:v.p.x,y:v.p.y,z:v.p.z},function(){var e=engines.adaptiveQueue.path(pt(v.p),v.p.z);return !!e&&e.isQueue!==v.exit;},function(){return !engines.adaptiveQueue.path(pt(v.p),v.p.z);});});
        function verify(after){
            var live=current(),st=live&&live.stations[c.index];
            if(!st||st.length!==c.length||canonical(engines.rideImprovement.circuit(live))!==canonical(after?c.after:c.before)||!c.ports.every(function(v){return verifyPortal(after?v.next:v.old,v);}))return false;
            var q=engines.adaptiveQueue.inspect(live,c.index),extra=after&&c.pads.some(function(v){return !v.exit;})?1:0;
            if(!q||q.chain.length!==c.queueLength+extra)return false;
            return c.pads.every(function(v){var e=engines.adaptiveQueue.path(pt(v.p),v.p.z);return after?!!e&&e.isQueue!==v.exit&&engines.pathGeometry.linked(pt(v.p),pt(v.old),engines.coordinates.direction(pt(v.p),pt(v.old)),v.p.z):!e;});
        }
        function native(action,args,cb){
            if(!active())return finish(false,'Station edit interrupted; journal retained',false);
            context.queryAction(action,args,function(q){
                if(!active())return finish(false,'Station edit interrupted; journal retained',false);
                if(!engines.actionGateway.validResult(q)||(!park.getFlag('noMoney')&&(!Number.isSafeInteger(q.cost)||park.cash-Math.max(0,q.cost)<engines.reserves.cashReserve())))return cb(false,false);
                context.executeAction(action,args,function(res){engines.mapSurvey.tileCache=null;if(!active())return finish(false,'Station edit interrupted; journal retained',false);cb(engines.actionGateway.validResult(res),true);});
            });
        }
        function rollback(){
            if(!progress.length)return finish(false,verify(false)?'Station shift rejected; original restored':'Original station unverified; inspect manually',verify(false));
            var i=progress[progress.length-1],o=ops[i];
            native(o.undo,o.undoArgs,function(ok){
                if(!ok||!o.undoVerify())return finish(false,'Station rollback blocked; inspect journal',false);
                progress.pop();x.journal.completed=progress.slice();if(!persist())return finish(false,'Station rollback journal write failed',false);rollback();
            });
        }
        function commit(){
            if(!verify(true))return rollback();
            var a=state.ownedRides[r.id];
            if(c.asset&&a){
                if(!engines.verification.verifyCircuit(c.asset,a.z,a.id)||!engines.assetOwnership.openingIdentity({id:a.id,type:a.type,name:a.name,buildDate:a.buildDate,verifiedBuildDate:current().buildDate,site:c.asset,z:a.z},current()))return rollback();
                a.site=c.asset;a.design=c.asset.design;a.fingerprint=engines.assetOwnership.rideFingerprint(a.site,a.id);a.retire=false;a.reviewed=false;
                c.pads.forEach(function(v){engines.assetOwnership.recordPath(pt(v.p),v.p.z,a.id,engines.adaptiveQueue.path(pt(v.p),v.p.z));});
                engines.assetOwnership.refreshVerifiedIdentity(a,current());engines.parkStorage.persistPark();
                if(state.storageError)return finish(false,'Station verified but ownership storage failed',false);
            }
            finish(true,'Verified station relocation and approach brake; native retest required'+(c.examples?' | '+c.examples+' learned player examples':''),true);
        }
        function step(i){
            if(i===ops.length)return commit();
            var o=ops[i];
            x.journal.current=i;if(!persist())return finish(false,'Station journal write failed',false);
            native(o.action,o.args,function(ok,executed){
                if(ok&&o.verify()){progress.push(i);x.journal.completed=progress.slice();if(!persist())return finish(false,'Station journal write failed',false);step(i+1);}
                else if(!executed||o.undoVerify())rollback();
                else finish(false,'Station action result ambiguous; inspect journal',false);
            });
        }
        try{
            if(!active()||!verify(false)){done(false,'Station relocation no longer eligible');return;}
            if(!park.getFlag('noMoney')&&park.cash-engines.reserves.cashReserve()<20000){done(false,'Edit budget deferred: reserve for station and rollback');return;}
            x.journal={kind:c.kind,stable:c.stable,stationTiles:c.stationTiles,length:c.length,plan:c,operations:ops.map(function(o){return {action:o.action,args:o.args,undo:o.undo,undoArgs:o.undoArgs};}),completed:[]};
            if(!persist()){delete x.journal;done(false,'Station journal unavailable');return;}
            step(0);
        }catch(e){finish(false,'Station edit error; journal retained: '+String(e),false);}
    }
    return Object.freeze({candidate:candidate,run:run,matchesJournal:matchesJournal,canonical:canonical});
}
