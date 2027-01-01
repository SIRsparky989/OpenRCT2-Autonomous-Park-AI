/* Read-only native traversal. Closed circuits retain their former order;
 * open tracks are walked from an actual station in BOTH native directions.
 * No global map scan, build actions, or inferred gaps. */
function createNativeTrackReaderMotor(engines, registerInitializer){
    "use strict";
    function posKey(p){return p.x+','+p.y+','+p.z+','+p.direction;}
    function openMode(r){return [2,3,4,6,8,23,31,33,35,36].indexOf(r.mode)>=0;}
    function freshMeasurement(r){
        return !!r&&!engines.incidentRecovery.broken(r)&&!engines.incidentRecovery.flag(r,10)&&
            !!engines.rideQuality.rating(r)&&((typeof r.flags==='number'&&engines.incidentRecovery.flag(r,1))||
            (typeof r.flags!=='number'&&r.status==='open'));
    }
    function iteratorAt(r){
        var sts=r.stations||[];
        for(var i=0;i<sts.length;i++){
            var p=sts[i]&&sts[i].start;
            if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0)continue;
            var x=Math.floor(p.x/32),y=Math.floor(p.y/32);
            // Station origin and immediate neighbours; no full-map scan.
            for(var radius=0;radius<=1;radius++)for(var dx=-radius;dx<=radius;dx++)for(var dy=-radius;dy<=radius;dy++){
                var tx=x+dx,ty=y+dy;if(!engines.mapSurvey.inside(tx,ty))continue;
                var es=map.getTile(tx,ty).elements;
                for(var j=0;j<es.length;j++){
                    var e=es[j];
                    if(e.type==='track'&&!e.isGhost&&e.ride===r.id&&engines.trackLibrary.stationPiece(e.trackType)){
                        var it=map.getTrackIterator({x:tx*32,y:ty*32},j);
                        if(it&&it.position&&it.segment)return it;
                    }
                }
            }
            if([6,31,33].indexOf(r.mode)>=0&&Number.isFinite(p.z)&&engines.mapSurvey.inside(x,y)){
                var base=map.getTile(x,y).elements;
                for(var b=0;b<base.length;b++){
                    var t=base[b];
                    if(t.type==='track'&&!t.isGhost&&t.ride===r.id&&t.trackType===66&&t.baseZ===p.z){
                        var tower=map.getTrackIterator({x:x*32,y:y*32},b);
                        if(tower&&tower.position&&tower.segment)return tower;
                    }
                }
            }
        }
        return null;
    }
    function readPiece(it,r){
        var p=it.position, d=it.segment;
        if(!p||!d||!Number.isInteger(d.type)||!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(p.z)||
            p.x%32||p.y%32||!Number.isInteger(p.direction))return null;
        var x=p.x/32,y=p.y/32;
        if(!engines.mapSurvey.inside(x,y))return null;
        var descriptor=engines.trackGeometry.descriptor(d.type), offsets=descriptor&&descriptor.elements;
        if(!offsets||!offsets.length)offsets=[{x:0,y:0,z:0}];
        var lift=false, known=false, under=false, parts=[],speed=null;
        for(var k=0;k<offsets.length;k++){
            var o=offsets[k], a=engines.coordinates.rotate({x:o.x/32,y:o.y/32},p.direction&3);
            var tx=x+a.x,ty=y+a.y,tz=p.z+o.z;
            if(!Number.isInteger(tx)||!Number.isInteger(ty)||!engines.mapSurvey.inside(tx,ty))return null;
            var es=map.getTile(tx,ty).elements,surface=engines.mapSurvey.surface(es), matched=false;
            for(var i=0;i<es.length;i++){
                var e=es[i];
                if(e.type==='track'&&!e.isGhost&&e.ride===r.id&&e.baseZ===tz&&
                    (e.trackType===d.type || engines.trackLibrary.stationPiece(e.trackType)&&engines.trackLibrary.stationPiece(d.type))){
                    matched=true;known=true;lift=lift||!!(e.hasChainLift||e.chainLift);if(engines.trackControls.control(d.type)&&Number.isFinite(e.brakeBoosterSpeed))speed=e.brakeBoosterSpeed;break;
                }
            }
            if(matched){
                parts.push({x:tx,y:ty,z:tz});
                if(surface&&!surface.waterHeight&&tz+32<=surface.baseZ)under=true;
            }
        }
        if(!known)return null;
        return {type:d.type,x:x,y:y,z:p.z,dir:p.direction&3,diagonal:!!(p.direction&4),
            lift:lift,parts:parts,observedUnderground:under,brakeSpeed:speed};
    }
    function begin(r){
        if(!r||typeof map.getTrackIterator!=='function')return null;
        var it=iteratorAt(r);
        if(!it)return null;
        return {it:it,first:posKey(it.position),front:[],rear:[],visited:{},phase:'forward',mode:r.mode,steps:[],openTrack:false,under:0,done:false,failed:false};
    }
    function fail(j){j.failed=true;j.done=true;}
    function finish(j,open){
        j.steps=open?j.rear.reverse().concat(j.front):j.front;
        j.openTrack=open;j.done=true;
    }
    function advance(j,r){
        if(j.done)return;
        var p=j.it.position,k=p&&posKey(p);
        if(!p||j.visited[k]||j.front.length+j.rear.length>=1600){fail(j);return;}
        var piece=readPiece(j.it,r);
        if(!piece){fail(j);return;}
        j.visited[k]=true;
        if(piece.observedUnderground)j.under++;
        if(j.phase==='forward'){
            j.front.push(piece);
            if(j.it.next()){
                if(j.it.position&&posKey(j.it.position)===j.first)finish(j,false);
                return;
            }
            // A missing connection is not automatically an open track. Require
            // an open-capable native operating mode and a completed native test.
            if(!openMode(r)||!freshMeasurement(r)||!engines.incidentRecovery.flag(r,1)){fail(j);return;}
            var rear=iteratorAt(r);
            if(!rear||!rear.position||posKey(rear.position)!==j.first||typeof rear.previous!=='function'){fail(j);return;}
            j.it=rear;j.phase='rear';
            if(!rear.previous())finish(j,true);
        }else{
            j.rear.push(piece);
            if(!j.it.previous())finish(j,true);
        }
    }
    function read(r){
        try{
            var j=begin(r);if(!j)return null;
            while(!j.done)advance(j,r);
            return j.failed?null:j;
        }catch(e){return null;}
    }
    function canonical(j){
        if(!j||!j.steps||!j.steps.length)return null;
        var rows=j.steps.map(function(t){return {x:t.x*32,y:t.y*32,z:t.z,direction:t.dir|(t.diagonal?4:0),type:t.type};});
        if(!j.openTrack)return engines.stationRelocation.canonical(rows);
        // No cyclic rotation for an open layout: preserve both physical endpoints.
        return rows.map(function(t){return [t.x,t.y,t.z,t.direction,engines.trackLibrary.stationPiece(t.type)?1:t.type].join(':');}).join('|');
    }
    function design(j,r){
        if(!j||!j.steps||!j.steps.length)return null;
        var origin=j.steps[0],steps=j.steps.map(function(t){
            var v=Object.assign({},t);v.x-=origin.x;v.y-=origin.y;v.z-=origin.z;
            v.parts=t.parts.map(function(p){return {x:p.x-origin.x,y:p.y-origin.y,z:p.z-origin.z};});return v;
        });
        return {signature:engines.layoutOriginality.trackSignature(r.type,steps),steps:steps,foot:steps.map(function(t){return {x:t.x,y:t.y,z:t.z,ds:[]};}),
            openTrack:j.openTrack,operatingMode:r.mode,frontCount:steps.length,hill:0,inversions:steps.filter(function(t){return engines.trackGeometry.inversionPiece(t.type);}).length};
    }
    return Object.freeze({begin:begin,advance:advance,read:read,canonical:canonical,design:design,freshMeasurement:freshMeasurement});
}
