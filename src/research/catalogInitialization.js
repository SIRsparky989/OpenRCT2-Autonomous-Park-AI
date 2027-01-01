/*
 * Autonomous Park AI v0.22.0 – research/catalogInitialization
 * Owns catalog initialization responsibilities.
 * Explicit dependencies: nativeCapabilities, nativeDescriptors, rideCatalog
 * Private variables and functions remain in this motor closure.
 */
function createCatalogInitializationMotor(engines, registerInitializer) {
    "use strict";

    // Existing labels/footprints are kept for backwards compatibility. Native
    // metadata replaces the construction eligibility flags for coasters, not the
    // player's native research or object inventory. Unknown types aren't invented.
    registerInitializer(160, function () {
        engines.rideCatalog.CATALOG.forEach(function(k){
            var c = engines.nativeCapabilities.nativeCapability(k.type);
            if(c&&c.raw.c==='rollerCoaster'){k.cat='rollercoaster';k.flat=true;k.tracked=true;k.advanced=true;}
            if (k.cat === 'rollercoaster' && c){
                delete k.importOnly;
                delete k.nativeCompactOnly;
                delete k.freeOnly;
                k.dynamicNative = true;
            }
        });
    });

    // Native types using different placement mechanisms (e.g. tower base + tower
    // sections or maze actions) are explicitly represented, never silently lost.
    registerInitializer(161, function () {
        Object.keys(engines.nativeDescriptors.NATIVE_CAPABILITIES.rides).forEach(function(id){
            var r = engines.nativeDescriptors.NATIVE_CAPABILITIES.rides[id], type = Number(id);
            if (engines.rideCatalog.CATALOG.some(function(k){
                return k.type === type;
            }) || r.c === 'none')return;
            var cat = r.c === 'rollerCoaster' ? 'rollercoaster':r.c;
            var coaster=cat==='rollercoaster';
            if(coaster)engines.rideCatalog.CATALOG.push({type:type,name:r.n.replace(/([a-z])([A-Z])/g,'$1 $2'),piece:1001,flat:true,tracked:true,cat:cat,estimate:Math.max(35000,(r.b||200)*20),advanced:true,dynamicNative:true});
            else engines.rideCatalog.CATALOG.push({type:type, name:r.n.replace(/([a-z])([A-Z])/g, '$1 $2'), piece:r.s, flat:cat !== 'shop', tracked:false, cat:cat, estimate:Math.max(4000, (r.b || 200) * 20), nativeMechanismPending:true});
        });
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({

    });
}
