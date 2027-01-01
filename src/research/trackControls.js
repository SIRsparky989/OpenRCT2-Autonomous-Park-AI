/* Native track-piece roles. IDs are not interchangeable. The native descriptor
 * groups also cover diagonal and inclined variants on newer coaster types. */
function createTrackControlsMotor(engines, registerInitializer){
    "use strict";
    function role(type){
        var c=engines.nativeDescriptors.NATIVE_CAPABILITIES,name=c&&c.groups[c.pieces[type]];
        if(type===216||name==='blockBrakes'||name==='diagBlockBrakes')return 'blockBrake';
        if(type===99||name==='brakes'||name==='diagBrakes'||name==='inclinedBrakes'||name==='brakeForDrop')return 'brake';
        if(type===100||name==='booster'||name==='diagBooster')return 'booster';
        return null;
    }
    function stopping(type){var r=role(type);return r==='brake'||r==='blockBrake';}
    function control(type){return role(type)!==null;}
    function countTypes(types){
        var n={brakes:0,blockBrakes:0,boosters:0};
        types.forEach(function(t){var r=role(t);if(r==='brake')n.brakes++;else if(r==='blockBrake')n.blockBrakes++;else if(r==='booster')n.boosters++;});
        return n;
    }
    function countCanonical(track){
        if(typeof track!=='string'||!track.length)return null;
        var types=track.split('|').map(function(p){var v=p.split(':');return v.length===5&&/^\d+$/.test(v[4])?Number(v[4]):NaN;});
        return types.every(function(t){return Number.isInteger(t);})?countTypes(types):null;
    }
    function enrich(snapshot){
        var n=snapshot&&countCanonical(snapshot.track);
        if(!n)return false;
        snapshot.brakes=n.brakes;snapshot.blockBrakes=n.blockBrakes;snapshot.boosters=n.boosters;return true;
    }
    function enrichLesson(l){
        if(!l||!enrich(l.before)||!enrich(l.after))return false;
        l.brakesAdded=l.after.brakes-l.before.brakes;
        l.blockBrakesAdded=l.after.blockBrakes-l.before.blockBrakes;
        l.boostersAdded=l.after.boosters-l.before.boosters;
        l.modeChanged=l.before.mode!==l.after.mode;
        return true;
    }
    return Object.freeze({role:role,stopping:stopping,control:control,countTypes:countTypes,countCanonical:countCanonical,enrich:enrich,enrichLesson:enrichLesson});
}
