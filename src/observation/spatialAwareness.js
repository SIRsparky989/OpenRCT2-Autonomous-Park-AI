/* v0.23.0: read-only XYZ occupancy; no build decisions or native mutations. */
function createSpatialAwarenessMotor(engines, registerInitializer) {
    "use strict";
    function observe(p, es){
        var g=engines.mapSurvey.surface(es);
        if(!g||(!g.hasOwnership&&!g.hasConstructionRights))return null;
        return {x:p.x,y:p.y,ground:g.baseZ,top:Math.max(engines.clearance.terrainTop(g),g.waterHeight||0),
            wet:!!g.waterHeight,water:g.waterHeight||0,owned:!!g.hasOwnership,rights:!!g.hasConstructionRights,
            occupied:es.filter(function(e){return e.type!=='surface';}).map(function(e){
                return {lo:e.baseZ,hi:e.clearanceZ,type:e.type,ghost:!!e.isGhost,tree:e.type==='small_scenery'&&engines.clearance.knownVolume(e)?e.object:null};
            })};
    }
    function live(p){
        return engines.mapSurvey.inside(p.x,p.y)?observe(p,engines.mapSurvey.elements(p.x,p.y)):null;
    }
    // A conservative interval check; unknown/ghost geometry is NOT assumed free.
    function clear(c,z,height,allowTree){
        return c.occupied.every(function(e){
            return !e.ghost&&Number.isFinite(e.lo)&&Number.isFinite(e.hi)&&e.hi>e.lo&&
                (z+height<=e.lo||z>=e.hi||allowTree&&e.tree!==null&&!!engines.clearance.treeMetadata(e.tree));
        });
    }
    return Object.freeze({observe:observe,live:live,clear:clear});
}
