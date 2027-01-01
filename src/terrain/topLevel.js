/* Autonomous Park AI v0.22.10 – topLevel; independent native geometry policy. */
function createTopLevelMotor(engines, registerInitializer) {
    "use strict";
    // TrackPlaceAction / MapLimits / Footpath.h (native queries remain authoritative).
    function ceilingAllowed(z,height,path){ return engines.bottomLevel.floorAllowed(z) && typeof height === 'number' && height >= 0 && z + height <= 2032 && (!path || z <= 1984); }
    function terrainHeightAllowed(z){ return engines.bottomLevel.floorAllowed(z) && z <= 2032; }
    // Native TrackPlaceAction uses floor((clearanceZ - groundZ)/16) against
    // the ride/object MaxHeight, not the height of the track base. Apply the
    // descriptor for ALL ride categories. The scripting API does not expose
    // exact sequence/vehicle clearance, so use a conservative 48-Z support
    // clearance estimate (separate from the collision envelope). Native
    // quotes and learned exact site refusals remain authoritative.
    function supportEnvelope(kind,g,height){
        if(!g||!Number.isFinite(g.baseZ))return null;
        var cap=kind&&engines.nativeCapabilities.nativeCapability(kind.type),h=cap&&cap.support;
        var limit=Number.isFinite(h)&&h>0?h*16:null,clearance=48;
        var mapMax=2032-(height||48),surfaceMax=park.getFlag('forbidHighConstruction')?g.baseZ+144-(height||48):mapMax;
        // Native integer division permits the final partial support unit;
        // round down to the actual 8-Z native alignment.
        var supportMax=limit===null?mapMax:Math.floor((g.baseZ+limit+15-clearance)/8)*8;
        return {min:16,max:Math.min(mapMax,surfaceMax,supportMax),ground:g.baseZ,support:limit,clearance:clearance,known:limit!==null};
    }
    function supportAllowed(kind,g,z,height){
        var b=supportEnvelope(kind,g,height);
        return !!b&&floorAndCeiling(z,height)&&z<=b.max;
    }
    function floorAndCeiling(z,height){return ceilingAllowed(z,height||48,false);}
    function supportRaiseLevels(g, low, high){
        if(!g || g.waterHeight || !ceilingAllowed(high,48,false) || low <= g.baseZ)return [];
        var limit=Math.floor(low/16)*16, out=[];
        [16,32,64,96,128,192,256,limit-g.baseZ].forEach(function(n){
            var h=Math.min(limit, Math.ceil((g.baseZ+n)/16)*16);
            if(h>g.baseZ && terrainHeightAllowed(h) && out.indexOf(h)<0)out.push(h);
        });
        return out.sort(function(a,b){return a-b;});
    }
    return Object.freeze({ceilingAllowed: ceilingAllowed, terrainHeightAllowed: terrainHeightAllowed, supportRaiseLevels: supportRaiseLevels, supportEnvelope:supportEnvelope, supportAllowed:supportAllowed});
}
