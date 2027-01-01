/*
 * Autonomous Park AI v0.22.0 – terrain/buildVolume
 * Owns build volume responsibilities.
 * Explicit dependencies: clearance, constructionCosts, designShortlist, mapSurvey, qualityMemory, rideDemand, rightsPolicy, topLevel
 * Private variables and functions remain in this motor closure.
 */
function createBuildVolumeMotor(engines, registerInitializer) {
    "use strict";

    // Owned, above-ground building envelope: water is usable at a safe deck
    // height. The actual ride/footpath action still decides support limits.
    function ownedBuildSpace(p, z, height, kind){
        var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es);
        return !!(g && g.hasOwnership && engines.topLevel.ceilingAllowed(z, height, false) && (!kind||engines.topLevel.supportAllowed(kind,g,z,height)) && z >= engines.clearance.terrainTop(g) &&
        (!g.waterHeight || z >= g.waterHeight) && (!park.getFlag('forbidHighConstruction') || z + height - g.baseZ <= 144) && engines.clearance.airFree(es, z, height));
    }

    function shopFootFree(p,z,kind){
        return ownedBuildSpace(p,z,32,kind);
    }

    function rideFootFree(p,z,kind){
        return ownedBuildSpace(p,z,96,kind);
    }

    // Height-only, on actual native ground, independent of sale/ownership and
    // simulated access. Enforce before spending on land or committing a route.
    // Other geometry/budget/ownership checks remain in the existing planners.
    function projectSupportIssue(project){
        if(!project||!project.item||!project.item.kind||!project.site)return null;
        var k=project.item.kind,site=project.site,z=project.z,design=project.item.design||site.design,issue=null,grounds={};
        if(!Number.isFinite(z))return 'invalid station height';
        function test(p,h,height){
            var id=engines.coordinates.key(p);
            if(!Object.prototype.hasOwnProperty.call(grounds,id))grounds[id]=engines.mapSurvey.inside(p.x,p.y)?engines.mapSurvey.surface(map.getTile(p.x,p.y).elements):null;
            var g=grounds[id],b=engines.topLevel.supportEnvelope(k,g,height);
            if(!b||!engines.topLevel.supportAllowed(k,g,h,height)){
                issue=k.name+' Z '+h+' at '+engines.coordinates.key(p)+(b?' | ground '+b.ground+' | estimated max '+b.max:' | no native surface');
                return false;
            }
            return true;
        }
        if(k.tracked&&design&&Array.isArray(design.steps)){
            design.steps.some(function(t){return (t.parts||[]).some(function(f){
                return !test(engines.coordinates.translated(site.origin,engines.coordinates.rotate(f,site.dir)),z+f.z,48);
            });});
        }else if(!k.tracked){
            if(engines.spatialFailures.rememberedFlatSupport(k,site,z))return k.name+' | recorded native support refusal at unchanged site';
            (site.footprint||[]).some(function(p){return !test(p,z,k.flat?96:32);});
        }
        return issue;
    }

    function districtSpace(p, z){
        return ownedBuildSpace(p, z, 32);
    }

    function growthDistrictSpace(p, z, allowUnderground){
        if (districtSpace(p, z))return true;
        if (!allowUnderground)return false;
        var es = engines.mapSurvey.elements(p.x, p.y), g = engines.mapSurvey.surface(es);
        return !!(g && g.hasOwnership && !g.waterHeight && z + 32 <= g.baseZ && layeredSpace(p, z, 32, false, es));
    }

    function districtHeight(p, z){
        var g = engines.mapSurvey.surface(engines.mapSurvey.elements(p.x, p.y));
        return g && g.waterHeight > 0 && z >= g.waterHeight ? 'water deck':heightClass(p, z);
    }

    function growthEligible(a, budget){
        return !!(a && a.kind && engines.rideDemand.boatHireAllowed(a.kind) && !engines.qualityMemory.qualityHeld(a.kind) && engines.constructionCosts.estimate(a.kind, a.design) <= budget);
    }

    function growthRoomMinimum(items){
        return items.reduce(function(n, it){
            var area = engines.designShortlist.footprintArea(it.kind, it.design), need = !it.kind.flat ? 6:it.kind.tracked ? Math.min(24, Math.max(12, area + 3)):Math.min(12, Math.max(7, area + 3));
            return Math.min(n, need);
        }, 24);
    }

    function growthLandingAllowed(onlyWater, g, z){
        return !!(g && g.hasOwnership && (!onlyWater || g.waterHeight > 0 && z === g.waterHeight));
    }

    // A dry underground volume is a candidate, not an exemption from native clearance rules.
    function layeredSpace(p, z, height, allowTransition, es){
        es = es || engines.mapSurvey.elements(p.x, p.y);
        var g = engines.mapSurvey.surface(es);
        if (!g || !g.hasOwnership || !engines.topLevel.ceilingAllowed(z, height, false))return false;
        if (g.waterHeight > 0 && (z < g.waterHeight || z < engines.clearance.terrainTop(g)))return false;
        if (z >= engines.clearance.terrainTop(g))return engines.clearance.airFree(es, z, height);
        if (g.waterHeight > 0 || (!allowTransition && z + height > g.baseZ))return false;
        return engines.clearance.airFree(es, z, height);
    }

    // Construction rights permit elevated construction; stay a conservative 32
    // world units above the highest ground corner, no landscaping or ground access.
    function rightsTrackVolume(g, z, height){
        return !!(g && !g.hasOwnership && g.hasConstructionRights && engines.rightsPolicy.volume(g,z,height || 48));
    }

    function trackPartFree(p, z, es, kind){
        es = es || engines.mapSurvey.elements(p.x, p.y);
        var g = engines.mapSurvey.surface(es);
        if (!engines.topLevel.supportAllowed(kind,g,z,48))return false;
        return g && g.hasOwnership ? layeredSpace(p, z, 48, true, es):rightsTrackVolume(g, z, 48) && engines.topLevel.ceilingAllowed(z,48,false) && engines.clearance.airFree(es, z, 48);
    }

    // Imported loops and banked curves may legitimately share a tile with their own ride.
    // Keep ownership, water and foreign-element checks; the native action is authoritative for own-track clearance.
    function libraryPartFree(p, z, id, es, kind){
        es = es || engines.mapSurvey.elements(p.x, p.y);
        var g = engines.mapSurvey.surface(es);
        if (!engines.topLevel.supportAllowed(kind,g,z,48) || (!g.hasOwnership && !rightsTrackVolume(g, z)) || !engines.topLevel.ceilingAllowed(z,48,false) || g.waterHeight > 0 && (z < g.waterHeight || z < engines.clearance.terrainTop(g)))return false;
        return engines.clearance.airFree(es.filter(function(e){
            return !(e.type === 'track' && e.ride === id && !e.isGhost);
        }), z, 48);
    }

    // Exact-water-level access is a candidate too. Only native footpath/portal
    // actions may accept it; never accept submerged or unowned access tiles.
    function stationSpace(p, z){
        var g=engines.mapSurvey.surface(engines.mapSurvey.elements(p.x,p.y));
        return engines.topLevel.ceilingAllowed(z,32,true) && !!g && (!park.getFlag("forbidHighConstruction") || z+32-g.baseZ<=144) && layeredSpace(p, z, 32, false);
    }

    // RideEntranceExitPlaceAction uses the FULL portal volume, independently of
    // station/footpath clearance. Entrance.h: 7/5 * 8 native map-Z units.
    // Max portal base Z = 244 * 8. Native query remains the final authority.
    function portalHeight(isExit){ return isExit ? 40:56; }

    function portalIssue(p,z,isExit){
        var role=isExit?'Exit':'Entrance', height=portalHeight(isExit), es=p?engines.mapSurvey.elements(p.x,p.y):[], g=engines.mapSurvey.surface(es);
        var label=role+' '+(p?p.x+','+p.y:'missing')+' Z '+z+' (requires '+height+' Z clearance)';
        if(!g||!g.hasOwnership)return label+' | missing owned land';
        if(z>1952||!engines.topLevel.ceilingAllowed(z,height,false))return label+' | map height limit';
        if(park.getFlag('forbidHighConstruction')&&z+height-g.baseZ>144)return label+' | scenario height limit';
        if(g.waterHeight>0&&(z<g.waterHeight||z<engines.clearance.terrainTop(g)))return label+' | underwater or mixed water/ground';
        if(z<engines.clearance.terrainTop(g)&&z+height>g.baseZ)return label+' | insufficient underground headroom; terrain base Z '+g.baseZ+'; need roof Z >= '+(z+height);
        if(!engines.clearance.airFree(es,z,height))return label+' | occupied portal volume';
        return null;
    }

    function portalSpace(p,z,isExit){ return !portalIssue(p,z,isExit); }

    // Boat Hire has water-only track, unlike log flumes or coasters. Match the
    // surface level on EVERY footprint part (including stations); don't treat
    // dry or elevated deck tiles as valid Boat Hire track. Keep native quoting.
    function waterOnlyTrack(kind){
        return !!(kind && kind.type === 8);
    }

    function boatPartFree(p, z, id, es){
        es = es || engines.mapSurvey.elements(p.x, p.y);
        var g = engines.mapSurvey.surface(es);
        return !!(g && g.hasOwnership && g.waterHeight > 0 && z === g.waterHeight && z >= engines.clearance.terrainTop(g) && engines.topLevel.ceilingAllowed(z, 48, false) && engines.clearance.airFree(es.filter(function(e){
            return !(e.type === 'track' && e.ride === id && !e.isGhost);
        }), z, 48));
    }

    function trackFootAllowed(kind, design, p, z, id, es){
        return waterOnlyTrack(kind) ? boatPartFree(p, z, id, es):(design.nativeImport || id >= 0 && (design.library || design.heartline || design.steps.some(function(t){
            return t.diagonalTransition;
        }))) ? libraryPartFree(p, z, id, es,kind):trackPartFree(p, z, es,kind);
    }

    function heightClass(p, z){
        var g = engines.mapSurvey.surface(engines.mapSurvey.elements(p.x, p.y));
        return !g ? 'unknown':z < g.baseZ ? 'underground':z > engines.clearance.terrainTop(g) ? 'elevated':'surface';
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        boatPartFree: boatPartFree,
        projectSupportIssue:projectSupportIssue,
        districtHeight: districtHeight,
        districtSpace: districtSpace,
        growthDistrictSpace: growthDistrictSpace,
        growthEligible: growthEligible,
        growthLandingAllowed: growthLandingAllowed,
        growthRoomMinimum: growthRoomMinimum,
        heightClass: heightClass,
        rideFootFree: rideFootFree,
        rightsTrackVolume: rightsTrackVolume,
        shopFootFree: shopFootFree,
        stationSpace: stationSpace,
        portalHeight: portalHeight,
        portalIssue: portalIssue,
        portalSpace: portalSpace,
        trackFootAllowed: trackFootAllowed,
        trackPartFree: trackPartFree,
        waterOnlyTrack: waterOnlyTrack
    });
}
