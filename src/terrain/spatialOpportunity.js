/* v0.31.0: bounded, height-diverse opportunities, no ownership or collision bypass. */
function createSpatialOpportunityMotor(engines,registerInitializer){
    "use strict";
    function band(c,z){return z<c.ground?'below':z>c.top+16?'above':'surface';}
    function layers(c,offset){
        var align=function(z){return Math.ceil((z-offset)/16)*16+offset;},base=align(c.top),out=[];
        var raw=engines.constructionSpace.layers(c,c.top,32).concat([base,base+32,base+64,base+96,base+128,base+160,base+192]);
        if(!c.wet)raw=raw.concat([c.ground-32,c.ground-48,c.ground-64,c.ground-96,c.ground-128,c.ground-160]);
        raw.forEach(function(v){
            var z=align(v);
            if(out.indexOf(z)<0&&engines.constructionSpace.volume(c,z,32,true,undefined,false)&&engines.buildVolume.growthDistrictSpace(c,z,true))out.push(z);
        });
        return out;
    }
    function shortlist(rows){
        var sorted=rows.slice().sort(function(a,b){return b.score-a.score;}),out=[];
        ['surface','above','below'].forEach(function(b){var x=sorted.find(function(v){return v.band===b;});if(x)out.push(x);});
        var other=sorted.find(function(v){return out.every(function(x){return !engines.coordinates.same(x.p,v.p);});});
        if(other)out.push(other);
        // Keep local height alternatives instead of throwing them away after
        // choosing a spatial shortlist. These are plain alternatives, not
        // recursive lists, and still need full native-compatible site/access.
        out.forEach(function(a){
            a.heightAlternatives=sorted.filter(function(b){return b.id!==a.id&&engines.coordinates.same(a.p,b.p)&&out.indexOf(b)<0;}).map(function(b){
                return {p:b.p,z:b.z,id:b.id,sector:b.sector,band:b.band,score:b.score,estimate:b.estimate};
            });
        });
        return out;
    }
    return Object.freeze({band:band,layers:layers,shortlist:shortlist});
}
