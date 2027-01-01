/* Autonomous Park AI v0.22.10 – bottomLevel; independent native geometry policy. */
function createBottomLevelMotor(engines, registerInitializer) {
    "use strict";
    // Native map Z units (8 per height step); no construction below Z=16.
    function floorAllowed(z){ return typeof z === 'number' && isFinite(z) && z >= 16 && z % 8 === 0; }
    function underground(g,z,height){ return !!(g && !g.waterHeight && floorAllowed(z) && z + height <= g.baseZ); }
    return Object.freeze({floorAllowed: floorAllowed, underground: underground});
}
