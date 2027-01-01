/*
 * Autonomous Park AI v0.22.0 – observation/mapSurvey
 * Owns map survey responsibilities.
 * Explicit dependencies: buildVolume, rightsPolicy
 * Private variables and functions remain in this motor closure.
 */
function createMapSurveyMotor(engines, registerInitializer) {
    "use strict";

    var tileCache;
    var landPreview;

    // Map Analysis. Flat owned ground for ride footprints; separate expansion and preparation engines below.
    function inside(x, y) {
        return x > 0 && y > 0 && x < map.size.x - 1 && y < map.size.y - 1;
    }

    function rawElements(x, y) {
        if (!inside(x, y))return [];
        if (!tileCache)return map.getTile(x, y).elements;
        var k = x + ',' + y;
        return tileCache[k] || (tileCache[k] = map.getTile(x, y).elements);
    }

    function saleSetting(g){
        if (engines.rightsPolicy.offered(g,0))return 0;
        if (engines.rightsPolicy.offered(g,1))return 1;
        return - 1;
    }

    function previewSetting(p, g){
        return landPreview && Math.abs(p.x - landPreview.x) <= landPreview.radius && Math.abs(p.y - landPreview.y) <= landPreview.radius ? saleSetting(g): - 1;
    }

    function elements(x, y){
        var es = rawElements(x, y);
        if (!landPreview)return es;
        var g = surface(es), setting = previewSetting({x:x, y:y}, g);
        if (setting < 0)return es;
        // Never set ownership on a native tile element. Only substitute a plain JS planning surface.
        var fake = {type:'surface', baseZ:g.baseZ, slope:g.slope, waterHeight:g.waterHeight, parkFences:0, hasOwnership:setting === 0, hasConstructionRights:true, ownership:setting === 0 ? 2:1};
        return es.map(function(e){
            return e === g ? fake:e;
        });
    }

    function surface(es) {
        for (var i = 0; i < es.length; i++) if (es[i].type === 'surface') return es[i];
        return null;
    }

    function flatPath(es, elevated, level) {
        var ground = surface(es), found = null;
        if (!ground || (!ground.hasOwnership && !ground.hasConstructionRights) || (!elevated && (ground.slope !== 0 || ground.waterHeight > 0))) return null;
        for (var i = 0; i < es.length; i++) {
            var e = es[i];
            if (e.type === 'surface') continue;
            if (e.type !== 'footpath')continue;
            if (e.isGhost || e.isQueue || e.slopeDirection !== null || (!ground.hasOwnership && (!elevated || !engines.buildVolume.rightsTrackVolume(ground, e.baseZ,32))) || (!elevated && e.baseZ !== ground.baseZ) || (level !== undefined && e.baseZ !== level))continue;
            if (found)continue;
            var modern = typeof e.surfaceObject === 'number' && typeof e.railingsObject === 'number' && e.surfaceObject >= 0 && e.railingsObject >= 0 && e.surfaceObject < 65535 && e.railingsObject < 65535;
            var legacy = typeof e.object === 'number' && e.object >= 0 && e.object < 65535;
            if (!modern && !legacy) return null;
            found = e;
        }
        if (!found) return null;
        return modern ? { z:found.baseZ, object:found.surfaceObject, railings:found.railingsObject, edges:found.edges, flags:0 } : { z:found.baseZ, object:found.object, railings:0, edges:found.edges, flags:2 };
    }

    registerInitializer(98, function () {
        tileCache = null;
    });

    registerInitializer(100, function () {
        landPreview = null;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        elements: elements,
        flatPath: flatPath,
        inside: inside,
        get landPreview() { return landPreview; },
        set landPreview(value) { landPreview = value; },
        previewSetting: previewSetting,
        rawElements: rawElements,
        saleSetting: saleSetting,
        surface: surface,
        get tileCache() { return tileCache; },
        set tileCache(value) { tileCache = value; }
    });
}
