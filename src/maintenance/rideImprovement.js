/* Native, bounded track surgery. Same-geometry brake replacement or one
 * ascending endpoint piece. Journal first; rollback on a rejected placement.
 * Scenario/player circuits may receive a verified brake but are never registered
 * as owned or demolished. No terrain editing and no cheats. */
function createRideImprovementMotor(engines, registerInitializer){
    "use strict";
    var state;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function station(t){return [1,2,3].indexOf(t)>=0;}
    function pos(p){return [p.x,p.y,p.z,p.direction&3].join(':');}
    function tile(p){return map.getTile(p.x/32,p.y/32).elements;}
    function element(p,id,type){
        if(!p||p.x%32||p.y%32||!engines.mapSurvey.inside(p.x/32,p.y/32))return null;
        var es=tile(p),matches=es.filter(function(e){return e.type==='track'&&!e.isGhost&&e.ride===id&&e.baseZ===p.z&&e.direction===(p.direction&3)&&(type===undefined||e.trackType===type);});
        return matches.length===1?matches[0]:null;
    }
    function iteratorAt(p,id,type){
        if(typeof map.getTrackIterator!=='function'||!element(p,id,type))return null;
        var es=tile(p),e=element(p,id,type),ix=-1;
        // API tile elements can be fresh wrappers, so match their native tuple.
        for(var i=0;i<es.length;i++)if(es[i].type==='track'&&!es[i].isGhost&&es[i].ride===id&&es[i].baseZ===p.z&&es[i].direction===(p.direction&3)&&es[i].trackType===e.trackType){ix=i;break;}
        return ix>=0?map.getTrackIterator({x:p.x,y:p.y},ix):null;
    }
    function stationIterator(r){
        var ss=r.stations||[];
        for(var i=0;i<ss.length;i++){
            var p=ss[i].start;if(!p||p.x%32||p.y%32||p.x<0||p.y<0||!engines.mapSurvey.inside(p.x/32,p.y/32))continue;
            var es=tile(p);
            for(var k=0;k<es.length;k++){
                var e=es[k];
                if(e.type==='track'&&e.ride===r.id&&!e.isGhost&&station(e.trackType)&&e.baseZ===p.z){
                    var it=map.getTrackIterator({x:p.x,y:p.y},k);if(it&&it.position&&it.segment)return it;
                }
            }
        }
        return null;
    }
    function circuit(r){
        var it=stationIterator(r);if(!it)return null;
        var first=pos(it.position),rows=[],seen={};
        for(var i=0;i<1200;i++){
            var p=it.position,d=it.segment;if(!p||!d||seen[pos(p)])return null;
            var key=pos(p);seen[key]=true;
            rows.push({x:p.x,y:p.y,z:p.z,direction:p.direction,type:d.type});
            if(!it.next()||!it.position)return null;
            if(pos(it.position)===first)return rows;
        }
        return null;
    }
    function equivalent(a,b){
        if(!a||!b||!a.elements||!b.elements||a.elements.length!==1||b.elements.length!==1)return false;
        return ['beginZ','endZ','beginDirection','endDirection','endX','endY','beginBank','endBank','beginSlope','endSlope'].every(function(k){return a[k]===b[k];})&&['x','y','z'].every(function(k){return a.elements[0][k]===b.elements[0][k];});
    }
    function mutable(r){return !!r&&r.status==='closed'&&engines.rideEditSafety.safe(r)&&!engines.incidentRecovery.broken(r)&&!engines.incidentRecovery.flag(r,10)&&!engines.incidentRecovery.flag(r,14)&&!engines.incidentRecovery.flag(r,15);}
    function owned(r){var a=state.ownedRides[r.id];return a&&engines.assetOwnership.stillOwned(a,r)&&!a.repairJournal&&!a.repairProtected?a:null;}
    function world(a,t){var p=engines.coordinates.translated(a.site.origin,engines.coordinates.rotate(t,a.site.dir));return {x:p.x*32,y:p.y*32,z:a.z+t.z,direction:(t.dir+a.site.dir)%4,type:t.type};}
    function atEndpoint(a,r,loc){
        if(!a||!a.design||!a.design.openTrack||!loc||!engines.assetOwnership.stillOwned(a,r))return false;
        var end=engines.layoutOriginality.orderedTrack(a.design).slice(-1)[0],p=end&&world(a,end);
        return !!(p&&[5,125,126].indexOf(end.type)>=0&&loc.trackType===p.type&&loc.x===p.x&&loc.y===p.y&&Math.abs(loc.z-p.z)<=16);
    }
    function placement(r,p,t,e,speed){
        return {x:p.x,y:p.y,z:p.z,direction:p.direction&3,ride:r.id,rideType:r.type,trackType:t,brakeSpeed:speed||0,
            colour:e&&e.colourScheme||0,seatRotation:e&&e.seatRotation!=null?e.seatRotation:4,trackPlaceFlags:0,isFromTrackDesign:false};
    }
    function removal(p,t){return {x:p.x,y:p.y,z:p.z,direction:p.direction&3,trackType:t,sequence:0};}
    function brake(r){
        if(!engines.nativeCapabilities.nativePieceAllowed({type:r.type},99,false)||!equivalent(engines.trackGeometry.descriptor(0),engines.trackGeometry.descriptor(99)))return null;
        var rows=circuit(r);if(!rows)return null;
        var a=state.ownedRides[r.id]?owned(r):null;if(state.ownedRides[r.id]&&!a)return null;
        // First straight on approach to any station, no lift or existing brake.
        for(var i=0;i<rows.length;i++){
            if(!station(rows[i].type)||station(rows[(i+rows.length-1)%rows.length].type))continue;
            var approach=[];
            for(var d=1;d<=4;d++){
                var k=(i+rows.length-d)%rows.length;
                if(station(rows[k].type))break;
                approach.push(k);
            }
            // Inspect the entire short approach before choosing a straight. A
            // station-protection or acceleration element already here means a
            // generic retrofit is not the appropriate automatic response.
            if(approach.some(function(k){return engines.trackControls.control(rows[k].type);}))continue;
            for(var c=0;c<approach.length;c++){
                var k=approach[c],p=rows[k];
                if(p.type!==0)continue;
                var e=element(p,r.id,0);
                if(!e||e.hasChainLift||e.hasCableLift||e.isInverted||(e.sequence!==null&&e.sequence!==undefined&&e.sequence!==0))continue;
                var original=placement(r,p,0,e,0),replace=placement(r,p,99,e,12),after=JSON.parse(JSON.stringify(rows));after[k].type=99;
                var index=-1;
                if(a){for(var j=0;j<a.design.steps.length;j++)if(pos(world(a,a.design.steps[j]))===pos(p)&&a.design.steps[j].type===0){index=j;break;}if(index<0)continue;}
                return {kind:'station approach brake',point:p,old:original,add:replace,remove:removal(p,0),undo:removal(p,99),before:rows,after:after,index:index};
            }
        }
        return null;
    }
    function extension(r){
        var a=owned(r);if(!a||!a.design.openTrack||a.design.library||a.design.nativeImport)return null;
        var ordered=engines.layoutOriginality.orderedTrack(a.design),end=ordered[ordered.length-1],s=engines.trackGeometry.descriptor(end.type);
        if([5,125,126].indexOf(end.type)<0||!s||s.endZ<=s.beginZ||s.beginSlope!==s.endSlope||s.beginBank!==s.endBank||!engines.nativeCapabilities.nativePieceAllowed({type:r.type},end.type,false))return null;
        var last=world(a,end),it=iteratorAt(last,r.id,end.type);
        if(!it||!it.position||pos(it.position)!==pos(last)||it.next())return null;
        // Calculate the native endpoint using exactly the existing geometry-motor transform.
        var off=engines.coordinates.rotate({x:s.endX/32,y:s.endY/32},end.dir),dir=((end.dir+(s.endDirection&3)-(s.beginDirection&3)+4)%4)|(s.endDirection&4);
        if(dir&4)return null;
        var local=engines.coordinates.add({x:end.x+off.x,y:end.y+off.y},dir),z=end.z+s.endZ-s.beginZ;
        var t={x:local.x,y:local.y,z:z,dir:dir,type:end.type,lift:false,parts:[],diagonal:false,diagonalTransition:false};
        for(var i=0;i<s.elements.length;i++){
            var el=s.elements[i],o=engines.coordinates.rotate({x:el.x/32,y:el.y/32},dir);
            t.parts.push({x:t.x+o.x,y:t.y+o.y,z:t.z+el.z,ds:[]});
        }
        var p=world(a,t);
        if(t.parts.some(function(f){var w=engines.coordinates.translated(a.site.origin,engines.coordinates.rotate(f,a.site.dir));return !engines.mapSurvey.inside(w.x,w.y)||!engines.buildVolume.trackFootAllowed({type:r.type},{nativeImport:true},w,a.z+f.z,r.id)||map.getTile(w.x,w.y).elements.some(function(e){return e.type==='track'&&e.baseZ===a.z+f.z;});}))return null;
        return {kind:'extend ascending endpoint',point:p,add:placement(r,p,t.type,null,0),undo:removal(p,t.type),step:t,index:a.design.frontCount<a.design.steps.length?a.design.frontCount:a.design.steps.length};
    }
    function candidate(x,r){
        if(!mutable(r)||typeof map.getTrackIterator!=='function')return null;
        try{return x.cause==='endpoint'?extension(r):x.breakdown==='brakes_failure'?brake(r):null;}catch(e){return null;}
    }
    function sameRows(a,b){return !!a&&!!b&&JSON.stringify(a)===JSON.stringify(b);}
    function run(x,r,c,alive,persist,done){
        var a=owned(r),originalDesign=a&&JSON.parse(JSON.stringify(a.design)),site=a&&a.site,actual=engines.assetOwnership.findRide(r.id);
        function active(){return alive()&&mutable(engines.assetOwnership.findRide(r.id));}
        function clearCache(){engines.mapSurvey.tileCache=null;}
        function native(action,args,next){
            if(!active()){done(false,'Track edit interrupted; journal retained');return;}
            try{context.queryAction(action,args,function(q){
                if(!active()){done(false,'Track edit interrupted; journal retained');return;}
                var cost=q&&q.cost;
                if(!engines.actionGateway.validResult(q)||(!park.getFlag('noMoney')&&(!Number.isSafeInteger(cost)||park.cash-Math.max(0,cost)<engines.reserves.cashReserve()))){next(false);return;}
                context.executeAction(action,args,function(res){if(!active()){done(false,'Track edit interrupted; journal retained');return;}clearCache();next(engines.actionGateway.validResult(res));});
            });}catch(e){next(false);}
        }
        function protect(msg){x.stage='manual';x.note=msg;persist();done(false,msg);}
        function clear(msg,ok){
            // Preserve a verified native date change, but never accept a changed station.
            var live=engines.assetOwnership.findRide(r.id);
            if(live&&live.buildDate!==undefined){
                try{var key=JSON.parse(x.identity);key[1]=live.buildDate;x.identity=JSON.stringify(key);}catch(e){}
            }
            delete x.journal;persist();done(ok,msg);
        }
        function verifyOld(){clearCache();return c.before?sameRows(circuit(r),c.before):a&&engines.assetOwnership.stillOwned(a,r);}
        function rollback(msg){
            if(!active()){done(false,'Track edit interrupted; journal retained');return;}
            var newEl=element(c.point,r.id,c.add.trackType),orig=c.old&&element(c.point,r.id,c.old.trackType);
            function restore(){if(c.old&&!orig){
                    if(element(c.point,r.id))return protect(msg+'; unexpected track at rollback site');
                    native('trackplace',c.old,function(ok){if(ok&&verifyOld())clear(msg+'; original restored',false);else protect(msg+'; rollback unverified');});
                }else if(verifyOld())clear(msg+'; original retained',false);else protect(msg+'; rollback unverified');}
            if(newEl)native('trackremove',c.undo,function(ok){if(ok)restore();else protect(msg+'; could not remove replacement');});else restore();
        }
        function commit(){
            clearCache();
            if(c.after&&!sameRows(circuit(r),c.after))return rollback('Approach circuit verification failed');
            if(a){
                var d=JSON.parse(JSON.stringify(originalDesign));
                if(c.step){d.steps.splice(c.index,0,c.step);if(typeof d.frontCount==='number')d.frontCount++;d.foot=(d.foot||[]).concat(c.step.parts);d.height=Math.max(d.height||0,c.step.z);}
                else {d.steps[c.index].type=99;d.steps[c.index].brakeSpeed=c.add.brakeSpeed;}
                d.signature=engines.layoutOriginality.trackSignature(a.type,d.steps);delete d.metrics;delete d.physics;
                site.design=d;
                var verified=false;try{verified=engines.verification.verifyCircuit(site,a.z,a.id)&&engines.verification.stepMatches(site,a.z,a.id,c.step||d.steps[c.index]);}catch(e){}
                if(!verified){site.design=a.design;return rollback('Edited geometry could not be verified');}
                a.design=d;a.fingerprint=engines.assetOwnership.rideFingerprint(site,a.id);a.retire=false;a.reviewed=false;
                engines.assetOwnership.refreshVerifiedIdentity(a,r);engines.parkStorage.persistPark();
                if(state.storageError)return protect('Verified track edit but ownership storage failed');
            }
            clear('Verified '+c.kind+'; retest required',true);
        }
        if(!active()||!actual||!verifyOld()){done(false,'Edit no longer eligible');return;}
        // Preserve the same minimum rollback headroom as the earlier brake-repair motor.
        if(c.old&&!park.getFlag('noMoney')&&park.cash-engines.reserves.cashReserve()<10000){
            done(false,'Edit budget deferred: reserve for replacement and rollback');return;
        }
        x.journal={kind:c.kind,old:c.old||null,replacement:c.add,undo:c.undo,point:c.point};
        if(!persist()){delete x.journal;done(false,'Track edit blocked: incident journal could not be saved');return;}
        function add(){native('trackplace',c.add,function(ok){if(ok)commit();else rollback('Replacement rejected');});}
        if(c.remove)native('trackremove',c.remove,function(ok){if(ok)add();else if(verifyOld())clear('Original removal rejected',false);else protect('Removal result unverified');});else add();
    }
    return Object.freeze({atEndpoint:atEndpoint,candidate:candidate,run:run,circuit:circuit,equivalent:equivalent,placement:placement,removal:removal});
}
