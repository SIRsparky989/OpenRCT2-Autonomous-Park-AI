/* Autonomous Park AI v0.22.10 – rightsPolicy; independent native geometry policy. */
function createRightsPolicyMotor(engines, registerInitializer) {
    "use strict";
    function offered(g,setting){
        if(!g||g.hasOwnership||!Number.isInteger(g.ownership))return false;
        var flags=g.ownership>15?(g.ownership>>4)&15:g.ownership;
        return setting===0?!!(flags&8):setting===1&&!g.hasConstructionRights&&!!(flags&4);
    }
    function volume(g,z,height){
        return !!(g&&engines.topLevel.ceilingAllowed(z,height,false)&&(
            engines.bottomLevel.underground(g,z,height)||
            z>=engines.clearance.terrainTop(g)+32&&(!g.waterHeight||z>=g.waterHeight)));
    }
    // -2 already permitted, -1 impossible, 0 buy land, 1 buy construction rights.
    function requirement(g,z,height,full,canBuy){
        if(!g)return -1;
        if(g.hasOwnership)return -2;
        if(!full&&volume(g,z,height)){
            if(g.hasConstructionRights)return -2;
            if(canBuy&&offered(g,1)&&(!offered(g,0)||park.constructionRightsPrice<=park.landPrice))return 1;
        }
        return canBuy&&offered(g,0)?0:-1;
    }
    return Object.freeze({offered: offered, volume: volume, requirement: requirement});
}
