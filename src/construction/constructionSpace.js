/* v0.23.0: interpret occupied XYZ intervals using existing height and rights motors.
 * A sampled volume is a planning hint, never a native track/circuit approval. */
function createConstructionSpaceMotor(engines, registerInitializer){
    "use strict";
    var state;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function volume(c,z,height,access,limited,transition,kind){
        if(!c||!engines.bottomLevel.floorAllowed(z)||!engines.topLevel.ceilingAllowed(z,height,access))return false;
        if(kind&&!engines.topLevel.supportAllowed(kind,{baseZ:c.ground},z,height))return false;
        if(access&&!c.owned||!c.owned&&(!c.rights||!(z>=c.top+32||!c.wet&&z+height<=c.ground)))return false;
        if(c.wet&&z<c.top||!c.wet&&z<c.top&&z+height>c.ground&&(!transition||access||!c.owned||!state.terrainWork||park.getFlag('forbidLandscapeChanges')))return false;
        if((limited===undefined?park.getFlag('forbidHighConstruction'):limited)&&z+height-c.ground>144)return false;
        return engines.spatialAwareness.clear(c,z,height,c.owned&&state.terrainWork&&!park.getFlag('forbidTreeRemoval'));
    }
    function layers(c,base,height){
        if(!c)return [];
        var out=[],limited=park.getFlag('forbidHighConstruction');
        function add(z){z=Math.ceil(z/8)*8;if(out.indexOf(z)<0&&volume(c,z,height,false,limited,false))out.push(z);}
        [base,base-64,base-32,base+32,base+64,base+96,base+128,c.top,c.top+32,c.ground-height].forEach(add);
        c.occupied.forEach(function(e){if(Number.isFinite(e.hi)&&Math.abs(e.hi-base)<=192)add(e.hi);if(Number.isFinite(e.lo)&&Math.abs(e.lo-base)<=192)add(e.lo-height);});
        return out.filter(function(z){return Math.abs(z-base)<=192;}).sort(function(a,b){return a-b;});
    }
    // Station access remains separate. Rate possible track space ahead/laterally,
    // including occupied-at-grade tiles, not a contiguous empty rectangle.
    function opportunity(plot){
        var result={score:0,level:0,raised:0,sunken:0,water:0,crossing:0,blocked:0};
        var probes=[[-3,0],[-5,0],[-8,0],[-3,3],[-3,-3],[-6,4],[-6,-4]];
        probes.forEach(function(f){
            var p=engines.coordinates.translated(plot.origin,engines.coordinates.rotate({x:f[0],y:f[1]},plot.dir));
            var c=engines.spatialAwareness.live(p), zs=layers(c,plot.z,48);
            if(!zs.length){result.blocked++;return;}
            result.score+=2;
            if(zs.some(function(z){return z===plot.z;})){result.level++;result.score++;}
            if(zs.some(function(z){return z>plot.z;})){result.raised++;result.score+=2;}
            if(zs.some(function(z){return z<plot.z;})){result.sunken++;result.score+=2;}
            if(c.wet){result.water++;result.score++;}
            if(c.occupied.length&&zs.some(function(z){return c.occupied.some(function(e){return z>=e.hi||z+48<=e.lo;});})){result.crossing++;result.score+=2;}
        });
        return result;
    }
    // Score actual proposed track heights (not its rectangular XY footprint).
    // Limit expensive reads: native track geometry has already been checked.
    function routeUsage(design,origin,dir,z,kind){
        var points=[],seen={},out={sampled:0,level:0,raised:0,sunken:0,water:0,crossing:0,blocked:0};
        (design.steps||[]).forEach(function(t){(t.parts||[]).forEach(function(f){
            var p=engines.coordinates.translated(origin,engines.coordinates.rotate(f,dir)),h=z+f.z,k=engines.coordinates.key(p)+':'+h;
            if(!seen[k]){seen[k]=true;points.push({p:p,z:h});}
        });});
        var stride=Math.max(1,Math.ceil(points.length/48));
        for(var i=0;i<points.length;i+=stride){
            var pt=points[i],c=engines.spatialAwareness.live(pt.p);
            out.sampled++;
            if(!volume(c,pt.z,48,false,undefined,true,kind)){out.blocked++;continue;}
            if(pt.z<c.ground)out.sunken++;
            else if(pt.z>c.top)out.raised++;
            else out.level++;
            if(c.wet)out.water++;
            if(c.occupied.some(function(e){return (e.type==='track'||e.type==='footpath')&&(pt.z>=e.hi||pt.z+48<=e.lo);}))out.crossing++;
        }
        return out;
    }
    return Object.freeze({volume:volume,layers:layers,opportunity:opportunity,routeUsage:routeUsage});
}
