/* Autonomous Park AI v0.22.10 – verticalSpace; independent native geometry policy. */
function createVerticalSpaceMotor(engines, registerInitializer) {
    "use strict";
    // Find actual aligned candidate layers. No speculative volume is treated as a buildable site.
    function candidateLevels(g,es,rootZ,distance,under){
        var base=Math.max(engines.clearance.terrainTop(g),g.waterHeight||0), a=[], max=Math.max(0,distance-1)*16;
        function add(z){ z+= (16-((z-rootZ)%16+16)%16)%16; if(engines.topLevel.ceilingAllowed(z,32,true)&&Math.abs(rootZ-z)<=max&&a.indexOf(z)<0)a.push(z); }
        add(base); add(base+16); add(base+32); add(rootZ);
        (es||[]).forEach(function(e){if(e.type!=='surface'&&!e.isGhost&&typeof e.clearanceZ==='number')add(e.clearanceZ);});
        if(under&&!g.waterHeight)for(var low=base-32;low>=Math.max(16,base-160);low-=16)if(low+32<=g.baseZ)add(low);
        if(!park.getFlag('forbidHighConstruction'))[64,96,128,192,256].forEach(function(h){add(base+h);});
        return a.sort(function(x,y){return Math.abs(x-rootZ)-Math.abs(y-rootZ);}).slice(0,12);
    }
    return Object.freeze({candidateLevels: candidateLevels});
}
